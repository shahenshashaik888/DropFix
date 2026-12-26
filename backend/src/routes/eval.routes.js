import { Router } from 'express';
import { env } from '../config/env.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { handleCustomerMessage, startConversation } from '../services/conversations/conversationService.js';

const router = Router();

/**
 * Mandatory Evaluation Endpoints (exact contract):
 *
 * POST /api/eval/conversations
 * Request:  { "awb": "AWB_NUMBER", "tms_api_key": "SANDBOX_API_KEY" }
 * Response: { "conversation_id": "conversation-id", "messages": [{ "text": "AI agent message" }] }
 *
 * POST /api/eval/conversations/:id/messages
 * Request:  { "text": "Customer response" }
 * Response: { "messages": [{ "text": "AI agent reply" }] }
 */
router.use((_req, res, next) => {
  if (!env.ENABLE_EVAL_ENDPOINTS) {
    return res.status(404).json({ error: { code: 'EVAL_DISABLED', message: 'Evaluation endpoints are disabled' } });
  }
  next();
});

router.post('/conversations', asyncHandler(async (req, res) => {
  const awb = String(req.body?.awb || '').trim();
  const tmsApiKey = String(req.body?.tms_api_key || '').trim() || env.TMS_API_KEY;
  if (!awb) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'awb is required' } });
  }

  const started = await startConversation({
    awb,
    channel: 'eval',
    isEval: true,
    tmsApiKey,
    forceNew: true,
  });

  res.status(200).json({
    conversation_id: started.conversation.id,
    messages: started.messages.map((m) => ({ text: m.text })),
  });
}));

router.post('/conversations/:id/messages', asyncHandler(async (req, res) => {
  const conversationId = req.params.id;
  const text = String(req.body?.text ?? '').trim();
  if (!text) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'text is required' } });
  }

  // Awaits full AI processing + live pincode validation + TMS write-back/reconciliation before returning!
  const result = await handleCustomerMessage({
    conversationId,
    text,
  });

  res.status(200).json({
    messages: result.agentMessages.map((m) => ({ text: m.text })),
  });
}));

export default router;
