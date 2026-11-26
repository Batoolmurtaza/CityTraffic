const express = require('express');
const createDashboardController = require('../controllers/dashboardController');

function createDashboardRouter(db) {
  const router = express.Router();
  const controller = createDashboardController(db);

  router.get('/dashboard', controller.getDashboard);
  router.get('/areas', controller.getAreas);
  router.get('/roads', controller.getRoads);
  router.get('/meta/date-range', controller.getDateRange);

  return router;
}

module.exports = createDashboardRouter;
