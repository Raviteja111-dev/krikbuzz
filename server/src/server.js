import http from 'node:http';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { attachWebSocketServer } from './websocket/index.js';
import { createLogger } from './utils/logger.js';

async function main() {
  let config;
  try {
    config = getConfig();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const logger = createLogger({ level: process.env.LOG_LEVEL || 'info' });
  const app = createApp({ config, logger });
  const server = http.createServer(app);
  const ws = attachWebSocketServer(server, { logger });

  server.on('error', (error) => {
    logger.error('HTTP server error', { error });
    process.exit(1);
  });

  server.listen(config.PORT, () => {
    logger.info('Krikbuzz Live server listening', {
      port: config.PORT,
      nodeEnv: config.NODE_ENV,
    });
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });

    const forceTimer = setTimeout(() => {
      logger.warn('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await ws.close();
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
        const connectionTimer = setTimeout(() => server.closeAllConnections?.(), 5000);
        connectionTimer.unref?.();
      });
      process.exit(0);
    } catch (error) {
      logger.error('Shutdown error', { error });
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
