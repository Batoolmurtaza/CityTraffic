// Vercel serverless entry: every /api/* request is rewritten here (see vercel.json)
// and handed to the Express app. The MongoDB connection is reused while the
// function instance stays warm.
const { app, ready } = require('../server/app');

module.exports = async (req, res) => {
  try {
    await ready();
  } catch (err) {
    console.error('Could not connect to MongoDB:', err.stack || err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Service Unavailable', message: 'Database connection failed' }));
    return;
  }
  return app(req, res);
};
