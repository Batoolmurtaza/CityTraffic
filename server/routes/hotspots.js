const express = require('express');
const createHotspotsController = require('../controllers/hotspotsController');

function createHotspotsRouter(db) {
  const router = express.Router();
  const controller = createHotspotsController(db);
  router.get('/summary', controller.getSummary);
  router.get('/geo', controller.getGeo);
  router.get('/export.csv', controller.getCsv);
  router.get('/:level/:id/detail', controller.getDetail);
  router.get('/', controller.getList);
  return router;
}

module.exports = createHotspotsRouter;
