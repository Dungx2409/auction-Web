const config = require('./config');
const app = require('./app');
const db = require('./db/knex');
const { startAuctionScheduler, stopAuctionScheduler } = require('./services/auctionScheduler');

const server = app.listen(config.port, () => {
  console.log(
    `[server] Auction Web REST API listening on http://localhost:${config.port} (env=${config.env})`
  );
  if (config.scheduler.enabled) {
    startAuctionScheduler();
  }
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[server] Received ${signal}. Shutting down gracefully...`);

  try {
    stopAuctionScheduler();
  } catch (err) {
    console.error('[server] Error stopping auction scheduler:', err.message);
  }

  server.close(async (closeErr) => {
    if (closeErr) {
      console.error('[server] Error closing HTTP server:', closeErr.message);
    }
    try {
      await db.destroy();
    } catch (dbErr) {
      console.error('[server] Error closing database pool:', dbErr.message);
    }
    process.exit(closeErr ? 1 : 0);
  });

  // Force exit if shutdown hangs beyond 10s
  setTimeout(() => {
    console.error('[server] Forced shutdown after timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
