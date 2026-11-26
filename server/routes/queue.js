const express = require('express');
const createQueueController = require('../controllers/queueController');

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createQueueRouter(db, AuditLog, sessionAuth) {
  const router = express.Router();
  const controller = createQueueController(db, AuditLog);
  router.use(sessionAuth.requireAuth);
  router.get('/', asyncHandler(controller.list));
  router.get('/:id', asyncHandler(controller.detail));
  router.post('/:id/transition', asyncHandler(controller.transition));
  return router;
}

module.exports = createQueueRouter;
