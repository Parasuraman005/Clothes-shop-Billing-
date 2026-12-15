import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { closeDatabase } from '../database/index.ts';
import {
  FRONTEND_DIST_DIR,
  IS_PRODUCTION,
  JSON_BODY_LIMIT,
  SERVER_PORT,
  VITE_CONFIG_PATH,
} from './config/env.ts';
import { errorHandler } from './middleware/errorMiddleware.ts';
import { corsMiddleware, securityHeadersMiddleware } from './middleware/securityMiddleware.ts';
import apiRouter from './routes/index.ts';

async function startServer() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // Mount REST API layer
  app.use('/api', apiRouter);

  // Vite middleware in development; static serving in production
  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      configFile: VITE_CONFIG_PATH,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(FRONTEND_DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'));
    });
  }

  // Centralized error handling middleware (must come after routes and parsers)
  app.use(errorHandler);

  const server = app.listen(SERVER_PORT, '0.0.0.0', () => {
    console.log(`ThreadLine Retail POS server listening on http://0.0.0.0:${SERVER_PORT}`);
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
