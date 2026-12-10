const ticketReportService = require('../services/ticketReportService');
const ticketReportRepo = require('../repositories/ticketReportRepository');

const VALID_PERIODS = new Set(['Shift', 'Day', 'Week', 'Month']);
const VALID_STATUSES = new Set(['All', 'Open', 'Closed', 'Escalated', '1', '2']);
const ISO_DATE_RX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr) {
  if (!ISO_DATE_RX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function normalizePeriod(raw) {
  if (!raw) return 'Shift';
  const trimmed = String(raw).trim().toLowerCase();
  const match = ['Shift', 'Day', 'Week', 'Month'].find((p) => p.toLowerCase() === trimmed);
  return match || null;
}

/**
 * Parse and strictly validate common + report-specific query parameters.
 * Throws a 400 validation error object when inputs fail validation.
 */
async function validateAndParseReportFilters(query = {}) {
  const period = normalizePeriod(query.period);
  if (!period || !VALID_PERIODS.has(period)) {
    const err = new Error("Invalid 'period'. Allowed values: Shift, Day, Week, Month.");
    err.statusCode = 400;
    throw err;
  }

  const startDate = query.startDate ? String(query.startDate).trim() : '';
  const endDate = query.endDate ? String(query.endDate).trim() : '';

  if ((startDate && !endDate) || (!startDate && endDate)) {
    const err = new Error("Both 'startDate' and 'endDate' (YYYY-MM-DD) are required when using custom date range.");
    err.statusCode = 400;
    throw err;
  }

  if (startDate && endDate) {
    if (!isValidCalendarDate(startDate) || !isValidCalendarDate(endDate)) {
      const err = new Error("Invalid 'startDate' or 'endDate'. Expected valid YYYY-MM-DD date.");
      err.statusCode = 400;
      throw err;
    }
    if (startDate > endDate) {
      const err = new Error("'startDate' must be less than or equal to 'endDate'.");
      err.statusCode = 400;
      throw err;
    }
  }

  const rawShift = query.shift ? String(query.shift).trim() : 'All';
  let shift = 'All';
  if (rawShift && rawShift.toLowerCase() !== 'all' && rawShift.toLowerCase() !== 'all shifts') {
    const normalizedInput = rawShift.replace(/^shift\s+/i, '').trim().toUpperCase();
    const configuredShifts = await ticketReportRepo.fetchShifts();
    const found = configuredShifts.find(
      (s) => String(s.Shift).trim().toUpperCase() === normalizedInput
    );
    if (!found) {
      const allowed = configuredShifts.map((s) => s.Shift).join(', ') || 'None configured';
      const err = new Error(`Invalid 'shift' value '${rawShift}'. Configured shifts: ${allowed}`);
      err.statusCode = 400;
      throw err;
    }
    shift = found.Shift;
  }

  const rawStatus = query.status ? String(query.status).trim() : 'All';
  const matchedStatus = Array.from(VALID_STATUSES).find((s) => s.toLowerCase() === rawStatus.toLowerCase());
  if (!matchedStatus) {
    const err = new Error("Invalid 'status'. Allowed values: All, Open, Closed, Escalated.");
    err.statusCode = 400;
    throw err;
  }

  const createdBy = query.createdBy ? String(query.createdBy).trim() : 'All';
  const actionBy = query.actionBy ? String(query.actionBy).trim() : 'All';
  const line = query.line ? String(query.line).trim() : 'All';
  const search = query.search ? String(query.search).trim() : '';

  return {
    period,
    startDate: startDate || null,
    endDate: endDate || null,
    shift,
    createdBy: createdBy || 'All',
    actionBy: actionBy || 'All',
    line: line || 'All',
    status: matchedStatus,
    search
  };
}

function parseTicketIdParam(rawId) {
  if (rawId === undefined || rawId === null || !/^\d+$/.test(String(rawId).trim())) {
    const err = new Error("Invalid 'ticketId' parameter. Must be a positive integer.");
    err.statusCode = 400;
    throw err;
  }
  const id = Number(String(rawId).trim());
  if (!Number.isSafeInteger(id) || id <= 0) {
    const err = new Error("Invalid 'ticketId' parameter. Must be greater than zero.");
    err.statusCode = 400;
    throw err;
  }
  return id;
}

function handleError(res, err) {
  const status = err.statusCode || 500;
  if (status >= 500) {
    console.error('[TicketReportController Error]', err);
  }
  return res.status(status).json({
    success: false,
    error: err.message || 'Internal server error'
  });
}

async function getFilters(req, res) {
  try {
    const data = await ticketReportService.getFilterMetadata();
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

async function getSummary(req, res) {
  try {
    const filters = await validateAndParseReportFilters(req.query);
    const data = await ticketReportService.getSummaryCards(filters);
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

async function getTickets(req, res) {
  try {
    const filters = await validateAndParseReportFilters(req.query);
    const data = await ticketReportService.getTicketDetails(filters);
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

async function getTicketCommunication(req, res) {
  try {
    const ticketId = parseTicketIdParam(req.params.ticketId);
    const data = await ticketReportService.getTicketCommunication(ticketId);
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

async function getTicketEngineHold(req, res) {
  try {
    const ticketId = parseTicketIdParam(req.params.ticketId);
    const data = await ticketReportService.getEngineHoldDetails(ticketId);
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

async function getTicketDefects(req, res) {
  try {
    const ticketId = parseTicketIdParam(req.params.ticketId);
    const data = await ticketReportService.getDefectDetails(ticketId);
    return res.json({ success: true, ...data });
  } catch (err) {
    return handleError(res, err);
  }
}

/**
 * Compatible composite endpoint for GET /api/trace/ticket-escalation
 */
async function getCompositeReport(req, res) {
  try {
    const filters = await validateAndParseReportFilters(req.query);
    const data = await ticketReportService.getCompositeTicketReport(filters);
    return res.json(data);
  } catch (err) {
    return handleError(res, err);
  }
}

module.exports = {
  getFilters,
  getSummary,
  getTickets,
  getTicketCommunication,
  getTicketEngineHold,
  getTicketDefects,
  getCompositeReport
};
