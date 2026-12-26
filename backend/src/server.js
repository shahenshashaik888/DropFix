import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { setIo } from './services/realtime.js';
import { dbGet } from './config/db.js';
import { syncAllFromTms } from './jobs/syncFromTms.js';

const app = createApp();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  },
});

io.on('connection', (socket) => {
  logger.debug('Socket connected', { id: socket.id });
  socket.on('disconnect', () => {
    logger.debug('Socket disconnected', { id: socket.id });
  });
});

setIo(io);

server.listen(env.PORT, () => {
  logger.info(`Dellivery NDR Rescue API listening on http://localhost:${env.PORT}`, {
    env: env.NODE_ENV,
    evalEnabled: env.ENABLE_EVAL_ENDPOINTS,
    tmsConfigured: Boolean(env.TMS_API_KEY),
    llmConfigured: Boolean(env.LLM_API_KEY),
  });

  // First boot on an empty (e.g. freshly mounted) database: pull the tenant's NDRs from the TMS in the background.
  const count = dbGet('SELECT COUNT(*) AS c FROM shipments')?.c || 0;
  if (count === 0 && env.TMS_API_KEY && String(process.env.SYNC_ON_EMPTY_DB || 'true') === 'true') {
    logger.info('Empty database: syncing NDR events from the TMS tenant in the background');
    syncAllFromTms({ log: (m) => logger.info(m) })
      .then((r) => logger.info('Initial TMS sync finished', r))
      .catch((e) => logger.error('Initial TMS sync failed', { error: e.message }));
  }
});
