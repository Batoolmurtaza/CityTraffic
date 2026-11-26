const { z } = require('zod');
const { DATASETS, SEVERITIES, INCIDENT_TYPES } = require('./datasets');

const dateSchema = z.coerce.date();

const severitySchema = z.string()
  .optional()
  .transform((value) => value ? value.split(',').map((item) => item.trim()).filter(Boolean) : [])
  .pipe(z.array(z.enum(SEVERITIES)));

const exportQuerySchema = z.object({
  dataset: z.enum(Object.keys(DATASETS)),
  format: z.enum(['csv', 'json']),
  from: dateSchema,
  to: dateSchema,
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  severity: severitySchema,
  type: z.enum(INCIDENT_TYPES).optional(),
}).superRefine((value, context) => {
  const from = value.from.toISOString().slice(0, 10);
  const to = value.to.toISOString().slice(0, 10);
  if (from > to) {
    context.addIssue({ code: 'custom', path: ['from'], message: '"from" must be on or before "to"' });
    return;
  }
  const days = (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86400000 + 1;
  if (days > 366) {
    context.addIssue({ code: 'custom', path: ['to'], message: 'Date range cannot exceed 366 days' });
  }
});

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

module.exports = { exportQuerySchema, historyQuerySchema };
