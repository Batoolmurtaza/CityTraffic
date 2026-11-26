const mongoose = require('mongoose');
const { REPORTS } = require('../reports/registry');

const exportDatasets = ['incidents', 'hotspots', 'hourly'];

const reportExportSchema = new mongoose.Schema({
  kind: { type: String, enum: ['report', 'data_export'], default: 'report' },
  type: { type: String, enum: [...REPORTS.map((report) => report.key), ...exportDatasets], required: true },
  format: { type: String, enum: ['pdf', 'csv', 'json'], required: true },
  params: { type: mongoose.Schema.Types.Mixed, required: true },
  title: { type: String, required: true, maxlength: 120 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  createdAt: { type: Date, required: true, default: Date.now },
  rowCount: { type: Number, required: true, min: 0 },
  sizeBytes: { type: Number, required: true, min: 0 },
}, {
  collection: 'reportExports',
  versionKey: false,
});

reportExportSchema.index({ createdAt: -1 });

function getReportExportModel(connection) {
  return connection.models.ReportExport
    || connection.model('ReportExport', reportExportSchema, 'reportExports');
}

module.exports = getReportExportModel;
