import './config/bootstrapEnv.ts';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { closeDatabase } from '../database/index.ts';
import {
  FRONTEND_DIST_DIR,
  IS_PRODUCTION,
  IS_STANDALONE_BACKEND,
  JSON_BODY_LIMIT,
  SERVER_HOST,
  SERVER_PORT,
  VITE_CONFIG_PATH,
} from './config/env.ts';
import { errorHandler } from './middleware/errorMiddleware.ts';
import { corsMiddleware, securityHeadersMiddleware } from './middleware/securityMiddleware.ts';
import apiRouter from './routes/index.ts';

type ClosableViteServer = { close: () => Promise<void> };

const DISABLED_HMR_VITE_CLIENT = `// HMR disabled via DISABLE_HMR=true (prevents Vite 8 client from opening a dead WebSocket)
export class ErrorOverlay {}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export function updateStyle(id, content) {
  let style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (style) {
    style.remove();
  }
}
`;

async function attachFrontendServing(
  app: express.Application,
  httpServer: http.Server
): Promise<ClosableViteServer | null> {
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
    return null;
  }

  if (!IS_PRODUCTION && fs.existsSync(VITE_CONFIG_PATH)) {
    try {
      const viteModuleId = 'vite';
      const viteModule = (await import(viteModuleId)) as {
        createServer: (inlineConfig: Record<string, unknown>) => Promise<
          ClosableViteServer & { middlewares: express.RequestHandler }
        >;
      };
      const createViteServer = viteModule.createServer;
      const hmrDisabled = process.env.DISABLE_HMR === 'true';
      const vite = await createViteServer({
        configFile: VITE_CONFIG_PATH,
        server: {
          middlewareMode: true,
          // Vite 8: attach WebSocket server to Express's http.Server so HMR never opens separate port 24678
          hmr: hmrDisabled ? false : true,
          ws: hmrDisabled ? false : { server: httpServer },
          watch: hmrDisabled ? null : {},
        },
        appType: 'spa',
      });
      if (hmrDisabled) {
        // Vite 8.4 still injects /@vite/client opening a WebSocket even with hmr:false/ws:false
        app.get('/@vite/client', (_req, res) => {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(DISABLED_HMR_VITE_CLIENT);
        });
      }
      app.use(vite.middlewares);
      return vite;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const isMissingVite =
        code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
      if (!isMissingVite) {
        console.warn('Vite dev middleware failed to initialize; falling back to static/API mode:', err);
      }
    }
  }

  const indexHtmlPath = path.join(FRONTEND_DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(FRONTEND_DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
    return null;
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
  return null;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(corsMiddleware);
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  // Mount REST API layer
  app.use('/api', apiRouter);

  // Mount Vite middleware (unified dev), static frontend bundle (prod), or standalone API metadata
  const viteServer = await attachFrontendServing(app, httpServer);

  // Centralized error handling middleware (must come after routes and parsers)
  app.use(errorHandler);

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${SERVER_PORT} is already in use. Stop the existing process or set PORT to a free port before restarting.`
      );
    } else if (err.code === 'EACCES') {
      console.error(`Permission denied binding to ${SERVER_HOST}:${SERVER_PORT}.`);
    } else {
      console.error('Failed to start ThreadLine Retail POS server:', err);
    }
    closeDatabase();
    process.exit(1);
  });

  httpServer.listen(SERVER_PORT, SERVER_HOST, () => {
    console.log(
      `ThreadLine Retail POS backend listening on http://${SERVER_HOST === '0.0.0.0' ? 'localhost' : SERVER_HOST}:${SERVER_PORT}` +
        (IS_STANDALONE_BACKEND ? ' (standalone API mode)' : '')
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}. Closing server and SQLite WAL checkpoint...`);
    httpServer.close(async () => {
      if (viteServer) {
        try {
          await viteServer.close();
        } catch {
          // Ignore Vite teardown errors during shutdown
        }
      }
      closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Fatal backend startup error:', err);
  closeDatabase();
  process.exit(1);
});
