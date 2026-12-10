const { poolPromise, sql } = require('../db');

/**
 * Resolve a live MSSQL connection pool or throw an explicit error.
 * @returns {Promise<import('mssql').ConnectionPool>}
 */
async function getPool() {
  const pool = await poolPromise;
  if (!pool) {
    const err = new Error('Database connection is unavailable');
    err.statusCode = 503;
    throw err;
  }
  return pool;
}

/**
 * Normalize shift strings like "Shift A" or "A" to compare against Config_Shift.Shift.
 * @param {string|undefined|null} value
 * @returns {string}
 */
function normalizeShiftName(value) {
  if (!value) return '';
  return String(value).trim().replace(/^shift\s+/i, '').trim().toUpperCase();
}

/**
 * Format local Date as SQL Server DATETIME literal string 'YYYY-MM-DD HH:mm:ss'.
 * @param {Date} dt
 * @returns {string}
 */
function toSqlLocalDateTime(dt) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

/**
 * Parse "HH:mm:ss" time string into total seconds since midnight.
 * @param {string} timeStr
 * @returns {number}
 */
function timeStringToSeconds(timeStr) {
  const [h = 0, m = 0, s = 0] = String(timeStr || '00:00:00').split(':').map(Number);
  return h * 3600 + m * 60 + s;
}

/**
 * Fetch configured shifts from Config_Shift with timezone-safe HH:mm:ss strings.
 */
async function fetchShifts() {
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT
      UID,
      SessionID,
      SessionDesc,
      LTRIM(RTRIM(Shift)) AS Shift,
      CONVERT(VARCHAR(8), StartTime, 108) AS StartTime,
      CONVERT(VARCHAR(8), EndTime, 108) AS EndTime
    FROM Config_Shift
    WHERE Shift IS NOT NULL AND LTRIM(RTRIM(Shift)) <> ''
    ORDER BY SessionID ASC, UID ASC
  `);
  return res.recordset || [];
}

/**
 * Fetch departments from Config_Department and manager/higher-management users from Config_Role + Config_User.
 */
async function fetchDepartmentsAndManagers() {
  const pool = await getPool();
  const [deptRes, mgrRes] = await Promise.all([
    pool.request().query(`
      SELECT
        DepartmentID,
        LTRIM(RTRIM(DepartmentName)) AS DepartmentName,
        DepartmentDesc
      FROM Config_Department
      WHERE DepartmentName IS NOT NULL AND LTRIM(RTRIM(DepartmentName)) <> ''
      ORDER BY DepartmentID ASC
    `),
    pool.request().query(`
      SELECT
        U.UserID,
        U.UserName,
        U.EmailID,
        D.DepartmentName,
        R.RoleID,
        R.RoleName
      FROM Config_User U
      INNER JOIN Config_Role R ON U.DepartmentRoleID = R.RoleID
      LEFT JOIN Config_Department D ON U.DepartmentID = D.DepartmentID
      WHERE LOWER(LTRIM(RTRIM(R.RoleName))) = 'manager'
      ORDER BY TRY_CAST(U.UserID AS INT) ASC, U.UserName ASC
    `)
  ]);

  return {
    departments: deptRes.recordset || [],
    managers: mgrRes.recordset || []
  };
}

/**
 * Fetch distinct active lines from Config_Line for filter metadata.
 */
async function fetchLines() {
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT LineID, LTRIM(RTRIM(LineName)) AS LineName
    FROM Config_Line
    WHERE LineName IS NOT NULL AND LTRIM(RTRIM(LineName)) <> ''
    ORDER BY LineID ASC
  `);
  return res.recordset || [];
}

function addDays(dt, days) {
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + days, dt.getHours(), dt.getMinutes(), dt.getSeconds());
}

function combineDateAndTime(dateObj, timeStr) {
  const [h = 0, m = 0, s = 0] = String(timeStr || '00:00:00').split(':').map(Number);
  return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), h, m, s);
}

/**
 * Compute date window and shift time boundaries from Config_Shift + request filters.
 * Rule:
 * - Take full shift window if a shift is selected (including overnight +1 day EndTime).
 * - Otherwise take full day/range data (00:00:00 to 23:59:59) based on selected Period or custom StartDate/EndDate.
 */
