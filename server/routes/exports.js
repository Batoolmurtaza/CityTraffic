const express = require('express');
const createExportsController = require('../exports/controller');
const exportDownloadRateLimit = require('../middleware/exportDownloadRateLimit');

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createExportsRouter(Incident, ReportExport, sessionAuth) {
  const router = express.Router();
  const controller = createExportsController(Incident, ReportExport);
  router.use(sessionAuth.requireAuth);
  router.get('/datasets', asyncHandler(controller.getDatasets));
  router.get('/count', asyncHandler(controller.count));
  router.get('/download', exportDownloadRateLimit, asyncHandler(controller.download));
  router.get('/history', asyncHandler(controller.history));
  router.delete('/history/:id', asyncHandler(controller.removeHistory));
  return router;
}

module.exports = createExportsRouter;
