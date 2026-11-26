const { z } = require('zod');
const TRANSITIONS = require('./transitions');

const STATUSES = ['pending', 'approved', 'rejected', 'dispatched', 'resolved'];
const SEVERITIES = ['fatal', 'injury', 'property'];
const TRANSITION_TARGETS = Object.values(TRANSITIONS).flatMap((options) => Object.keys(options));
const targetRules = Object.entries(TRANSITIONS).flatMap(([from, options]) => (
  Object.entries(options).map(([to, rule]) => ({ from, to, ...rule }))
));

const queueQuerySchema = z.object({
  status: z.enum(STATUSES).default('pending'),
  severity: z.string()
    .optional()
    .transform((value) => value ? value.split(',').map((item) => item.trim()).filter(Boolean) : [])
    .pipe(z.array(z.enum(SEVERITIES))),
  areaId: z.string().regex(/^[a-f\d]{24}$/i, 'areaId must be a valid ObjectId').optional(),
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(15),
  sort: z.enum(['occurredAt', 'severity']).default('occurredAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

const transitionBodySchema = z.object({
  to: z.enum(TRANSITION_TARGETS),
  dept: z.enum(['police', 'rescue', 'fire']).optional(),
  note: z.string().trim().max(200).optional(),
  durationMin: z.coerce.number().int().min(0).optional(),
}).superRefine((value, context) => {
  const rule = targetRules.find((candidate) => candidate.to === value.to);
  if (!rule) {
    context.addIssue({ code: 'custom', path: ['to'], message: 'This status transition is not allowed' });
    return;
  }
  if (rule.requiresNote && !value.note) {
    context.addIssue({ code: 'custom', path: ['note'], message: 'A rejection reason is required' });
  }
  if (rule.requiresDept && !value.dept) {
    context.addIssue({ code: 'custom', path: ['dept'], message: 'Choose a department before dispatching' });
  }
  if (!rule.requiresDept && value.dept !== undefined) {
    context.addIssue({ code: 'custom', path: ['dept'], message: 'A department is only valid when dispatching' });
  }
  if (!rule.allowsDuration && value.durationMin !== undefined) {
    context.addIssue({ code: 'custom', path: ['durationMin'], message: 'Duration is only valid when resolving' });
  }
});

module.exports = { queueQuerySchema, transitionBodySchema };
