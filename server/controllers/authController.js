const { z } = require('zod');
const authService = require('../services/authService');

const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(200),
});
const phoneSchema = z.string().trim().optional().transform((value, context) => {
  if (!value) return undefined;
  if (!/^(?:03\d{9}|\+923\d{9})$/.test(value)) {
    context.addIssue({ code: 'custom', message: 'Enter a Pakistani phone number' });
    return z.NEVER;
  }
  return value.startsWith('+92') ? `0${value.slice(3)}` : value;
});
const registrationSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name must be at most 60 characters'),
  email: z.string().trim().email('Enter a valid email address').max(120, 'Email must be at most 120 characters').transform((value) => value.toLowerCase()),
  phone: phoneSchema,
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[A-Za-z]/, 'Password must contain a letter')
    .regex(/\d/, 'Password must contain a number'),
});

function registrationValidationError(res, error) {
  const fields = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !fields[field]) fields[field] = issue.message;
  }
  return res.status(400).json({
    error: 'Validation error',
    message: 'Please correct the highlighted fields.',
    fields,
  });
}

function createAuthController(User, AuditLog, sessionAuth) {
  return {
    async login(req, res) {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Validation error',
          message: parsed.error.issues.map((issue) => issue.message).join('; '),
        });
      }
      const result = await authService.login(User, parsed.data.email, parsed.data.password);
      if (!result.user) {
        return res.status(result.status).json({ error: result.status === 403 ? 'Forbidden' : 'Unauthorized', message: result.message });
      }
      await sessionAuth.issueSession(result.user.id, res);
      return res.json({ user: result.user });
    },

    async register(req, res) {
      const parsed = registrationSchema.safeParse(req.body);
      if (!parsed.success) return registrationValidationError(res, parsed.error);
      const user = await authService.createUser(User, AuditLog, parsed.data);
      await sessionAuth.issueSession(user.id, res);
      return res.status(201).json({ user });
    },

    me(req, res) {
      return res.json({ user: req.user || null });
    },

    async logout(req, res) {
      await sessionAuth.destroySession(req, res);
      return res.status(200).json({ loggedOut: true });
    },
  };
}

module.exports = createAuthController;
