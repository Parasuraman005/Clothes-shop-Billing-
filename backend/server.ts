import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import '../database/index.ts';
import { FRONTEND_DIST_DIR, IS_PRODUCTION, SERVER_PORT, VITE_CONFIG_PATH } from './config/env.ts';
import apiRouter from './routes/index.ts';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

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

  app.listen(SERVER_PORT, '0.0.0.0', () => {
    console.log(`ThreadLine Retail POS server listening on http://0.0.0.0:${SERVER_PORT}`);
  });
}

startServer();
