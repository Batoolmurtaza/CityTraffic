const { queueQuerySchema, transitionBodySchema } = require('../queue/validation');
const queueService = require('../services/queueService');

function sendValidationError(res, error) {
  return res.status(400).json({
    error: 'Validation error',
    message: error.issues.map((issue) => issue.message).join('; '),
  });
}

function validId(id) {
  return /^[a-f\d]{24}$/i.test(id);
}

function createQueueController(db, AuditLog) {
  return {
    async list(req, res) {
      const parsed = queueQuerySchema.safeParse(req.query);
      if (!parsed.success) return sendValidationError(res, parsed.error);
      return res.json(await queueService.getQueue(db, parsed.data));
    },

    async detail(req, res) {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const incident = await queueService.getIncidentDetail(db, AuditLog, req.params.id);
      if (!incident) return res.status(404).json({ error: 'Not Found', message: 'Incident was not found' });
      return res.json(incident);
    },

    async transition(req, res) {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const parsed = transitionBodySchema.safeParse(req.body);
      if (!parsed.success) return sendValidationError(res, parsed.error);
      const incident = await queueService.transitionIncident(
        db,
        AuditLog,
        req.params.id,
        req.user.id,
        parsed.data,
      );
      return res.json(incident);
    },
  };
}

module.exports = createQueueController;
