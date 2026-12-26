import { Router } from 'express';
import { addAuditLog, addTimelineEvent, dbAll, dbGet, dbRun, nowIso, parseJson } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { maskName, maskPhone } from '../utils/pii.js';
import { executeTmsWrite } from '../services/tms/tmsWriteService.js';

const router = Router();
router.use(requireAuth);

function formatShipmentListRow(row) {
  return {
    id: row.id,
    awb: row.awb,
    order_id: row.order_id,
    brand_name: row.brand_name,
    customer_name_masked: maskName(row.customer_name),
    customer_phone_masked: maskPhone(row.customer_phone),
    city: row.city,
    pincode: row.pincode,
    payment_mode: row.payment_mode,
    cod_amount: row.cod_amount,
    language: row.language,
    ndr_status: row.ndr_status,
    ai_agent_status: row.ai_agent_status,
    tms_status: row.tms_status,
    next_attempt_date: row.next_attempt_date,
    next_attempt_slot: row.next_attempt_slot,
    opted_out: Boolean(row.opted_out),
    last_contacted_at: row.last_contacted_at,
    reason_code: row.reason_code || null,
    reason_label: row.reason_label || null,
    attempt_no: row.attempt_no || 1,
    attempted_at: row.attempted_at || row.created_at,
    created_at: row.created_at,
  };
}

