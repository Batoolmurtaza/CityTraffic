const express = require('express');
const createAlertsController = require('../controllers/alertsController');

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createAlertsRouter(db, AlertSubscription) {
  const router = express.Router();
  const controller = createAlertsController(db, AlertSubscription);
  router.get('/subscriptions', asyncHandler(controller.list));
  router.post('/subscriptions', asyncHandler(controller.create));
  router.patch('/subscriptions/:id', asyncHandler(controller.update));
  router.delete('/subscriptions/:id', asyncHandler(controller.remove));
  router.get('/notifications', asyncHandler(controller.notifications));
  router.post('/seen', asyncHandler(controller.markSeen));
  return router;
}

module.exports = createAlertsRouter;
