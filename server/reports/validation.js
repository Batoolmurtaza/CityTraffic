const { z } = require('zod');
const { REPORTS, getReport } = require('./registry');

const severityValues = ['fatal', 'injury', 'property'];
const reportKeys = REPORTS.map((report) => report.key);

const severitySchema = z.union([
  z.array(z.enum(severityValues)),
  z.string().transform((value) => value ? value.split(',').map((item) => item.trim()) : []),
]).pipe(z.array(z.enum(severityValues))).default([]);

const reportDate = z.preprocess(
  (value) => typeof value === 'string' || value instanceof Date ? value : undefined,
  z.coerce.date(),
);

const reportRequestSchema = z.object({
  type: z.enum(reportKeys),
  from: reportDate,
  to: reportDate,
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  severity: severitySchema,
  format: z.enum(['pdf', 'csv']),
  title: z.string().trim().max(120, 'title must be at most 120 characters').optional(),
  preparedFor: z.string().trim().max(120, 'preparedFor must be at most 120 characters').optional(),
  notes: z.string().trim().max(500, 'notes must be at most 500 characters').optional(),
  sections: z.array(z.string()).optional(),
  targetMinutes: z.coerce.number().int().min(1).max(120).optional(),
}).superRefine((value, context) => {
  const report = getReport(value.type);
  if (!report.formats.includes(value.format)) {
    context.addIssue({
      code: 'custom',
      path: ['format'],
      message: `Format "${value.format}" is not supported for ${value.type}`,
    });
  }

  const fromDay = value.from.toISOString().slice(0, 10);
  const toDay = value.to.toISOString().slice(0, 10);
  if (fromDay > toDay) {
    context.addIssue({ code: 'custom', path: ['from'], message: '"from" must be on or before "to"' });
  } else {
    const span = (Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86400000 + 1;
    if (span > 366) {
      context.addIssue({ code: 'custom', path: ['to'], message: 'Date range cannot exceed 366 days' });
    }
  }

  if (value.sections) {
    const allowed = new Set(report.sections.map((section) => section.key));
    const invalid = value.sections.find((section) => !allowed.has(section));
    if (invalid) {
      context.addIssue({ code: 'custom', path: ['sections'], message: `Unknown section "${invalid}" for ${value.type}` });
    }
  }

  if (value.targetMinutes !== undefined && value.type !== 'response_times') {
    context.addIssue({ code: 'custom', path: ['targetMinutes'], message: 'targetMinutes is only valid for response_times' });
  }
});

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

module.exports = { reportRequestSchema, historyQuerySchema };