function resolveReportingWindow(filters, shifts) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

  const requestedShiftNorm = filters.shift && filters.shift.toLowerCase() !== 'all'
    ? normalizeShiftName(filters.shift)
    : null;

  let matchedShift = null;
  if (requestedShiftNorm) {
    matchedShift = shifts.find((s) => normalizeShiftName(s.Shift) === requestedShiftNorm) || null;
  }

  let windowStart = null;
  let windowEndExclusive = null;
  let shiftStartTime = null;
  let shiftEndTime = null;
  let isOvernightShift = false;

  if (filters.startDate && filters.endDate) {
    // Custom date range takes priority over Period
    const [sy, sm, sd] = filters.startDate.split('-').map(Number);
    const [ey, em, ed] = filters.endDate.split('-').map(Number);
    const rangeStartDay = new Date(sy, sm - 1, sd, 0, 0, 0);
    const rangeEndDay = new Date(ey, em - 1, ed, 0, 0, 0);

    if (matchedShift) {
      const overnight = timeStringToSeconds(matchedShift.StartTime) > timeStringToSeconds(matchedShift.EndTime);
      windowStart = combineDateAndTime(rangeStartDay, matchedShift.StartTime);
      // For single day or multi-day, full shift ends on endDate (+1 day if overnight)
      windowEndExclusive = combineDateAndTime(addDays(rangeEndDay, overnight ? 1 : 0), matchedShift.EndTime);
      if (filters.startDate < filters.endDate) {
        shiftStartTime = matchedShift.StartTime;
        shiftEndTime = matchedShift.EndTime;
        isOvernightShift = overnight;
      }
    } else {
      windowStart = rangeStartDay;
      windowEndExclusive = addDays(rangeEndDay, 1);
    }
  } else if (filters.period === 'Shift') {
    const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    let activeShift = matchedShift || shifts.find((s) => {
      const st = timeStringToSeconds(s.StartTime);
      const en = timeStringToSeconds(s.EndTime);
      return st <= en ? (nowSec >= st && nowSec < en) : (nowSec >= st || nowSec < en);
    });

    // If current time falls in an inter-shift changeover gap (e.g. 15:50-16:00 or 00:50-07:00),
    // pick the most recently active shift instead of showing blank data.
    if (!activeShift && shifts.length > 0) {
      const sorted = [...shifts].sort((a, b) => timeStringToSeconds(a.StartTime) - timeStringToSeconds(b.StartTime));
      const startedBeforeNow = sorted.filter((s) => timeStringToSeconds(s.StartTime) <= nowSec);
      activeShift = startedBeforeNow.length > 0 ? startedBeforeNow[startedBeforeNow.length - 1] : sorted[sorted.length - 1];
    }

    if (activeShift) {
      const stSec = timeStringToSeconds(activeShift.StartTime);
      const enSec = timeStringToSeconds(activeShift.EndTime);
      const baseDay = (stSec > enSec && nowSec < enSec) ? addDays(todayStart, -1) : todayStart;
      windowStart = combineDateAndTime(baseDay, activeShift.StartTime);
      windowEndExclusive = combineDateAndTime(addDays(baseDay, stSec > enSec ? 1 : 0), activeShift.EndTime);
      matchedShift = activeShift;
    } else {
      windowStart = todayStart;
      windowEndExclusive = addDays(todayStart, 1);
    }
  } else if (filters.period === 'Day') {
    if (matchedShift) {
      const overnight = timeStringToSeconds(matchedShift.StartTime) > timeStringToSeconds(matchedShift.EndTime);
      windowStart = combineDateAndTime(todayStart, matchedShift.StartTime);
      windowEndExclusive = combineDateAndTime(addDays(todayStart, overnight ? 1 : 0), matchedShift.EndTime);
    } else {
      windowStart = todayStart;
      windowEndExclusive = addDays(todayStart, 1);
    }
  } else if (filters.period === 'Week') {
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const weekStartDay = addDays(todayStart, diffToMonday);
    const weekEndDay = addDays(weekStartDay, 6);
    if (matchedShift) {
      const overnight = timeStringToSeconds(matchedShift.StartTime) > timeStringToSeconds(matchedShift.EndTime);
      windowStart = combineDateAndTime(weekStartDay, matchedShift.StartTime);
      windowEndExclusive = combineDateAndTime(addDays(weekEndDay, overnight ? 1 : 0), matchedShift.EndTime);
      shiftStartTime = matchedShift.StartTime;
      shiftEndTime = matchedShift.EndTime;
      isOvernightShift = overnight;
    } else {
      windowStart = weekStartDay;
      windowEndExclusive = addDays(weekEndDay, 1);
    }
  } else if (filters.period === 'Month') {
    const monthStartDay = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const monthEndDay = new Date(now.getFullYear(), now.getMonth() + 1, 0, 0, 0, 0);
    if (matchedShift) {
      const overnight = timeStringToSeconds(matchedShift.StartTime) > timeStringToSeconds(matchedShift.EndTime);
      windowStart = combineDateAndTime(monthStartDay, matchedShift.StartTime);
      windowEndExclusive = combineDateAndTime(addDays(monthEndDay, overnight ? 1 : 0), matchedShift.EndTime);
      shiftStartTime = matchedShift.StartTime;
      shiftEndTime = matchedShift.EndTime;
      isOvernightShift = overnight;
    } else {
      windowStart = monthStartDay;
      windowEndExclusive = addDays(monthEndDay, 1);
    }
  }

  return {
    windowStartStr: windowStart ? toSqlLocalDateTime(windowStart) : null,
    windowEndExclStr: windowEndExclusive ? toSqlLocalDateTime(windowEndExclusive) : null,
    shiftStartTime,
    shiftEndTime,
    isOvernightShift,
    activeShift: matchedShift ? matchedShift.Shift : null
  };
}

