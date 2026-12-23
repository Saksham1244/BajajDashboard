const ticketReportRepo = require('../repositories/ticketReportRepository');

const ENGINE_STATUS_LABELS = {
  1: 'Plan',
  2: 'Kit Started',
  3: 'Kit Inspected',
  4: 'VR Engine on Main Line',
  5: 'EIN Engine on Main Line',
  6: 'Not OK',
  8: 'OK Bypass',
  9: 'Completed Engine',
  10: 'FG Engine',
  11: 'Engine Scrapped',
  12: 'Material Hold',
  14: 'For Prod Rework',
  15: 'Prod Rework OK',
  16: 'Prod Hold',
  18: 'Prod Rejected',
  19: 'For IPQC Rework',
  20: 'IPQC Rework OK',
  21: 'IPQC Hold',
  22: 'IPQC Hold Cleared',
  23: 'IPQC Rejected',
  24: 'FQC Rework',
  25: 'FG Rework OK',
  26: 'FQC Hold',
  27: 'FQC Hold Cleared',
  28: 'FG Rejected'
};

function mapTicketStatusText(ticketStatus) {
  if (Number(ticketStatus) === 2) return 'Closed';
  if (Number(ticketStatus) === 1) return 'Open';
  return 'Open';
}

function mapHoldType(holdType) {
  if (Number(holdType) === 1) return 'Line Hold';
  if (Number(holdType) === 2) return 'Quality Hold';
  if (Number(holdType) === 3) return 'Material Hold';
  return holdType !== null && holdType !== undefined ? `Type ${holdType}` : '-';
}

function mapHoldStatus(status) {
  if (Number(status) === 1) return 'Active Hold';
  if (Number(status) === 2) return 'Under Inspection';
  if (Number(status) === 3) return 'Released';
  return status !== null && status !== undefined ? `Status ${status}` : '-';
}

/**
 * Shape chronological combined communication timeline from TicketManagement + TicketEscalation rows.
 */
function formatCommunicationTimeline(normalUpdates, escalations) {
  const timeline = [];

  for (const row of normalUpdates) {
    timeline.push({
      TicketID: row.TicketID,
      entryType: 'NORMAL_UPDATE',
      ActionBy: row.ActionBy || null,
      RaiseBy: row.RaiseBy || null,
      Department: row.ActionBy || row.RaiseBy || '-',
      Role: row.UpdatedByRole || (row.ActionBy === 'Quality' ? 'QA' : row.ActionBy === 'Maintenance' ? 'Maintenance' : 'Production'),
      Remark: row.Remark || null,
      TimeDate: row.TimeStamp,
      UpdatedBy: row.UpdatedByName || row.UpdatedBy || null,
      TrackingSeqNo: row.TrackingSeqNo,
      TicketStatus: row.TicketStatus
    });
  }

  for (const esc of escalations) {
    const isManagerTarget = String(esc.EscalationToRole || '').trim().toLowerCase() === 'manager';
    const combinedRemark = esc.EscalationToRemark
      ? `${esc.EscalationRemark || ''} | Response: ${esc.EscalationToRemark}`.trim()
      : (esc.EscalationRemark || null);

    timeline.push({
      TicketID: esc.TicketID,
      entryType: 'ESCALATION',
      EscalationBy: esc.EscalationByName || esc.EscalationBy,
      EscalationById: esc.EscalationBy,
      EscalationByRole: esc.EscalationByRole || null,
      EscalationTo: esc.EscalationToName || esc.EscalationTo,
      EscalationToId: esc.EscalationTo,
      EscalationToRole: esc.EscalationToRole || null,
      isHigherManagement: isManagerTarget,
      EscalationRemark: esc.EscalationRemark || null,
      EscalationAt: esc.EscalationAt,
      EscalationToRemark: esc.EscalationToRemark || null,
      Department: isManagerTarget ? 'Higher Management' : (esc.EscalationToDepartment || 'Manager'),
      Role: esc.EscalationToRole || 'Manager',
      Remark: combinedRemark,
      TimeDate: esc.EscalationAt
    });
  }

  timeline.sort((a, b) => new Date(a.TimeDate).getTime() - new Date(b.TimeDate).getTime());
  return timeline;
}

/**
 * Shape Prod_EngineHold record for API response.
 */
function formatHoldRow(row) {
  return {
    UID: row.UID,
    TicketID: row.TicketID,
    AuditGroup: row.AuditGroup !== null && row.AuditGroup !== undefined ? `Group ${row.AuditGroup}` : null,
    AuditGroupCode: row.AuditGroup,
    HoldType: mapHoldType(row.HoldType),
    HoldTypeCode: row.HoldType,
    PartID: row.PartName || row.PartID || '-',
    RawPartID: row.PartID || null,
    PartBatchID: row.PartBatchID || '-',
    PlanID: row.PlanID ? `PLAN-${row.PlanID}` : '-',
    RawPlanID: row.PlanID ?? null,
    EngineNo: row.EngineNo || '-',
    ForwardQty: Number(row.ForwardQty) || 0,
    BackwardQty: Number(row.BackwordQty) || 0,
    OkQty: Number(row.OkQty) || 0,
    RejectedQty: Number(row.RejectedQty) || 0,
    Status: mapHoldStatus(row.Status),
    StatusCode: row.Status
  };
}

