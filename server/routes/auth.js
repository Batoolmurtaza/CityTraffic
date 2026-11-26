const express = require('express');
const createAuthController = require('../controllers/authController');
const createRegistrationRateLimit = require('../middleware/registrationRateLimit');

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createAuthRouter(User, AuditLog, sessionAuth) {
  const router = express.Router();
  const controller = createAuthController(User, AuditLog, sessionAuth);
  const registrationRateLimit = createRegistrationRateLimit();
  router.post('/login', asyncHandler(controller.login));
  router.post('/register', registrationRateLimit, asyncHandler(controller.register));
  router.get('/me', sessionAuth.optional, controller.me);
  router.post('/logout', asyncHandler(controller.logout));
  return router;
}

module.exports = createAuthRouter;