/**
 * Shared parameterized CTE + WHERE clause for unique deduplicated TicketManagement tickets.
 * Avoids any duplicate TicketID rows or multiplied summary counts across TicketManagement/TicketEscalation.
 */
function prepareFilteredTicketQuery(pool, filters, windowBounds, options = { includeStatusAndSearch: false }) {
  const req = pool.request();
  req.input('WindowStartStr', sql.VarChar(25), windowBounds.windowStartStr);
  req.input('WindowEndExclStr', sql.VarChar(25), windowBounds.windowEndExclStr);
  req.input('ShiftStartTimeStr', sql.VarChar(12), windowBounds.shiftStartTime);
  req.input('ShiftEndTimeStr', sql.VarChar(12), windowBounds.shiftEndTime);
  req.input('IsOvernightShift', sql.Bit, windowBounds.isOvernightShift ? 1 : 0);
  req.input('CreatedBy', sql.NVarChar(100), filters.createdBy && filters.createdBy !== 'All' ? filters.createdBy : null);
  req.input('ActionBy', sql.NVarChar(100), filters.actionBy && filters.actionBy !== 'All' ? filters.actionBy : null);
  req.input('Line', sql.NVarChar(100), filters.line && filters.line !== 'All' ? filters.line : null);

  if (options.includeStatusAndSearch) {
    const statusParam = filters.status && filters.status !== 'All' ? filters.status.toLowerCase() : null;
    req.input('StatusFilter', sql.VarChar(30), statusParam);
    req.input('Search', sql.NVarChar(200), filters.search ? `%${filters.search}%` : null);
  }

  const cte = `
    WITH RankedTickets AS (
      SELECT
        TM.UID,
        TM.TicketID,
        TM.TimeStamp,
        TM.LineID,
        TM.StationID,
        TM.ActivityID,
        TM.PartID,
        TM.EquipmentID,
        TM.BreakdownID,
        TM.EngineNo,
        TM.RaiseBy,
        TM.Reason,
        TM.ActionBy,
        TM.Remark,
        TM.TrackingSeqNo,
        TM.ExpectedClosure,
        TM.TicketStatus,
        TM.UpdatedBy,
        ROW_NUMBER() OVER (
          PARTITION BY TM.TicketID
          ORDER BY TM.TrackingSeqNo DESC, TM.TimeStamp DESC, TM.UID DESC
        ) AS rnLatest,
        MIN(TM.TimeStamp) OVER (PARTITION BY TM.TicketID) AS CreatedTimeStamp
      FROM TicketManagement TM
    ),
    DeduplicatedTickets AS (
      SELECT
        R.UID,
        R.TicketID,
        R.TimeStamp,
        R.CreatedTimeStamp,
        R.LineID,
        R.StationID,
        R.ActivityID,
        R.PartID,
        R.EquipmentID,
        R.BreakdownID,
        R.EngineNo,
        R.RaiseBy,
        R.Reason,
        R.ActionBy,
        R.Remark,
        R.TrackingSeqNo,
        R.ExpectedClosure,
        R.TicketStatus,
        R.UpdatedBy,
        CASE
          WHEN EXISTS (SELECT 1 FROM TicketEscalation TE WHERE TE.TicketID = R.TicketID) THEN CAST(1 AS BIT)
          ELSE CAST(0 AS BIT)
        END AS IsEscalated,
        L.LineName,
        S.StationName,
        S.StationDesc,
        CA.ActivityDesc,
        PV.PartName,
        EQ.EquipmentName
      FROM RankedTickets R
      LEFT JOIN Config_Line L ON R.LineID = L.LineID
      LEFT JOIN Config_Station S ON R.StationID = S.StationID
      LEFT JOIN Config_Activity CA ON R.ActivityID = CA.UID
      LEFT JOIN Config_PartVariant PV ON LTRIM(RTRIM(R.PartID)) = LTRIM(RTRIM(PV.PartID))
      LEFT JOIN Config_Equipment EQ ON R.EquipmentID = EQ.EquipmentID
      WHERE R.rnLatest = 1
        AND (@WindowStartStr IS NULL OR R.TimeStamp >= CONVERT(DATETIME, @WindowStartStr, 120))
        AND (@WindowEndExclStr IS NULL OR R.TimeStamp < CONVERT(DATETIME, @WindowEndExclStr, 120))
        AND (
          @ShiftStartTimeStr IS NULL OR @ShiftEndTimeStr IS NULL
          OR (
            @IsOvernightShift = 0
            AND CAST(R.TimeStamp AS TIME) >= CAST(@ShiftStartTimeStr AS TIME)
            AND CAST(R.TimeStamp AS TIME) < CAST(@ShiftEndTimeStr AS TIME)
          )
          OR (
            @IsOvernightShift = 1
            AND (
              CAST(R.TimeStamp AS TIME) >= CAST(@ShiftStartTimeStr AS TIME)
              OR CAST(R.TimeStamp AS TIME) < CAST(@ShiftEndTimeStr AS TIME)
            )
          )
        )
        AND (@CreatedBy IS NULL OR LOWER(LTRIM(RTRIM(R.RaiseBy))) = LOWER(LTRIM(RTRIM(@CreatedBy))))
        AND (@ActionBy IS NULL OR LOWER(LTRIM(RTRIM(R.ActionBy))) = LOWER(LTRIM(RTRIM(@ActionBy))))
        AND (@Line IS NULL OR L.LineName = @Line OR CAST(R.LineID AS VARCHAR(20)) = @Line)
    )
  `;

  return { req, cte };
}

