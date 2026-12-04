// Entry point: loads config, connects to MongoDB, starts the HTTP server,
// and handles shutdown.
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { assertJwtConfig } from './config/jwt.js';
import app from './app.js';

async function start() {
  // Refuse to start with missing/weak auth settings rather than failing at the first login.
  try {
    assertJwtConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  // Connect to the database FIRST: there is no point accepting requests
  // that would fail because the database is unavailable.
  try {
    await connectDB();
  } catch (err) {
    console.error(err.message);
    console.error('Check MONGODB_URI in server/.env and your Atlas Network Access list.');
    process.exit(1);
  }

  const server = app.listen(env.port, () => {
    console.log(`API running on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  server.on('error', (err) => {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  });

  // Graceful shutdown: finish in-flight requests, close the DB, then exit (Ctrl+C / host stop).
  function shutdown(signal) {
    console.log(`${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB().catch(() => {});
      process.exit(0);
    });
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
