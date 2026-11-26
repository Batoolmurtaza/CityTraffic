const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const express = require('express');
const { MongoClient } = require('mongodb');
const mongoose = require('mongoose');
const cors = require('cors');
const createDashboardRouter = require('./routes/dashboard');
const createMapRouter = require('./routes/map');
const createHotspotsRouter = require('./routes/hotspots');
const createReportsRouter = require('./routes/reports');
const getReportExportModel = require('./models/ReportExport');
const createAlertsRouter = require('./routes/alerts');
const getAlertSubscriptionModel = require('./models/AlertSubscription');
const createExportsRouter = require('./routes/exports');
const getExportIncidentModel = require('./models/ExportIncident');
const createQueueRouter = require('./routes/queue');
const getAuditLogModel = require('./models/AuditLog');
const getUserModel = require('./models/User');
const { createSessionAuth } = require('./middleware/sessionAuth');
const createAuthRouter = require('./routes/auth');
const createAdminRouter = require('./routes/admin');

const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) {
  const missingVariables = ['MONGODB_URI', 'SESSION_SECRET', 'CLIENT_URL']
    .filter((name) => !process.env[name]);
  if (missingVariables.length) {
    throw new Error(`Missing required production environment variables: ${missingVariables.join(', ')}`);
  }
}

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 5000;
const client = new MongoClient(process.env.MONGODB_URI);
let db;
let dashboardRouter;
let mapRouter;
let hotspotsRouter;
let reportsRouter;
let alertsRouter;
let exportsRouter;
let queueRouter;
let authRouter;
let adminRouter;
let apiAuthMiddleware = (req, res, next) => next();
const allowedOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (!isProduction && !allowedOrigins.includes('http://localhost:5173')) {
  allowedOrigins.push('http://localhost:5173');
}

process.on('unhandledRejection', (error) => {
  console.error('Unhandled promise rejection:', error);
});
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error.stack || error);
  process.exit(1);
});

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
  credentials: true,
}));
app.use(express.json());
app.use(express.static('public'));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', (req, res, next) => {
  if (!db || !authRouter) return next(new Error('Database connection is not ready'));
  return authRouter(req, res, next);
});
app.use('/api', (req, res, next) => apiAuthMiddleware(req, res, next));
app.use('/api/admin', (req, res, next) => {
  if (!db || !adminRouter) return next(new Error('Database connection is not ready'));
  return adminRouter(req, res, next);
});
app.use('/api/reports', (req, res, next) => {
  if (!db || !reportsRouter) {
    return next(new Error('Database connection is not ready'));
  }
  return reportsRouter(req, res, next);
});
app.use('/api/hotspots', (req, res, next) => {
  if (!db) return next(new Error('Database connection is not ready'));
  if (!hotspotsRouter) hotspotsRouter = createHotspotsRouter(db);
  return hotspotsRouter(req, res, next);
});
app.use('/api/alerts', (req, res, next) => {
  if (!db || !alertsRouter) {
    return next(new Error('Database connection is not ready'));
  }
  return alertsRouter(req, res, next);
});
app.use('/api/exports', (req, res, next) => {
  if (!db || !exportsRouter) {
    return next(new Error('Database connection is not ready'));
  }
  return exportsRouter(req, res, next);
});
app.use('/api/queue', (req, res, next) => {
  if (!db || !queueRouter) {
    return next(new Error('Database connection is not ready'));
  }
  return queueRouter(req, res, next);
});

app.get('/api/segments', asyncHandler(async (req, res) => {
  const segments = await db.collection('road_segments').find().toArray();
  return res.json(segments);
}));

app.get('/api/summary', asyncHandler(async (req, res) => {
  const summary = await db
    .collection('road_segments')
    .find({}, { projection: { name: 1, trafficLevel: 1, currentSpeedKmh: 1 } })
    .sort({ currentSpeedKmh: 1 })
    .limit(5)
    .toArray();
  return res.json(summary);
}));

app.use('/api', (req, res, next) => {
  if (!db) {
    return next(new Error('Database connection is not ready'));
  }
  if (!dashboardRouter) dashboardRouter = createDashboardRouter(db);
  if (!mapRouter) mapRouter = createMapRouter(db);
  if (!hotspotsRouter) hotspotsRouter = createHotspotsRouter(db);
  if (req.originalUrl.startsWith('/api/hotspots')) {
    return hotspotsRouter(req, res, next);
  }
  return mapRouter(req, res, (mapError) => {
    if (mapError) return next(mapError);
    return dashboardRouter(req, res, (dashboardError) => {
      if (dashboardError) return next(dashboardError);
      return hotspotsRouter(req, res, next);
    });
  });
});

app.use((err, req, res, next) => {
  console.error(`Unhandled API error for ${req.method} ${req.originalUrl}:`, err.stack || err);
  if (err.code || err.errInfo) {
    console.error('Error metadata:', JSON.stringify({
      code: err.code,
      codeName: err.codeName,
      errInfo: err.errInfo,
    }, null, 2));
  }
  if (err.cause) {
    console.error('Underlying error:', err.cause.stack || err.cause);
  }
  if (res.headersSent) {
    return next(err);
  }
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status <= 599
    ? err.status
    : 500;
  return res.status(status).json({
    error: err.name || 'Internal Server Error',
    message: err.message || 'Internal server error',
  });
});

// Connect to MongoDB first, then start the server
async function start() {
  try {
    await client.connect();
    db = client.db('traffic');
    const reportConnection = mongoose.createConnection();
    reportConnection.setClient(client);
    const trafficConnection = reportConnection.useDb('traffic');
    const reportExportModel = getReportExportModel(trafficConnection);
    const alertSubscriptionModel = getAlertSubscriptionModel(trafficConnection);
    const exportIncidentModel = getExportIncidentModel(trafficConnection);
    const auditLogModel = getAuditLogModel(trafficConnection);
    const userModel = getUserModel(trafficConnection);
    const sessionAuth = createSessionAuth(userModel);
    await alertSubscriptionModel.createIndexes();
    await auditLogModel.createIndexes();
    await userModel.createIndexes();
    reportsRouter = createReportsRouter(db, reportExportModel, sessionAuth);
    alertsRouter = createAlertsRouter(db, alertSubscriptionModel);
    exportsRouter = createExportsRouter(exportIncidentModel, reportExportModel, sessionAuth);
    queueRouter = createQueueRouter(db, auditLogModel, sessionAuth);
    authRouter = createAuthRouter(userModel, auditLogModel, sessionAuth);
    adminRouter = createAdminRouter(db, auditLogModel, sessionAuth);
    apiAuthMiddleware = (req, res, next) => (
      sessionAuth.optional(req, res, () => sessionAuth.requireAuth(req, res, next))
    );
    await db.collection('incidents').createIndex({ updatedAt: -1 });
    console.log('MongoDB connected');
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`App listening on 0.0.0.0:${PORT}`);
    });
  } catch (err) {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  }
}

start();