/**
 * Section 4: Unique summary card counts (TotalCreated, TotalOpened, TotalClosed, TotalEscalated).
 */
async function fetchSummaryCards(filters, windowBounds) {
  const pool = await getPool();
  const { req, cte } = prepareFilteredTicketQuery(pool, filters, windowBounds, { includeStatusAndSearch: false });

  const sqlText = `
    ${cte}
    SELECT
      COUNT(DISTINCT D.TicketID) AS totalCreated,
      ISNULL(SUM(CASE WHEN D.TicketStatus = 1 THEN 1 ELSE 0 END), 0) AS totalOpened,
      ISNULL(SUM(CASE WHEN D.TicketStatus = 2 THEN 1 ELSE 0 END), 0) AS totalClosed,
      ISNULL(SUM(CASE WHEN D.IsEscalated = 1 THEN 1 ELSE 0 END), 0) AS totalEscalated
    FROM DeduplicatedTickets D
  `;

  const result = await req.query(sqlText);
  const row = result.recordset?.[0] || {};
  return {
    totalCreated: Number(row.totalCreated) || 0,
    totalOpened: Number(row.totalOpened) || 0,
    totalClosed: Number(row.totalClosed) || 0,
    totalEscalated: Number(row.totalEscalated) || 0
  };
}

/**
 * Section 5: Deduplicated Ticket Details list with PK LEFT JOINs to Master tables.
 */
