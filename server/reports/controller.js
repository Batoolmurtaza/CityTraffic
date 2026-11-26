const { ObjectId } = require('mongodb');
const { REPORTS } = require('./registry');
const { historyQuerySchema, reportRequestSchema } = require('./validation');
const reportService = require('./service');
const { streamReport } = require('./stream');

const previewCache = new Map();
const PREVIEW_TTL_MS = 60000;
const MAX_PREVIEW_CACHE = 50;
const REPORT_HISTORY_FILTER = { $or: [{ kind: 'report' }, { kind: { $exists: false } }] };

function getHistoryFilter(req) {
  return { ...REPORT_HISTORY_FILTER, createdBy: req.user.id };
}

function validationResponse(res, error) {
  const message = error.issues.map((issue) => issue.message).join('; ');
  return res.status(400).json({ error: 'Validation error', message });
}

function serializeParams(params) {
  return {
    ...params,
    from: params.from.toISOString().slice(0, 10),
    to: params.to.toISOString().slice(0, 10),
  };
}

function createReportsController(db, ReportExport) {
  async function parseRequest(req, res) {
    const result = reportRequestSchema.safeParse(req.body);
    if (!result.success) {
      validationResponse(res, result.error);
      return null;
    }
    return result.data;
  }

  async function createDownload(req, res, next, params, saveHistory) {
    try {
      const data = await reportService.getReportData(db, params);
      const result = await streamReport(db, params, data, res);
      if (saveHistory) {
        await ReportExport.create({
          type: params.type,
          format: params.format,
          params: serializeParams(params),
          title: data.title,
          createdBy: req.user.id,
          rowCount: result.rowCount,
          sizeBytes: result.sizeBytes,
        });
      }
    } catch (error) {
      return next(error);
    }
  }

  return {
    getTypes(req, res) {
      return res.json(REPORTS);
    },

    async preview(req, res, next) {
      const params = await parseRequest(req, res);
      if (!params) return undefined;
      const key = JSON.stringify(serializeParams(params));
      const cached = previewCache.get(key);
      if (cached && Date.now() - cached.createdAt < PREVIEW_TTL_MS) {
        return res.json(cached.data);
      }
      if (cached) previewCache.delete(key);
      try {
        const data = await reportService.getReportData(db, params);
        previewCache.set(key, { data, createdAt: Date.now() });
        if (previewCache.size > MAX_PREVIEW_CACHE) {
          const oldest = previewCache.keys().next().value;
          if (oldest) previewCache.delete(oldest);
        }
        return res.json(data);
      } catch (error) {
        return next(error);
      }
    },

    async generate(req, res, next) {
      const params = await parseRequest(req, res);
      if (!params) return undefined;
      return createDownload(req, res, next, params, true);
    },

    async history(req, res, next) {
      const parsed = historyQuerySchema.safeParse(req.query);
      if (!parsed.success) return validationResponse(res, parsed.error);
      try {
        const { page, pageSize } = parsed.data;
        const [items, total] = await Promise.all([
          ReportExport.find(getHistoryFilter(req), { _id: 1, type: 1, format: 1, params: 1, title: 1, createdAt: 1, rowCount: 1, sizeBytes: 1 })
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .lean(),
          ReportExport.countDocuments(getHistoryFilter(req)),
        ]);
        return res.json({
          items: items.map((item) => ({
            ...item,
            params: {
              ...item.params,
              from: item.params.from instanceof Date
                ? item.params.from.toISOString().slice(0, 10)
                : item.params.from,
              to: item.params.to instanceof Date
                ? item.params.to.toISOString().slice(0, 10)
                : item.params.to,
            },
          })),
          total,
          page,
          pageSize,
        });
      } catch (error) {
        return next(error);
      }
    },

    async downloadHistory(req, res, next) {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      try {
        const item = await ReportExport.findOne({ _id: req.params.id, ...getHistoryFilter(req) }).lean();
        if (!item) return res.status(404).json({ error: 'Not Found', message: 'Report export was not found' });
        const parsed = reportRequestSchema.safeParse(item.params);
        if (!parsed.success) {
          return res.status(500).json({ error: 'Invalid saved report', message: parsed.error.issues.map((issue) => issue.message).join('; ') });
        }
        return createDownload(req, res, next, parsed.data, false);
      } catch (error) {
        return next(error);
      }
    },

    async deleteHistory(req, res, next) {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({ error: 'Validation error', message: 'id must be a valid ObjectId' });
      }
      try {
        const result = await ReportExport.deleteOne({
          _id: new ObjectId(req.params.id),
          ...getHistoryFilter(req),
        });
        if (!result.deletedCount) {
          return res.status(404).json({ error: 'Not Found', message: 'Report export was not found' });
        }
        return res.status(204).end();
      } catch (error) {
        return next(error);
      }
    },
  };
}

module.exports = createReportsController;
