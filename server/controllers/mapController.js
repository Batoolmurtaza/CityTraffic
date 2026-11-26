const { z } = require('zod');
const mapService = require('../services/mapService');

const date = z.union([
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'Use a valid ISO date'),
  z.string().datetime({ offset: true }),
]);

const filters = {
  from: date.optional(),
  to: date.optional(),
  severity: z.string().optional().transform((value) => value ? value.split(',') : [])
    .pipe(z.array(z.enum(['fatal', 'injury', 'property']))),
  type: z.enum(['crash', 'breakdown', 'closure', 'waterlogging', 'stray_animal']).optional(),
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  weather: z.enum(['clear', 'haze', 'rain', 'fog']).optional(),
  vehicle: z.enum(['motorcycle', 'rickshaw', 'car', 'bus', 'truck', 'donkey_cart']).optional(),
};

const filterSchema = z.object(filters);
const validateDateOrder = (schema) => schema.refine(
  (value) => !value.from || !value.to || Date.parse(value.from) <= Date.parse(value.to),
  { message: '"from" must be on or before "to"', path: ['from'] },
);
const filteredQuery = validateDateOrder(filterSchema);
const bboxQuery = validateDateOrder(filterSchema.extend({
  bbox: z.string().refine((value) => {
    const values = value.split(',').map(Number);
    return values.length === 4 && values.every(Number.isFinite)
      && values[0] >= -180 && values[0] <= 180
      && values[2] >= -180 && values[2] <= 180
      && values[1] >= -90 && values[1] <= 90
      && values[3] >= -90 && values[3] <= 90
      && values[0] < values[2] && values[1] < values[3];
  }, 'bbox must be west,south,east,north with valid increasing coordinates'),
  limit: z.coerce.number().int().min(1).max(2000).default(2000),
}));
const liveQuery = validateDateOrder(filterSchema.extend({ since: date }));
const hotspotQuery = validateDateOrder(filterSchema.extend({
  limit: z.coerce.number().int().min(1).max(20).default(5),
}));
const nearbyQuery = validateDateOrder(filterSchema.extend({
  lng: z.coerce.number().min(-180).max(180),
  lat: z.coerce.number().min(-90).max(90),
  radius: z.coerce.number().int().min(1).max(20000).default(1000),
}));

function sendValidationError(res, error) {
  return res.status(400).json({
    error: error.issues.map((issue) => issue.message).join('; '),
  });
}

function withParsedQuery(schema, action) {
  return async (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) return sendValidationError(res, parsed.error);
    try {
      return res.json(await action(parsed.data, req));
    } catch (error) {
      return next(error);
    }
  };
}

function createMapController(db) {
  return {
    getIncidents: withParsedQuery(bboxQuery, (query) => mapService.getIncidents(db, query)),
    getHeatmap: withParsedQuery(filteredQuery, (query) => mapService.getHeatmap(db, query)),
    getLive: withParsedQuery(liveQuery, (query) => mapService.getLive(db, query)),
    getHotspots: withParsedQuery(hotspotQuery, (query) => mapService.getHotspots(db, query)),
    getSummary: withParsedQuery(filteredQuery, (query) => mapService.getSummary(db, query)),
    getNearby: withParsedQuery(nearbyQuery, (query) => mapService.getNearby(db, query)),
    getIncident: async (req, res, next) => {
      if (!/^[\w-]{1,64}$/.test(req.params.code)) {
        return res.status(400).json({ error: 'code must be a valid incident code' });
      }
      try {
        const incident = await mapService.getIncident(db, req.params.code);
        if (!incident) return res.status(404).json({ error: 'Incident not found' });
        return res.json(incident);
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = createMapController;