async function fetchTickets(filters, windowBounds) {
  const pool = await getPool();
  const { req, cte } = prepareFilteredTicketQuery(pool, filters, windowBounds, { includeStatusAndSearch: true });

  const sqlText = `
    ${cte}
    SELECT
      D.UID,
      D.TicketID,
      D.Reason,
      D.TimeStamp,
      D.CreatedTimeStamp,
      D.LineID,
      D.LineName,
      D.StationID,
      D.StationName,
      D.StationDesc,
      D.ActivityID,
      D.ActivityDesc,
      D.PartID,
      D.PartName,
      D.EquipmentID,
      D.EquipmentName,
      D.BreakdownID,
      D.EngineNo,
      D.RaiseBy,
      D.ActionBy,
      D.Remark,
      D.TrackingSeqNo,
      D.ExpectedClosure,
      D.TicketStatus,
      D.UpdatedBy,
      D.IsEscalated
    FROM DeduplicatedTickets D
    WHERE (
      @StatusFilter IS NULL
      OR (@StatusFilter = 'escalated' AND D.IsEscalated = 1)
      OR (@StatusFilter = 'open' AND D.TicketStatus = 1)
      OR (@StatusFilter = '1' AND D.TicketStatus = 1)
      OR (@StatusFilter = 'closed' AND D.TicketStatus = 2)
      OR (@StatusFilter = '2' AND D.TicketStatus = 2)
    )
    AND (
      @Search IS NULL
      OR CAST(D.TicketID AS VARCHAR(20)) LIKE @Search
      OR ('tkt-' + CAST(D.TicketID AS VARCHAR(20))) LIKE @Search
      OR LOWER(ISNULL(D.Reason, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.Remark, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.EngineNo, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.LineName, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.StationName, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.ActivityDesc, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.PartName, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.EquipmentName, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.RaiseBy, '')) LIKE LOWER(@Search)
      OR LOWER(ISNULL(D.ActionBy, '')) LIKE LOWER(@Search)
    )
    ORDER BY D.TicketID DESC
  `;

  const result = await req.query(sqlText);
  return result.recordset || [];
}

/**
 * Section 6: Ticket Communication Details (TicketManagement history + TicketEscalation events).
 * Supports single TicketID or batch TicketID list for composite endpoint.
 */
async function fetchCommunicationsByTicketIds(ticketIds) {
  if (!ticketIds || ticketIds.length === 0) return { normalUpdates: [], escalations: [] };
  const pool = await getPool();

  const buildInClause = (req, prefix) => {
    const placeholders = ticketIds.map((id, i) => {
      const name = `${prefix}${i}`;
      req.input(name, sql.Int, id);
      return `@${name}`;
    });
    return placeholders.join(', ');
  };

  const reqTm = pool.request();
  const inTm = buildInClause(reqTm, 'TId');
  const tmSql = `
    SELECT
      TM.UID,
      TM.TicketID,
      TM.ActionBy,
      TM.RaiseBy,
      TM.Remark,
      TM.TimeStamp,
      TM.TrackingSeqNo,
      TM.TicketStatus,
      TM.UpdatedBy,
      CU.UserName AS UpdatedByName,
      R.RoleName AS UpdatedByRole
    FROM TicketManagement TM
    LEFT JOIN Config_User CU ON LTRIM(RTRIM(TM.UpdatedBy)) = LTRIM(RTRIM(CU.UserID))
    LEFT JOIN Config_Role R ON CU.DepartmentRoleID = R.RoleID
    WHERE TM.TicketID IN (${inTm})
    ORDER BY TM.TimeStamp ASC, TM.TrackingSeqNo ASC, TM.UID ASC
  `;

  const reqEsc = pool.request();
  const inEsc = buildInClause(reqEsc, 'EId');
  const escSql = `
    SELECT
      TE.UID,
      TE.TicketID,
      TE.EscalationBy,
      UB.UserName AS EscalationByName,
      RB.RoleName AS EscalationByRole,
      DB.DepartmentName AS EscalationByDepartment,
      TE.EscalationTo,
      UT.UserName AS EscalationToName,
      RT.RoleName AS EscalationToRole,
      DT.DepartmentName AS EscalationToDepartment,
      TE.EscalationRemark,
      TE.EscalationAt,
      TE.EscalationToRemark
    FROM TicketEscalation TE
    LEFT JOIN Config_User UB ON LTRIM(RTRIM(TE.EscalationBy)) = LTRIM(RTRIM(UB.UserID))
    LEFT JOIN Config_Role RB ON UB.DepartmentRoleID = RB.RoleID
    LEFT JOIN Config_Department DB ON UB.DepartmentID = DB.DepartmentID
    LEFT JOIN Config_User UT ON LTRIM(RTRIM(TE.EscalationTo)) = LTRIM(RTRIM(UT.UserID))
    LEFT JOIN Config_Role RT ON UT.DepartmentRoleID = RT.RoleID
    LEFT JOIN Config_Department DT ON UT.DepartmentID = DT.DepartmentID
    WHERE TE.TicketID IN (${inEsc})
    ORDER BY TE.EscalationAt ASC, TE.UID ASC
  `;

  const [tmRes, escRes] = await Promise.all([reqTm.query(tmSql), reqEsc.query(escSql)]);
  return {
    normalUpdates: tmRes.recordset || [],
    escalations: escRes.recordset || []
  };
}

