const { ObjectId } = require('mongodb');
const { DATASETS } = require('./datasets');
const { exportQuerySchema, historyQuerySchema } = require('./validation');
const { countRows, getDatasetList } = require('./service');
const { streamExport } = require('./stream');

const MAX_EXPORT_ROWS = 50000;

function validationResponse(res, error) {
  return res.status(400).json({
    error: 'Validation error',
    message: error.issues.map((issue) => issue.message).join('; '),
  });
}

function getOwnerFilter(req) {
  return { createdBy: req.user.id };
}

function serializeParams(params) {
  return {
    dataset: params.dataset,
    format: params.format,
    from: params.from.toISOString().slice(0, 10),
    to: params.to.toISOString().slice(0, 10),
    areaId: params.areaId,
    severity: params.severity,
    type: params.type,
  };
}

function createExportsController(Incident, ReportExport) {
  function parseQuery(req, res) {
    const parsed = exportQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      validationResponse(res, parsed.error);
      return null;
    }
    return parsed.data;
  }

  return {
    getDatasets(req, res) {
      return res.json(getDatasetList());
    },

    async count(req, res) {
      const params = parseQuery(req, res);
      if (!params) return undefined;
      return res.json({ rowCount: await countRows(Incident, params) });
    },

    async download(req, res, next) {
      const params = parseQuery(req, res);
      if (!params) return undefined;
      const rowCount = await countRows(Incident, params);
      if (rowCount > MAX_EXPORT_ROWS) {
        return res.status(400).json({
          error: 'Export too large',
          message: 'This export exceeds 50,000 rows. Narrow the date range or filters and try again.',
        });
      }

      try {
        const result = await streamExport(Incident, params, res);
        await ReportExport.create({
          kind: 'data_export',
          type: params.dataset,
          format: params.format,
          params: serializeParams(params),
          title: DATASETS[params.dataset].label,
          createdBy: req.user.id,
          rowCount: result.rowCount,
          sizeBytes: result.sizeBytes,
        });
      } catch (error) {
        return next(error);
      }
    },

    async history(req, res) {
      const parsed = historyQuerySchema.safeParse(req.query);
      if (!parsed.success) return validationResponse(res, parsed.error);
      const { page, pageSize } = parsed.data;
      const filter = { kind: 'data_export', ...getOwnerFilter(req) };
      const [items, total] = await Promise.all([
        ReportExport.find(filter, {
          _id: 1,
          type: 1,
          format: 1,
          params: 1,
          createdAt: 1,
          rowCount: 1,
          sizeBytes: 1,
        })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        ReportExport.countDocuments(filter),
      ]);
      return res.json({
        items: items.map((item) => ({
          _id: item._id,
          dataset: item.type,
          format: item.format,
          params: item.params,
          createdAt: item.createdAt,
          rowCount: item.rowCount,
          sizeBytes: item.sizeBytes,
        })),
        total,
        page,
        pageSize,
      });
    },

    async removeHistory(req, res) {
      if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      const result = await ReportExport.deleteOne({
        _id: new ObjectId(req.params.id),
        kind: 'data_export',
        ...getOwnerFilter(req),
      });
      if (!result.deletedCount) {
        return res.status(404).json({ error: 'Not Found', message: 'Export history item was not found' });
      }
      return res.status(204).end();
    },
  };
}

module.exports = createExportsController;
