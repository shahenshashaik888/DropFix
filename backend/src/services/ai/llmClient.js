import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { maskPiiInText } from '../../utils/pii.js';

/**
 * Optional external LLM call with STRICT PII redaction before leaving the server.
 * When LLM_API_KEY is not configured, returns null so the orchestrator runs in
 * clearly labelled deterministic development mode.
 */
export async function callLlmForStructuredIntent({
  customerText,
  historySummary,
  reasonCode,
  brandName,
  city,
  language,
}) {
  if (!env.LLM_API_KEY) {
    return null;
  }

  const sanitizedText = maskPiiInText(customerText);
  const systemPrompt = [
    'You are Dellivery NDR Rescue AI assistant classifying a customer delivery-recovery message.',
    'NEVER include or request phone numbers, card numbers, OTPs, or UPI PINs.',
    'NEVER promise discounts, refunds, or free delivery.',
    'Return ONLY valid JSON with keys:',
    '{ "language": "en|hi|hinglish|ta", "intent": "reattempt|address_update|landmark_update|prepaid|rto|did_not_order|opt_out|abuse|no_promise|redirect|confirm|reject|unclear", "day_offset": 0|1|2|3|null, "slot": "morning|afternoon|evening"|null, "line1": string|null, "landmark": string|null, "pincode": string|null, "confidence": 0.0-1.0 }',
  ].join('\n');

  const userPayload = {
    brand: brandName,
    ndr_reason: reasonCode,
    city,
    detected_language: language,
    recent_context: maskPiiInText(historySummary || ''),
    customer_message: sanitizedText,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${env.LLM_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(userPayload) },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      logger.warn('LLM call returned non-OK status, falling back to deterministic NLU', { status: res.status });
      return null;
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(content);
  } catch (err) {
    clearTimeout(timer);
    logger.warn('LLM call failed, falling back to deterministic NLU', { error: err.message });
    return null;
  }
}

export function getAiMode() {
  return env.LLM_API_KEY ? `llm:${env.LLM_MODEL}` : 'deterministic_dev';
}
