const { ObjectId } = require('mongodb');
const { z } = require('zod');
const createAlertsService = require('../services/alertsService');

const severitySchema = z.enum(['property', 'injury', 'fatal']);
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId');
const createAreaSchema = z.object({
  kind: z.literal('area'),
  name: z.string().trim().min(1).max(60),
  areaId: objectIdSchema,
  minSeverity: severitySchema.default('injury'),
});
const createRouteSchema = z.object({
  kind: z.literal('route'),
  name: z.string().trim().min(1).max(60),
  roadIds: z.array(objectIdSchema).min(1),
  minSeverity: severitySchema.default('injury'),
});
const createSchema = z.discriminatedUnion('kind', [createAreaSchema, createRouteSchema]);
const updateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  minSeverity: severitySchema.optional(),
  enabled: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required');
const notificationsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

function validationError(res, error) {
  return res.status(400).json({
    error: 'Validation error',
    message: error.issues.map((issue) => issue.message).join('; '),
  });
}

function createAlertsController(db, AlertSubscription) {
  const service = createAlertsService(db, AlertSubscription);

  return {
    async list(req, res) {
      return res.json(await service.listSubscriptions(req.user.id));
    },

    async create(req, res) {
      const parsed = createSchema.safeParse(req.body);
      if (!parsed.success) return validationError(res, parsed.error);
      const values = {
        ...parsed.data,
        ...(parsed.data.kind === 'area'
          ? { areaId: new ObjectId(parsed.data.areaId) }
          : { roadIds: parsed.data.roadIds.map((id) => new ObjectId(id)) }),
      };
      const subscription = await service.createSubscription(req.user.id, values);
      return res.status(201).json(subscription);
    },

    async update(req, res) {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const parsed = updateSchema.safeParse(req.body);
      if (!parsed.success) return validationError(res, parsed.error);
      const subscription = await service.updateSubscription(
        req.user.id,
        new ObjectId(req.params.id),
        parsed.data,
      );
      if (!subscription) return res.status(404).json({ error: 'Not Found', message: 'Alert subscription was not found' });
      return res.json(subscription);
    },

    async remove(req, res) {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const deleted = await service.deleteSubscription(req.user.id, new ObjectId(req.params.id));
      if (!deleted) return res.status(404).json({ error: 'Not Found', message: 'Alert subscription was not found' });
      return res.status(204).end();
    },

    async notifications(req, res) {
      const parsed = notificationsQuery.safeParse(req.query);
      if (!parsed.success) return validationError(res, parsed.error);
      return res.json(await service.getNotifications(req.user.id, parsed.data.limit));
    },

    async markSeen(req, res) {
      const now = new Date();
      await service.markAllSeen(req.user.id, now);
      return res.json({ lastSeenAt: now });
    },
  };
}

module.exports = createAlertsController;
