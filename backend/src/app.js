import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env, ROOT_DIR } from './config/env.js';
import { getDatabaseInfo, getDb } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { seedDefaultUsers } from './jobs/seed.js';
import { getAiMode } from './services/ai/llmClient.js';

import authRoutes from './routes/auth.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import shipmentsRoutes from './routes/shipments.routes.js';
import conversationsRoutes from './routes/conversations.routes.js';
import agentRoutes from './routes/agent.routes.js';
import tmsRoutes from './routes/tms.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import brandsRoutes from './routes/brands.routes.js';
import importsRoutes from './routes/imports.routes.js';
import evalRoutes from './routes/eval.routes.js';
import publicChatRoutes from './routes/publicChat.routes.js';
import demoRoutes from './routes/demo.routes.js';

export function createApp({ skipSeed = false } = {}) {
  getDb();
  if (!skipSeed) seedDefaultUsers();

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // The SPA is served from this origin in production; allow its own scripts/styles + websocket.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
        },
      },
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  const globalLimiter = rateLimit({
    windowMs: 60_000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', globalLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'dellivery-ndr-rescue-api',
      aiMode: getAiMode(),
      evalEndpointsEnabled: env.ENABLE_EVAL_ENDPOINTS,
      tmsConfigured: Boolean(env.TMS_API_KEY),
      database: { engine: getDatabaseInfo().engine, driver: getDatabaseInfo().driver },
      ts: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/shipments', shipmentsRoutes);
  app.use('/api/conversations', conversationsRoutes);
  app.use('/api/agent', agentRoutes);
  app.use('/api/tms', tmsRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/brands', brandsRoutes);
  app.use('/api/imports', importsRoutes);
  app.use('/api/public/chat', publicChatRoutes);
  app.use('/api/eval', evalRoutes);
  app.use('/api/demo', demoRoutes);

  // Production: serve the built frontend from the same origin (single Railway service).
  const distDir = path.join(ROOT_DIR, 'frontend', 'dist');
  if (env.SERVE_FRONTEND && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
