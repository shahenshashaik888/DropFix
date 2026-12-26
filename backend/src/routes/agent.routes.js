import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { handleCustomerMessage, sendOneReminder, startConversation } from '../services/conversations/conversationService.js';
import { getAiMode } from '../services/ai/llmClient.js';

const router = Router();
router.use(requireAuth);

router.get('/status', (_req, res) => {
  res.json({ aiMode: getAiMode(), supportedLanguages: ['en', 'hi', 'hinglish', 'ta'] });
});

router.post('/start', asyncHandler(async (req, res) => {
  const { awb, language, channel } = req.body || {};
  if (!awb) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'awb is required' } });
  const result = await startConversation({ awb, language, channel: channel || 'whatsapp_web' });
  res.json(result);
}));

router.post('/message', asyncHandler(async (req, res) => {
  const { conversationId, text } = req.body || {};
  if (!conversationId || !text) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'conversationId and text are required' } });
  }
  const result = await handleCustomerMessage({ conversationId, text });
  res.json(result);
}));

router.post('/reminder', asyncHandler(async (req, res) => {
  const { conversationId } = req.body || {};
  if (!conversationId) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'conversationId is required' } });
  }
  const result = sendOneReminder(conversationId);
  res.json(result);
}));

export default router;
