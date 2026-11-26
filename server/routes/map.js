const express = require('express');
const createMapController = require('../controllers/mapController');

function createMapRouter(db) {
  const router = express.Router();
  const controller = createMapController(db);

  router.get('/map/incidents', controller.getIncidents);
  router.get('/map/heatmap', controller.getHeatmap);
  router.get('/map/live', controller.getLive);
  router.get('/map/hotspots', controller.getHotspots);
  router.get('/map/summary', controller.getSummary);
  router.get('/map/nearby', controller.getNearby);
  router.get('/incidents/:code', controller.getIncident);

  return router;
}

module.exports = createMapRouter;