router.get('/', (req, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
  const offset = (page - 1) * limit;

  const clauses = [];
  const params = [];

  if (req.query.status && req.query.status !== 'ALL') {
    clauses.push('s.ndr_status = ?');
    params.push(String(req.query.status).toUpperCase());
  }
  if (req.query.reason && req.query.reason !== 'ALL') {
    clauses.push('ne.reason_code = ?');
    params.push(String(req.query.reason));
  }
  if (req.query.brand && req.query.brand !== 'ALL') {
    clauses.push('s.brand_name = ?');
    params.push(String(req.query.brand));
  }
  if (req.query.language && req.query.language !== 'ALL') {
    clauses.push('s.language = ?');
    params.push(String(req.query.language));
  }
  if (req.query.search) {
    const q = `%${String(req.query.search).trim()}%`;
    clauses.push('(s.awb LIKE ? OR s.order_id LIKE ? OR s.customer_name LIKE ? OR s.pincode LIKE ? OR s.brand_name LIKE ?)');
    params.push(q, q, q, q, q);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const join = `
    FROM shipments s
    LEFT JOIN (
      SELECT shipment_id, reason_code, reason_label, attempt_no, attempted_at,
             ROW_NUMBER() OVER (PARTITION BY shipment_id ORDER BY attempted_at DESC) AS rn
      FROM ndr_events
    ) ne ON ne.shipment_id = s.id AND ne.rn = 1
  `;

  const total = dbGet(`SELECT COUNT(*) AS c ${join} ${where}`, params)?.c || 0;
  const rows = dbAll(
    `SELECT s.*, ne.reason_code, ne.reason_label, ne.attempt_no, ne.attempted_at
     ${join}
     ${where}
     ORDER BY s.updated_at DESC, s.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  res.json({
    data: rows.map(formatShipmentListRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

router.get('/:awb', (req, res) => {
  const awb = req.params.awb;
  const s = dbGet('SELECT * FROM shipments WHERE awb = ?', [awb]);
  if (!s) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: `Shipment ${awb} not found` } });
  }

  const ndrEvents = dbAll('SELECT * FROM ndr_events WHERE shipment_id = ? ORDER BY attempted_at DESC', [s.id]);
  const conversations = dbAll('SELECT * FROM conversations WHERE shipment_id = ? ORDER BY created_at DESC', [s.id]).map((c) => ({
    ...c,
    ai_controlled: Boolean(c.ai_controlled),
    messages: dbAll('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', [c.id]).map((m) => ({
      ...m,
      structured_json: parseJson(m.structured_json, null),
    })),
  }));
  const tmsOperations = dbAll('SELECT * FROM tms_write_operations WHERE shipment_id = ? ORDER BY created_at DESC', [s.id]).map((op) => ({
    ...op,
    request_payload: parseJson(op.request_payload, {}),
    response_payload: parseJson(op.response_payload, null),
  }));
  const timeline = dbAll('SELECT * FROM shipment_timeline_events WHERE shipment_id = ? ORDER BY occurred_at ASC', [s.id]).map((t) => ({
    ...t,
    metadata: parseJson(t.metadata, null),
  }));
  const outcomes = dbAll('SELECT * FROM recovery_outcomes WHERE shipment_id = ? ORDER BY created_at DESC', [s.id]).map((o) => ({
    ...o,
    extracted_data: parseJson(o.extracted_data, null),
    confirmed_by_tms: Boolean(o.confirmed_by_tms),
    requires_human: Boolean(o.requires_human),
  }));

  res.json({
    shipment: {
      id: s.id,
      awb: s.awb,
      order_id: s.order_id,
      brand_id: s.brand_id,
      brand_name: s.brand_name,
      customer_name_masked: maskName(s.customer_name),
      customer_phone_masked: maskPhone(s.customer_phone),
      address_line1: s.address_line1,
      landmark: s.landmark,
      city: s.city,
      pincode: s.pincode,
      payment_mode: s.payment_mode,
      cod_amount: s.cod_amount,
      items: parseJson(s.items_json, []),
      language: s.language,
      ndr_status: s.ndr_status,
      ai_agent_status: s.ai_agent_status,
      tms_status: s.tms_status,
      next_attempt_date: s.next_attempt_date,
      next_attempt_slot: s.next_attempt_slot,
      opted_out: Boolean(s.opted_out),
      last_contacted_at: s.last_contacted_at,
      resolved_at: s.resolved_at,
      created_at: s.created_at,
      updated_at: s.updated_at,
    },
    ndrEvents: ndrEvents.map((e) => ({ ...e, raw_payload: undefined })),
    conversations,
    tmsOperations,
    timeline,
    outcomes,
  });
});

router.get('/:awb/timeline', (req, res) => {
  const s = dbGet('SELECT id, awb FROM shipments WHERE awb = ?', [req.params.awb]);
  if (!s) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Shipment not found' } });
  }
  const events = dbAll('SELECT * FROM shipment_timeline_events WHERE shipment_id = ? ORDER BY occurred_at ASC', [s.id]).map((t) => ({
    ...t,
    metadata: parseJson(t.metadata, null),
  }));
  res.json({ awb: s.awb, timeline: events });
});

router.post('/:awb/manual-action', asyncHandler(async (req, res) => {
  const s = dbGet('SELECT * FROM shipments WHERE awb = ?', [req.params.awb]);
  if (!s) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Shipment not found' } });
  }
  const { action, payload = {} } = req.body || {};
  if (!['reattempt', 'address', 'payment_mode', 'rto', 'opt_out', 'resolve_note'].includes(action)) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid manual action' } });
  }

  if (action === 'resolve_note') {
    const note = String(payload.note || 'Manually resolved by operator');
    dbRun(`UPDATE shipments SET ndr_status='RESOLVED', resolved_at=?, updated_at=? WHERE id=?`, [nowIso(), nowIso(), s.id]);
    addTimelineEvent({ shipmentId: s.id, awb: s.awb, eventType: 'MANUAL_RESOLUTION', title: `Manually resolved by ${req.user.name}`, description: note, status: 'success', actor: req.user.email });
    addAuditLog({ userId: req.user.id, action: 'MANUAL_RESOLUTION', entityType: 'shipment', entityId: s.awb, details: { note } });
    return res.json({ ok: true, status: 'RESOLVED' });
  }

  const result = await executeTmsWrite({
    shipmentId: s.id,
    awb: s.awb,
    operationType: action,
    payload,
    actor: req.user.email,
  });
  addAuditLog({ userId: req.user.id, action: `MANUAL_TMS_${action.toUpperCase()}`, entityType: 'shipment', entityId: s.awb, details: { ok: result.ok, status: result.status } });
  res.status(result.ok ? 200 : 502).json(result);
}));

export default router;
