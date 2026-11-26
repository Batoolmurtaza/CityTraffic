const express = require('express');
const createAdminController = require('../controllers/adminController');

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createAdminRouter(db, AuditLog, sessionAuth) {
  const router = express.Router();
  const controller = createAdminController(db, AuditLog);

  router.use(sessionAuth.requireAuth);
  router.get('/areas', asyncHandler(controller.listAreas));
  router.post('/areas/:id/osm-import', asyncHandler(controller.importArea));
  router.get('/audit', asyncHandler(controller.listAudit));
  return router;
}

module.exports = createAdminRouter;
