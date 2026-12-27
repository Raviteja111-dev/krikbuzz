import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { getConfig } from './config/env.js';
import { createApiRouter } from './routes/index.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { logger as defaultLogger } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATIC_DIR = path.resolve(__dirname, '../../client/dist');

export function createApp({
  config = getConfig(),
  logger = defaultLogger,
  staticDir = DEFAULT_STATIC_DIR,
  authService,
  matchesService,
  simulationService,
  predictionService,
  chatService,
  askService,
  inningsSummaryService,
  externalMatchesService,
  analyticsService,
  notificationsService,
  playersService,
  tournamentsService,
  intelligenceService,
  dbPool,
} = {}) {
  const app = express();
  const isProduction = config.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          connectSrc: ["'self'"],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: isProduction ? undefined : false,
    }),
  );
  const allowedOrigin = process.env.CLIENT_ORIGIN;

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && origin === allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }

  res.setHeader(
    'Access-Control-Allow-Methods',
    'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  );

  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization'
  );

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

  app.use(express.json({ limit: '16kb' }));

  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      const meta = {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
      };

      if (res.statusCode >= 500) logger.error('Request completed', meta);
      else if (res.statusCode >= 400) logger.warn('Request completed', meta);
      else logger.debug('Request completed', meta);
    });
    next();
  });

  app.use(
    '/api',
    createApiRouter({
      authService,
      matchesService,
      simulationService,
      predictionService,
      chatService,
      askService,
      inningsSummaryService,
      externalMatchesService,
      analyticsService,
      notificationsService,
      playersService,
      tournamentsService,
      intelligenceService,
      dbPool,
      logger,
    }),
  );

  app.all('/ws', (req, res) => {
    res.status(426).json({ error: 'WebSocket upgrade required' });
  });
  app.all('/ws/notifications', (req, res) => {
    res.status(426).json({ error: 'WebSocket upgrade required' });
  });

  const resolvedStaticDir = path.resolve(staticDir);
  const indexHtmlPath = path.join(resolvedStaticDir, 'index.html');
  const hasFrontendBuild = fs.existsSync(indexHtmlPath);

  if (hasFrontendBuild) {
    app.use(
      express.static(resolvedStaticDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );

    app.get('*', (req, res, next) => {
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path === '/ws' ||
        req.path.startsWith('/ws/')
      ) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  } else {
    app.get('/', (req, res) => {
      res.status(503).json({
        error: 'Frontend build not found',
        hint: 'Run "npm run build" from the repository root, or use the Vite dev server.',
      });
    });
  }

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(createErrorHandler(logger));

  return app;
}
