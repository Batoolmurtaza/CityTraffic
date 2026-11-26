const express = require('express');
const createReportsController = require('../reports/controller');

function createReportsRouter(db, ReportExport, sessionAuth) {
  const router = express.Router();
  const controller = createReportsController(db, ReportExport);
  router.use(sessionAuth.requireAuth);
  router.get('/types', controller.getTypes);
  router.post('/preview', controller.preview);
  router.post('/generate', controller.generate);
  router.get('/history', controller.history);
  router.get('/history/:id/download', controller.downloadHistory);
  router.delete('/history/:id', controller.deleteHistory);
  return router;
}

module.exports = createReportsRouter;
