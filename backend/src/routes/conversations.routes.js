import { Router } from 'express';
import { addAuditLog, addTimelineEvent, dbAll, dbGet, dbRun, nowIso, parseJson, uid } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { maskName, maskPhone } from '../utils/pii.js';
import {
  formatConversation,
  formatMessage,
  handleCustomerMessage,
  releaseConversation,
  saveMessage,
  startConversation,
  takeoverConversation,
} from '../services/conversations/conversationService.js';
import { emitEvent } from '../services/realtime.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const filter = String(req.query.filter || 'ALL').toUpperCase();
  const search = String(req.query.search || '').trim();
  const clauses = ['c.is_eval = 0'];
  const params = [];

  if (filter === 'ACTIVE') clauses.push("c.state IN ('OPEN','ACTIVE','AWAITING_CONFIRMATION')");
  else if (filter === 'HUMAN_TAKEOVER' || filter === 'ESCALATED') clauses.push("c.state = 'HUMAN_TAKEOVER'");
  else if (filter === 'RESOLVED') clauses.push("c.state = 'RESOLVED'");
  else if (filter === 'OPTED_OUT') clauses.push("c.state = 'OPTED_OUT'");
  else if (filter === 'REFUSED') clauses.push("s.ndr_status = 'RTO_CONFIRMED'");
  else if (filter === 'PENDING_RESPONSE') clauses.push("s.ai_agent_status = 'AWAITING_CUSTOMER'");

  if (search) {
    const q = `%${search}%`;
    clauses.push('(c.awb LIKE ? OR s.brand_name LIKE ? OR s.customer_name LIKE ?)');
    params.push(q, q, q);
  }

  const rows = dbAll(
    `SELECT c.*, s.brand_name, s.customer_name, s.customer_phone, s.ndr_status, s.ai_agent_status, s.city, s.pincode,
            (SELECT text FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_text,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
     FROM conversations c
     JOIN shipments s ON s.id = c.shipment_id
     WHERE ${clauses.join(' AND ')}
     ORDER BY c.updated_at DESC
     LIMIT 100`,
    params
  );

  res.json({
    data: rows.map((r) => ({
      ...formatConversation(r),
      brand_name: r.brand_name,
      customer_name_masked: maskName(r.customer_name),
      customer_phone_masked: maskPhone(r.customer_phone),
      ndr_status: r.ndr_status,
      ai_agent_status: r.ai_agent_status,
      city: r.city,
      pincode: r.pincode,
      last_message_text: r.last_message_text,
      message_count: r.message_count,
    })),
  });
});

router.post('/', asyncHandler(async (req, res) => {
  const { awb, language, channel } = req.body || {};
  if (!awb) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'awb is required' } });
  const result = await startConversation({ awb, language, channel });
  res.status(result.reused ? 200 : 201).json(result);
}));

router.get('/:id', (req, res) => {
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [req.params.id]);
  if (!conv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Conversation not found' } });

  const shipment = dbGet('SELECT * FROM shipments WHERE id = ?', [conv.shipment_id]);
  const messages = dbAll('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', [conv.id]).map(formatMessage);
  const assignments = dbAll(
    `SELECT ha.*, u.name AS agent_name, u.email AS agent_email
     FROM human_assignments ha
     JOIN users u ON u.id = ha.assigned_to_id
     WHERE ha.conversation_id = ?
     ORDER BY ha.assigned_at DESC`,
    [conv.id]
  );

  res.json({
    conversation: formatConversation(conv),
    shipment: shipment
      ? {
          id: shipment.id,
          awb: shipment.awb,
          brand_name: shipment.brand_name,
          customer_name_masked: maskName(shipment.customer_name),
          customer_phone_masked: maskPhone(shipment.customer_phone),
          city: shipment.city,
          pincode: shipment.pincode,
          address_line1: shipment.address_line1,
          landmark: shipment.landmark,
          ndr_status: shipment.ndr_status,
          ai_agent_status: shipment.ai_agent_status,
          tms_status: shipment.tms_status,
          opted_out: Boolean(shipment.opted_out),
          payment_mode: shipment.payment_mode,
          cod_amount: shipment.cod_amount,
        }
      : null,
    messages,
    assignments,
  });
});

router.post('/:id/messages', asyncHandler(async (req, res) => {
  const text = String(req.body?.text || '').trim();
  const sender = String(req.body?.sender || 'HUMAN_AGENT').toUpperCase();
  if (!text) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Message text is required' } });

  if (sender === 'CUSTOMER') {
    const result = await handleCustomerMessage({ conversationId: req.params.id, text });
    return res.json(result);
  }

  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [req.params.id]);
  if (!conv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Conversation not found' } });

  const msg = saveMessage({
    conversationId: conv.id,
    sender: 'HUMAN_AGENT',
    senderName: req.user.name,
    text,
    language: conv.language,
  });
  addTimelineEvent({
    shipmentId: conv.shipment_id,
    awb: conv.awb,
    eventType: 'HUMAN_MESSAGE',
    title: `Support agent (${req.user.name}) replied`,
    description: text.slice(0, 100),
    status: 'info',
    actor: req.user.email,
  });
  emitEvent('conversation:message', { conversationId: conv.id, awb: conv.awb, sender: 'HUMAN_AGENT', text });
  res.json({ message: msg });
}));

router.post('/:id/takeover', asyncHandler(async (req, res) => {
  const conv = takeoverConversation({
    conversationId: req.params.id,
    user: req.user,
    reason: req.body?.reason || 'Manual operator takeover',
    internalNotes: req.body?.internalNotes || null,
  });
  res.json({ conversation: conv });
}));

router.post('/:id/release', asyncHandler(async (req, res) => {
  const conv = releaseConversation({ conversationId: req.params.id, user: req.user });
  res.json({ conversation: conv });
}));

router.post('/:id/notes', (req, res) => {
  const note = String(req.body?.note || '').trim();
  if (!note) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Note cannot be empty' } });
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [req.params.id]);
  if (!conv) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Conversation not found' } });

  const now = nowIso();
  const id = uid('asn');
  dbRun(
    `INSERT INTO human_assignments (id, shipment_id, conversation_id, assigned_to_id, reason, internal_notes, status, assigned_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'Internal note', ?, 'note', ?, ?, ?)`,
    [id, conv.shipment_id, conv.id, req.user.id, note, now, now, now]
  );
  addAuditLog({ userId: req.user.id, action: 'INTERNAL_NOTE', entityType: 'conversation', entityId: conv.id, details: { awb: conv.awb } });
  res.status(201).json({ id, note, agent_name: req.user.name, created_at: now });
});

export default router;
