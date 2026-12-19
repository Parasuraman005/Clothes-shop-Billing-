import './config/bootstrapEnv.ts';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { closeDatabase } from '../database/index.ts';
import {
  FRONTEND_DIST_DIR,
  IS_PRODUCTION,
  IS_STANDALONE_BACKEND,
  JSON_BODY_LIMIT,
  SERVER_PORT,
  VITE_CONFIG_PATH,
} from './config/env.ts';
import { errorHandler } from './middleware/errorMiddleware.ts';
import { corsMiddleware, securityHeadersMiddleware } from './middleware/securityMiddleware.ts';
import apiRouter from './routes/index.ts';

async function attachFrontendServing(app: express.Application): Promise<void> {
  if (IS_STANDALONE_BACKEND) {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        service: 'threadline-pos-backend',
        mode: 'standalone-api',
        apiBase: '/api',
        health: '/api/health',
      });
    });
    return;
  }

  if (!IS_PRODUCTION && fs.existsSync(VITE_CONFIG_PATH)) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        configFile: VITE_CONFIG_PATH,
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
      return;
    } catch {
      // Fall back cleanly to API-only mode when Vite is not installed in standalone backend setups
    }
  }

  const indexHtmlPath = path.join(FRONTEND_DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(FRONTEND_DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
    return;
  }

  app.get('/', (_req, res) => {
    res.json({
      ok: true,
      service: 'threadline-pos-backend',
      mode: 'api-only',
      apiBase: '/api',
      health: '/api/health',
    });
  });
}

async function startServer() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // Mount REST API layer
  app.use('/api', apiRouter);

  // Mount Vite middleware (unified dev), static frontend bundle (prod), or standalone API metadata
  await attachFrontendServing(app);

  // Centralized error handling middleware (must come after routes and parsers)
  app.use(errorHandler);

  const server = app.listen(SERVER_PORT, '0.0.0.0', () => {
    console.log(
      `ThreadLine Retail POS backend listening on http://0.0.0.0:${SERVER_PORT}` +
        (IS_STANDALONE_BACKEND ? ' (standalone API mode)' : '')
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}. Closing server and SQLite WAL checkpoint...`);
    server.close(() => {
      closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
