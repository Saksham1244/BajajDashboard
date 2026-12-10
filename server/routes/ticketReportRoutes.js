const express = require('express');
const ticketReportController = require('../controllers/ticketReportController');

const router = express.Router();

// Individual MES Ticket Report endpoints (mounted under /api/trace)
router.get('/ticket-report/filters', ticketReportController.getFilters);
router.get('/ticket-report/summary', ticketReportController.getSummary);
router.get('/ticket-report/tickets', ticketReportController.getTickets);
router.get('/ticket-report/tickets/:ticketId/communication', ticketReportController.getTicketCommunication);
router.get('/ticket-report/tickets/:ticketId/engine-hold', ticketReportController.getTicketEngineHold);
router.get('/ticket-report/tickets/:ticketId/defects', ticketReportController.getTicketDefects);

// Backward-compatible composite endpoint used by TicketEscalationReport.jsx
router.get('/ticket-escalation', ticketReportController.getCompositeReport);

module.exports = router;
