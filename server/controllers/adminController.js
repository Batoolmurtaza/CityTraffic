const { z } = require('zod');
const adminService = require('../services/adminService');

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId');
const auditQuerySchema = z.object({
  userId: objectIdSchema.optional(),
  action: z.string().trim().max(100).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({ code: 'custom', path: ['from'], message: 'from must be on or before to' });
  }
});

function validationError(res, error) {
  return res.status(400).json({
    error: 'Validation error',
    message: error.issues.map((issue) => issue.message).join('; '),
  });
}

function validId(id) {
  return /^[a-f\d]{24}$/i.test(id);
}

function normalizeAuditQueryDates(query, rawQuery) {
  const parsed = { ...query };
  if (parsed.to && /^\d{4}-\d{2}-\d{2}$/.test(rawQuery.to)) {
    parsed.to.setUTCHours(23, 59, 59, 999);
  }
  return parsed;
}

function createAdminController(db, AuditLog) {
  return {
    async listAreas(req, res) {
      return res.json(await adminService.getAreas(db));
    },

    async importArea(req, res) {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const result = await adminService.startOsmImport(db, AuditLog, req.user.id, req.params.id, null);
      if (result.status !== 202) {
        return res.status(result.status).json({
          error: result.status === 501 ? 'Not Implemented' : result.status === 409 ? 'Conflict' : 'Not Found',
          message: result.message,
        });
      }
      return res.status(202).json(result.data);
    },

    async listAudit(req, res) {
      const parsed = auditQuerySchema.safeParse(req.query);
      if (!parsed.success) return validationError(res, parsed.error);
      const query = normalizeAuditQueryDates(parsed.data, req.query);
      return res.json(await adminService.getAuditLogs(db, query));
    },
  };
}

module.exports = createAdminController;
