const { z } = require('zod');
const hotspotsService = require('../services/hotspotsService');

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Date must be a valid YYYY-MM-DD calendar date');

const commaEnum = (values) => z.string().optional().transform((value) => value ? value.split(',') : [])
  .pipe(z.array(z.enum(values)));

const commonQuery = {
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  severity: commaEnum(['fatal', 'injury', 'property']),
  type: z.enum(['crash', 'breakdown', 'closure', 'waterlogging', 'stray_animal']).optional(),
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  weather: z.enum(['clear', 'haze', 'rain', 'fog']).optional(),
  vehicle: z.enum(['motorcycle', 'rickshaw', 'car', 'bus', 'truck', 'donkey_cart']).optional(),
  hourFrom: z.coerce.number().int().min(0).max(23).optional(),
  hourTo: z.coerce.number().int().min(0).max(23).optional(),
  wF: z.coerce.number().min(0).max(20).optional(),
  wI: z.coerce.number().min(0).max(20).optional(),
  wP: z.coerce.number().min(0).max(20).optional(),
  minIncidents: z.coerce.number().int().min(1).optional(),
};

const listQueryBase = z.object({
  ...commonQuery,
  level: z.enum(['segment', 'corridor', 'junction', 'locality', 'zone']).optional().default('segment'),
  q: z.string().max(200).optional(),
  sort: z.enum(['score', 'incidents', 'fatal', 'trend']).optional().default('score'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
});

function withValidDateRange(schema) {
  return schema.refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: '"from" must be on or before "to"',
    path: ['from'],
  });
}

const listQuery = withValidDateRange(listQueryBase);
const summaryQuery = withValidDateRange(listQueryBase.omit({
  page: true,
  pageSize: true,
  q: true,
  sort: true,
  order: true,
}));
const geoQuery = withValidDateRange(
  listQueryBase.pick({ level: true }).extend({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  }).and(z.object(commonQuery).partial()),
);
const csvQuery = withValidDateRange(listQueryBase.extend({
  page: z.undefined().optional(),
  pageSize: z.undefined().optional(),
  limit: z.undefined().optional(),
}));

function validate(schema, req, res) {
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((issue) => issue.message).join('; ') });
    return null;
  }
  return parsed.data;
}

function createHotspotsController(db) {
  return {
    async getList(req, res, next) {
      const query = validate(listQuery, req, res);
      if (!query) return undefined;
      try { return res.json(await hotspotsService.getList(db, query)); }
      catch (error) { return next(error); }
    },
    async getSummary(req, res, next) {
      const query = validate(summaryQuery, req, res);
      if (!query) return undefined;
      try { return res.json(await hotspotsService.getSummary(db, query)); }
      catch (error) { return next(error); }
    },
    async getGeo(req, res, next) {
      const query = validate(geoQuery, req, res);
      if (!query) return undefined;
      try { return res.json(await hotspotsService.getGeo(db, query)); }
      catch (error) { return next(error); }
    },
    async getDetail(req, res, next) {
      const levelSchema = z.enum(['segment', 'corridor', 'junction', 'locality', 'zone']);
      const level = levelSchema.safeParse(req.params.level);
      if (!level.success) return res.status(400).json({ error: 'level must be segment, corridor, junction, locality or zone' });
      if (['segment', 'junction', 'locality', 'zone'].includes(level.data)
        && !/^[a-f\d]{24}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'id must be a valid ObjectId for this level' });
      }
      const query = validate(z.object(commonQuery).partial(), req, res);
      if (!query) return undefined;
      try { return res.json(await hotspotsService.getDetail(db, level.data, req.params.id, query)); }
      catch (error) { return next(error); }
    },
    async getCsv(req, res, next) {
      const query = validate(csvQuery, req, res);
      if (!query) return undefined;
      try { await hotspotsService.streamCsv(db, query, res); }
      catch (error) { return next(error); }
    },
  };
}

module.exports = createHotspotsController;
