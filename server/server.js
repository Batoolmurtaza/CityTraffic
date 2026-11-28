const { app, ready } = require('./app');

const PORT = Number(process.env.PORT) || 5000;

process.on('unhandledRejection', (error) => {
  console.error('Unhandled promise rejection:', error);
});
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error.stack || error);
  process.exit(1);
});

// Connect to MongoDB first, then start the server
ready()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`App listening on 0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  });