/**
 * Section 7: Engine Hold Details from Prod_EngineHold + EngineNo from Prod_Defect_Log by TicketID.
 */
async function fetchEngineHoldsByTicketIds(ticketIds) {
  if (!ticketIds || ticketIds.length === 0) return [];
  const pool = await getPool();
  const req = pool.request();
  const placeholders = ticketIds.map((id, i) => {
    const name = `HId${i}`;
    req.input(name, sql.Int, id);
    return `@${name}`;
  });

  const sqlText = `
    SELECT
      EH.UID,
      EH.TicketID,
      EH.AuditGroup,
      EH.HoldType,
      EH.PartID,
      PV.PartName,
      EH.PartBatchID,
      EH.PlanID,
      DE.EngineNo,
      EH.ForwardQty,
      EH.BackwordQty,
      EH.OkQty,
      EH.RejectedQty,
      EH.Status
    FROM Prod_EngineHold EH
    LEFT JOIN Config_PartVariant PV ON LTRIM(RTRIM(EH.PartID)) = LTRIM(RTRIM(PV.PartID))
    OUTER APPLY (
      SELECT STRING_AGG(D.EngineNo, ', ') AS EngineNo
      FROM (
        SELECT DISTINCT LTRIM(RTRIM(DL.EngineNo)) AS EngineNo
        FROM Prod_Defect_Log DL
        WHERE DL.TicketID = EH.TicketID
          AND DL.EngineNo IS NOT NULL
          AND LTRIM(RTRIM(DL.EngineNo)) <> ''
      ) D
    ) DE
    WHERE EH.TicketID IN (${placeholders.join(', ')})
    ORDER BY EH.TicketID DESC, EH.UID ASC
  `;

  const res = await req.query(sqlText);
  return res.recordset || [];
}

/**
 * Section 8: Engine Hold Expanded View (Prod_Defect_Log) using PK LEFT JOINs:
 * - Prod_Defect_Log.InspectionRefID = Config_Inspection_Point.UID
 * - Prod_Defect_Log.DefectRefID = Config_Inspection_Defect.UID
 * - Prod_Defect_Log.UpdatedBy = Config_User.UserID
 */
async function fetchDefectLogsByTicketIds(ticketIds) {
  if (!ticketIds || ticketIds.length === 0) return [];
  const pool = await getPool();
  const req = pool.request();
  const placeholders = ticketIds.map((id, i) => {
    const name = `DId${i}`;
    req.input(name, sql.Int, id);
    return `@${name}`;
  });

  const sqlText = `
    SELECT
      DL.DefectLogID,
      DL.TicketID,
      DL.TimeStamp,
      DL.InspectionRefID,
      CIP.InspectionPointName,
      DL.DefectRefID,
      CID.DefectName,
      DL.EngineNo,
      DL.Remark,
      DL.EngineStatus,
      DL.DefectStatus,
      DL.UpdatedBy,
      CU.UserName AS UpdatedByName,
      DL.LastUpdatedTime,
      DL.QAlert
    FROM Prod_Defect_Log DL
    LEFT JOIN Config_Inspection_Point CIP ON DL.InspectionRefID = CIP.UID
    LEFT JOIN Config_Inspection_Defect CID ON DL.DefectRefID = CID.UID
    LEFT JOIN Config_User CU ON LTRIM(RTRIM(DL.UpdatedBy)) = LTRIM(RTRIM(CU.UserID))
    WHERE DL.TicketID IN (${placeholders.join(', ')})
    ORDER BY DL.TimeStamp ASC, DL.DefectLogID ASC
  `;

  const res = await req.query(sqlText);
  return res.recordset || [];
}

module.exports = {
  fetchShifts,
  fetchDepartmentsAndManagers,
  fetchLines,
  resolveReportingWindow,
  fetchSummaryCards,
  fetchTickets,
  fetchCommunicationsByTicketIds,
  fetchEngineHoldsByTicketIds,
  fetchDefectLogsByTicketIds
};