/**
 * Shape Prod_Defect_Log record for Engine Hold Expanded View.
 */
function formatDefectRow(row) {
  return {
    DefectLogID: row.DefectLogID,
    TicketID: row.TicketID,
    InspectionPoint: row.InspectionPointName || (row.InspectionRefID ? `Point ${row.InspectionRefID}` : '-'),
    InspectionRefID: row.InspectionRefID,
    DefectPoint: row.DefectName || (row.DefectRefID ? `Defect ${row.DefectRefID}` : '-'),
    DefectRefID: row.DefectRefID,
    EngineNo: row.EngineNo || '-',
    Remark: row.Remark || '-',
    DateTime: row.TimeStamp,
    EngineStatus: ENGINE_STATUS_LABELS[row.EngineStatus] || `Status ${row.EngineStatus}`,
    EngineStatusCode: row.EngineStatus,
    DefectStatus: Number(row.DefectStatus) === 1 ? 'Pending' : Number(row.DefectStatus) === 2 ? 'Resolved' : `Status ${row.DefectStatus}`,
    DefectStatusCode: row.DefectStatus,
    UpdatedBy: row.UpdatedByName || row.UpdatedBy || '-',
    UpdatedById: row.UpdatedBy || null,
    LastUpdatedTime: row.LastUpdatedTime,
    QAlert: row.QAlert
  };
}

/**
 * Shape deduplicated TicketManagement master row for Ticket Details listing.
 */
function formatTicketRow(row) {
  const ticketStatus = Number(row.TicketStatus);
  const statusText = mapTicketStatusText(ticketStatus);
  const isEscalated = Boolean(row.IsEscalated);

  return {
    TicketID: row.TicketID,
    Reason: row.Reason || null,
    TimeDate: row.TimeStamp,
    CreatedTimeDate: row.CreatedTimeStamp,
    LineName: row.LineName || (row.LineID ? `Line ${row.LineID}` : '-'),
    StationName: row.StationName ? `${row.StationName}${row.StationDesc ? ` (${row.StationDesc})` : ''}` : (row.StationID ? `Station ${row.StationID}` : '-'),
    ActivityDesc: row.ActivityDesc || '-',
    PartName: row.PartName || row.PartID || '-',
    EquipmentName: row.EquipmentName || '-',
    BreakdownID: row.BreakdownID ?? null,
    EngineNo: row.EngineNo || '-',
    RaiseBy: row.RaiseBy || '-',
    ActionBy: row.ActionBy || '-',
    Remark: row.Remark || '-',
    ExpectedClosure: row.ExpectedClosure,
    TicketStatus: ticketStatus,
    statusText,
    isEscalated
  };
}

/**
 * GET /api/trace/ticket-report/filters
 */
async function getFilterMetadata() {
  const [shifts, deptMgr, lines] = await Promise.all([
    ticketReportRepo.fetchShifts(),
    ticketReportRepo.fetchDepartmentsAndManagers(),
    ticketReportRepo.fetchLines()
  ]);

  const deptNames = deptMgr.departments.map((d) => d.DepartmentName);
  return {
    shifts: [
      { value: 'All', label: 'All', StartTime: null, EndTime: null },
      ...shifts.map((s) => ({
        value: s.Shift,
        label: s.SessionDesc ? `${s.Shift} (${s.StartTime} - ${s.EndTime})` : s.Shift,
        Shift: s.Shift,
        StartTime: s.StartTime,
        EndTime: s.EndTime
      }))
    ],
    createdByOptions: ['All', ...deptNames],
    actionByOptions: ['All', ...deptNames],
    departments: ['All', ...deptNames],
    lines: ['All', ...lines.map((l) => l.LineName)],
    statuses: ['All', 'Open', 'Closed', 'Escalated'],
    higherManagementUsers: deptMgr.managers
  };
}

/**
 * Resolve Config_Shift window once per request via repository helper.
 */
async function resolveFiltersWithShifts(filters) {
  const shifts = await ticketReportRepo.fetchShifts();
  const windowBounds = ticketReportRepo.resolveReportingWindow(filters, shifts);
  return { shifts, windowBounds };
}

/**
 * GET /api/trace/ticket-report/summary
 */
