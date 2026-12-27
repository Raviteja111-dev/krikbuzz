import http from 'node:http';
import { createApp } from './app.js';
import { getConfig } from './config/env.js';
import { createRuntime } from './runtime.js';
import { attachWebSocketServer } from './websocket/index.js';
import { MatchHub } from './websocket/hub.js';
import { createLogger } from './utils/logger.js';

async function main() {
  let config;
  let logger;
  let runtime;
  const hub = new MatchHub();

  try {
    config = getConfig();
    logger = createLogger({ level: process.env.LOG_LEVEL || 'info' });
    runtime = createRuntime({ config, logger, hub });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  const app = createApp({
    config,
    logger,
    authService: runtime.authService,
    matchesService: runtime.matchesRepo,
    simulationService: runtime.simulationService,
    predictionService: runtime.predictionService,
    chatService: runtime.chatService,
    askService: runtime.askService,
    inningsSummaryService: runtime.inningsSummaryService,
    externalMatchesService: runtime.externalMatchesService,
    analyticsService: runtime.analyticsService,
    notificationsService: runtime.notificationsService,
    playersService: runtime.playersService,
    tournamentsService: runtime.tournamentsService,
    intelligenceService: runtime.intelligenceService,
    dbPool: runtime.pool,
  });
  const server = http.createServer(app);
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 60_000;
  const ws = attachWebSocketServer(server, {
    logger,
    hub,
    matchesRepository: runtime.matchesRepo,
    externalMatchesRepository: runtime.externalMatchesRepository,
    authService: runtime.authService,
  });

  if (runtime.redisBridge) {
    await runtime.startRealtime();
  }

  server.on('error', (error) => {
    logger.error('HTTP server error', { error });
    process.exit(1);
  });

  server.listen(config.PORT, '0.0.0.0', async () => {
    logger.info('Krikbuzz Live server listening', {
      port: config.PORT,
      nodeEnv: config.NODE_ENV,
    });
    try {
      await runtime.startSimulator();
    } catch (error) {
      logger.error('Simulator startup failed', { message: error?.message });
    }
    try {
      await runtime.startExternalSync();
    } catch (error) {
      logger.error('CricketData sync startup failed', { message: error?.message });
    }
  });

  let shuttingDown = false;
  const shutdown = async (signal, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });

    const forceTimer = setTimeout(() => {
      logger.warn('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await runtime.stopSimulator();
      await runtime.stopExternalSync();
      await ws.close();
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
        const connectionTimer = setTimeout(() => server.closeAllConnections?.(), 5000);
        connectionTimer.unref?.();
      });
      await runtime.close().catch((error) => {
        logger.warn('Database pool shutdown error', { error });
      });
      process.exit(exitCode);
    } catch (error) {
      logger.error('Shutdown error', { error });
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', {
      message: reason instanceof Error ? reason.message : String(reason),
    });
    void shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error });
    void shutdown('uncaughtException', 1);
  });
}

main().catch((error) => {
  console.error(error?.message || 'Fatal startup error');
  process.exit(1);
});
