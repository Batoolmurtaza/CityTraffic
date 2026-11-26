const mongoose = require('mongoose');

const exportIncidentSchema = new mongoose.Schema({}, {
  collection: 'incidents',
  strict: false,
  versionKey: false,
});

function getExportIncidentModel(connection) {
  return connection.models.ExportIncident
    || connection.model('ExportIncident', exportIncidentSchema, 'incidents');
}

module.exports = getExportIncidentModel;
