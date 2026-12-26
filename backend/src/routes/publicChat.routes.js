import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { dbAll, dbGet } from '../config/db.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { maskName } from '../utils/pii.js';
import { handleCustomerMessage, startConversation } from '../services/conversations/conversationService.js';
import { getAiMode } from '../services/ai/llmClient.js';

const router = Router();

const chatLimiter = rateLimit({
  windowMs: 60_000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many chat requests; please wait a moment.' } },
});

router.use(chatLimiter);

/**
 * Returns sample real pilot shipments (one per failure reason) with masked PII
 * so the standalone WhatsApp-style customer chat demo uses real DB records!
 */
router.get('/demo-shipments', (_req, res) => {
  const rows = dbAll(
    `SELECT s.awb, s.order_id, s.brand_name, s.customer_name, s.city, s.pincode, s.payment_mode, s.cod_amount,
            s.ndr_status, s.opted_out, ne.reason_code, ne.reason_label
     FROM shipments s
     JOIN (
       SELECT shipment_id, reason_code, reason_label,
              ROW_NUMBER() OVER (PARTITION BY reason_code ORDER BY attempted_at DESC) AS rn
       FROM ndr_events
     ) ne ON ne.shipment_id = s.id AND ne.rn <= 2
     WHERE s.opted_out = 0
     ORDER BY ne.reason_code, s.awb
     LIMIT 10`
  );

  res.json({
    aiMode: getAiMode(),
    shipments: rows.map((r) => ({
      awb: r.awb,
      order_id: r.order_id,
      brand_name: r.brand_name,
      customer_name_masked: maskName(r.customer_name),
      city: r.city,
      pincode: r.pincode,
      payment_mode: r.payment_mode,
      cod_amount: r.cod_amount,
      reason_code: r.reason_code,
      reason_label: r.reason_label,
    })),
  });
});

router.post('/start', asyncHandler(async (req, res) => {
  const awb = String(req.body?.awb || '').trim();
  const language = req.body?.language || 'en';
  if (!awb) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'awb is required' } });
  }
  const result = await startConversation({ awb, language, channel: 'whatsapp_web', forceNew: true });
  const shipment = dbGet('SELECT awb, order_id, brand_name, city, pincode, cod_amount, payment_mode FROM shipments WHERE awb = ?', [awb]);
  res.json({ ...result, shipment, aiMode: getAiMode() });
}));

router.post('/:id/messages', asyncHandler(async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'text is required' } });
  const result = await handleCustomerMessage({ conversationId: req.params.id, text });
  res.json(result);
}));

export default router;
