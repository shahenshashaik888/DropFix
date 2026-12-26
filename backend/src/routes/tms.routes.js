import { Router } from 'express';
import { dbAll, dbGet, parseJson } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { defaultTmsClient } from '../services/tms/tmsClient.js';
import { reconcileOperation } from '../services/tms/tmsWriteService.js';
import { upsertNdrEventRecord } from '../services/importService.js';
import { env } from '../config/env.js';
import { maybeAutoStart } from '../services/autostart/autoStartService.js';

const router = Router();

// Webhook endpoint (no user JWT; validates payload safely and upserts NDR event)
router.post('/webhook', asyncHandler(async (req, res) => {
  if (env.TMS_WEBHOOK_SECRET && req.query.token !== env.TMS_WEBHOOK_SECRET) {
    return res.status(401).json({ error: { code: 'BAD_WEBHOOK_TOKEN', message: 'Invalid webhook token' } });
  }
  const payload = req.body;
  if (!payload) return res.status(400).json({ error: { code: 'BAD_PAYLOAD', message: 'Empty webhook body' } });
  const event = payload.data || payload;
  if (event.awb && event.reason_code) {
    const result = upsertNdrEventRecord(event, { source: 'tms_webhook' });
    const autoStart = result.status === 'imported' && result.isNewShipment
      ? await maybeAutoStart({ shipmentId: result.shipmentId, awb: result.awb, source: 'tms_webhook' })
      : null;
    return res.json({ received: true, result, autoStart });
  }
  res.json({ received: true, ignored: true });
}));

router.use(requireAuth);

router.get('/health', asyncHandler(async (_req, res) => {
  const configured = Boolean(env.TMS_API_KEY);
  if (!configured) {
    return res.json({
      configured: false,
      baseUrl: env.TMS_BASE_URL,
      status: 'unconfigured',
      message: 'TMS_API_KEY not set in environment',
    });
  }
  const started = Date.now();
  try {
    const { data, status } = await defaultTmsClient.getNdrEvents({ status: 'open', page: 1, perPage: 1 });
    return res.json({
      configured: true,
      baseUrl: env.TMS_BASE_URL,
      status: 'healthy',
      httpStatus: status,
      latencyMs: Date.now() - started,
      totalOpenNdrInTms: data?.total ?? null,
    });
  } catch (err) {
    return res.status(502).json({
      configured: true,
      baseUrl: env.TMS_BASE_URL,
      status: 'degraded',
      latencyMs: Date.now() - started,
      error: err.message,
    });
  }
}));

router.get('/ndr-events', asyncHandler(async (req, res) => {
  const status = req.query.status || 'open';
  const page = Number(req.query.page || 1);
  const perPage = Math.min(50, Number(req.query.per_page || 20));
  const awb = req.query.awb || null;
  const { data } = await defaultTmsClient.getNdrEvents({ status, page, perPage, awb });
  res.json(data);
}));

router.post('/sync', asyncHandler(async (req, res) => {
  const maxPages = Math.min(40, Math.max(1, Number(req.body?.maxPages || 2)));
  const status = req.body?.status || 'open';
  const result = await defaultTmsClient.getAllNdrEvents({ status, maxPages, perPage: 50 });

  let imported = 0;
  let duplicates = 0;
  let rejected = 0;
  let autoStarted = 0;
  const autoStartSkipped = {};
  for (const item of result.items) {
    const r = upsertNdrEventRecord(item, { source: 'tms_sync' });
    if (r.status === 'imported') {
      imported++;
      if (r.isNewShipment) {
        const a = await maybeAutoStart({ shipmentId: r.shipmentId, awb: r.awb, source: 'tms_sync' });
        if (a.started) autoStarted++;
        else autoStartSkipped[a.reason] = (autoStartSkipped[a.reason] || 0) + 1;
      }
    } else if (r.status === 'duplicate') duplicates++;
    else rejected++;
  }

  res.json({
    ok: true,
    fetched: result.items.length,
    totalInTms: result.total,
    pagesFetched: result.pagesFetched,
    imported,
    duplicates,
    rejected,
    autoStarted,
    autoStartSkipped,
  });
}));

router.get('/operations', (req, res) => {
  const status = String(req.query.status || 'ALL').toUpperCase();
  const clauses = [];
  const params = [];
  if (status !== 'ALL') {
    clauses.push('status = ?');
    params.push(status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = dbAll(`SELECT * FROM tms_write_operations ${where} ORDER BY updated_at DESC LIMIT 100`, params);
  res.json({
    data: rows.map((op) => ({
      ...op,
      request_payload: parseJson(op.request_payload, {}),
      response_payload: parseJson(op.response_payload, null),
    })),
  });
});

router.post('/operations/:id/reconcile', asyncHandler(async (req, res) => {
  const op = dbGet('SELECT * FROM tms_write_operations WHERE id = ?', [req.params.id]);
  if (!op) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Operation not found' } });
  const result = await reconcileOperation(op.id, defaultTmsClient, op.shipment_id, op.awb);
  res.json(result);
}));

router.get('/pincode/:pincode', asyncHandler(async (req, res) => {
  const pin = String(req.params.pincode || '').trim();
  if (!/^\d{5,7}$/.test(pin)) {
    return res.json({ pincode: pin, valid: false, serviceable: false });
  }
  const { data } = await defaultTmsClient.checkPincode(pin);
  res.json(data);
}));

export default router;
