const { z } = require('zod');
const { ObjectId } = require('mongodb');
const dashboardService = require('../services/dashboardService');

const dateOnly = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use an ISO date in YYYY-MM-DD format')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Date must be a valid calendar date');

const dashboardQuery = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  severity: z.string().optional().transform((value) => value ? value.split(',') : [])
    .pipe(z.array(z.enum(['fatal', 'injury', 'property']))),
  type: z.enum(['crash', 'breakdown', 'closure', 'waterlogging', 'stray_animal']).optional(),
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  weather: z.enum(['clear', 'haze', 'rain', 'fog']).optional(),
  vehicle: z.enum(['motorcycle', 'rickshaw', 'car', 'bus', 'truck', 'donkey_cart']).optional(),
}).refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: '"from" must be on or before "to"',
  path: ['from'],
});

const areaQuery = z.object({
  level: z.enum(['taluka', 'locality', 'zone']).optional(),
  withGeometry: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
});

const roadQuery = z.object({
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
});

function createDashboardController(db) {
  return {
    async getDashboard(req, res, next) {
      const parsed = dashboardQuery.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((issue) => issue.message).join('; '),
        });
      }

      try {
        return res.json(await dashboardService.getDashboard(db, parsed.data));
      } catch (error) {
        return next(error);
      }
    },

    async getAreas(req, res, next) {
      const parsed = areaQuery.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((issue) => issue.message).join('; '),
        });
      }

      try {
        return res.json(await dashboardService.getAreas(
          db,
          parsed.data.level || 'taluka',
          parsed.data.withGeometry || false,
        ));
      } catch (error) {
        return next(error);
      }
    },

    async getDateRange(req, res, next) {
      try {
        return res.json(await dashboardService.getDateRange(db));
      } catch (error) {
        return next(error);
      }
    },

    async getRoads(req, res, next) {
      const parsed = roadQuery.safeParse(req.query);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues.map((issue) => issue.message).join('; '),
        });
      }

      try {
        return res.json(await dashboardService.getRoads(
          db,
          parsed.data.areaId ? new ObjectId(parsed.data.areaId) : undefined,
        ));
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = createDashboardController;