async function getSummaryCards(filters) {
  const { windowBounds } = await resolveFiltersWithShifts(filters);
  const kpis = await ticketReportRepo.fetchSummaryCards(filters, windowBounds);
  return {
    kpis,
    appliedWindow: {
      period: filters.startDate && filters.endDate ? 'Custom' : filters.period,
      startTime: windowBounds.windowStartStr,
      endTimeExclusive: windowBounds.windowEndExclStr,
      shift: windowBounds.activeShift || 'All'
    }
  };
}

/**
 * GET /api/trace/ticket-report/tickets
 */
async function getTicketDetails(filters) {
  const { windowBounds } = await resolveFiltersWithShifts(filters);
  const rawTickets = await ticketReportRepo.fetchTickets(filters, windowBounds);
  return {
    tickets: rawTickets.map(formatTicketRow),
    appliedWindow: {
      period: filters.startDate && filters.endDate ? 'Custom' : filters.period,
      startTime: windowBounds.windowStartStr,
      endTimeExclusive: windowBounds.windowEndExclStr,
      shift: windowBounds.activeShift || 'All'
    }
  };
}

/**
 * GET /api/trace/ticket-report/tickets/:ticketId/communication
 */
async function getTicketCommunication(ticketId) {
  const { normalUpdates, escalations } = await ticketReportRepo.fetchCommunicationsByTicketIds([ticketId]);
  return {
    ticketId,
    communications: formatCommunicationTimeline(normalUpdates, escalations)
  };
}

/**
 * GET /api/trace/ticket-report/tickets/:ticketId/engine-hold
 */
async function getEngineHoldDetails(ticketId) {
  const holds = await ticketReportRepo.fetchEngineHoldsByTicketIds([ticketId]);
  return {
    ticketId,
    hasRecords: holds.length > 0,
    engineHolds: holds.map(formatHoldRow)
  };
}

/**
 * GET /api/trace/ticket-report/tickets/:ticketId/defects
 */
 async function getDefectDetails(ticketId) {
  const defects = await ticketReportRepo.fetchDefectLogsByTicketIds([ticketId]);
  return {
    ticketId,
    defects: defects.map(formatDefectRow)
  };
}

/**
 * Composite payload handler preserving backward compatibility with TicketEscalationReport.jsx
 * while following all new Spec SQL rules cleanly.
 */
async function getCompositeTicketReport(filters) {
  const [metadata, { windowBounds }] = await Promise.all([
    getFilterMetadata(),
    resolveFiltersWithShifts(filters)
  ]);

  const [kpis, rawTickets] = await Promise.all([
    ticketReportRepo.fetchSummaryCards(filters, windowBounds),
    ticketReportRepo.fetchTickets(filters, windowBounds)
  ]);

  const ticketIds = rawTickets.map((t) => t.TicketID);

  let normalUpdates = [];
  let escalations = [];
  let holdRows = [];
  let defectRows = [];

  if (ticketIds.length > 0) {
    const [comms, holds, defects] = await Promise.all([
      ticketReportRepo.fetchCommunicationsByTicketIds(ticketIds),
      ticketReportRepo.fetchEngineHoldsByTicketIds(ticketIds),
      ticketReportRepo.fetchDefectLogsByTicketIds(ticketIds)
    ]);
    normalUpdates = comms.normalUpdates;
    escalations = comms.escalations;
    holdRows = holds;
    defectRows = defects;
  }

  const tickets = rawTickets.map((row) => {
    const formatted = formatTicketRow(row);
    const tUpdates = normalUpdates.filter((u) => u.TicketID === row.TicketID);
    const tEsc = escalations.filter((e) => e.TicketID === row.TicketID);
    const tHolds = holdRows.filter((h) => h.TicketID === row.TicketID).map(formatHoldRow);
    const tDefects = defectRows.filter((d) => d.TicketID === row.TicketID).map(formatDefectRow);

    return {
      ...formatted,
      communications: formatCommunicationTimeline(tUpdates, tEsc),
      engineHold: {
        holdSummary: tHolds,
        defectDetails: tDefects
      }
    };
  });

  return {
    kpis,
    tickets,
    filterOptions: {
      lines: metadata.lines,
      statuses: metadata.statuses,
      departments: metadata.departments,
      createdByOptions: metadata.createdByOptions,
      actionByOptions: metadata.actionByOptions,
      shifts: metadata.shifts.map((s) => s.value),
      shiftDetails: metadata.shifts,
      higherManagementUsers: metadata.higherManagementUsers
    },
    appliedWindow: {
      period: filters.startDate && filters.endDate ? 'Custom' : filters.period,
      startTime: windowBounds.windowStartStr,
      endTimeExclusive: windowBounds.windowEndExclStr,
      shift: windowBounds.activeShift || 'All'
    }
  };
}

module.exports = {
  getFilterMetadata,
  getSummaryCards,
  getTicketDetails,
  getTicketCommunication,
  getEngineHoldDetails,
  getDefectDetails,
  getCompositeTicketReport
};
