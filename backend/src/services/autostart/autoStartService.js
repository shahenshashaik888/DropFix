import { dbGet } from '../../config/db.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { startConversation } from '../conversations/conversationService.js';

/**
 * Auto-start policy (this was previously stored in brand_configurations.auto_start_ai but never read anywhere,
 * which is why every imported case stayed IDLE).
 *
 * A conversation is auto-started only when ALL of these hold:
 *  - AUTO_START_ENABLED is true and the brand's auto_start_ai flag is on;
 *  - the NDR arrived from the live TMS (webhook or sync), not from a file import;
 *  - the failed attempt is fresh (<= AUTO_START_MAX_AGE_MIN, default 30 min: the brief's target);
 *  - the customer has not opted out and there is no open conversation already.
 * Historical backlog (e.g. the 2,000 seeded sandbox NDRs, days old) is therefore never mass-messaged.
 */
export function autoStartDecision({ shipmentId, source, now = Date.now() }) {
  if (!env.AUTO_START_ENABLED) return { start: false, reason: 'AUTO_START_DISABLED' };
  if (!['tms_webhook', 'tms_sync'].includes(source)) return { start: false, reason: 'SOURCE_NOT_LIVE_TMS' };

  const shipment = dbGet('SELECT * FROM shipments WHERE id = ?', [shipmentId]);
  if (!shipment) return { start: false, reason: 'SHIPMENT_NOT_FOUND' };
  if (shipment.opted_out) return { start: false, reason: 'OPTED_OUT' };
  const pref = dbGet('SELECT opted_out FROM customer_communication_preferences WHERE phone_hash = ?', [shipment.customer_phone_hash]);
  if (pref?.opted_out) return { start: false, reason: 'OPTED_OUT' };

  const cfg = dbGet('SELECT auto_start_ai FROM brand_configurations WHERE brand_id = ?', [shipment.brand_id]);
  if (cfg && !cfg.auto_start_ai) return { start: false, reason: 'BRAND_AUTO_START_OFF' };

  const ndr = dbGet('SELECT attempted_at FROM ndr_events WHERE shipment_id = ? ORDER BY attempted_at DESC LIMIT 1', [shipmentId]);
  const ageMin = ndr?.attempted_at ? (now - new Date(ndr.attempted_at).getTime()) / 60000 : Infinity;
  if (!(ageMin <= env.AUTO_START_MAX_AGE_MIN)) return { start: false, reason: 'NDR_TOO_OLD', ageMin: Math.round(ageMin) };

  const open = dbGet(
    `SELECT id FROM conversations WHERE shipment_id = ? AND is_eval = 0 AND state IN ('OPEN','ACTIVE','AWAITING_CONFIRMATION','HUMAN_TAKEOVER')`,
    [shipmentId]
  );
  if (open) return { start: false, reason: 'ALREADY_OPEN' };
  return { start: true, reason: 'FRESH_LIVE_NDR', ageMin: Math.round(ageMin) };
}

export async function maybeAutoStart({ shipmentId, awb, source }) {
  const decision = autoStartDecision({ shipmentId, source });
  if (!decision.start) return { started: false, ...decision };
  try {
    const res = await startConversation({ awb });
    logger.info('Auto-started AI conversation for fresh NDR', { awb, conversationId: res.conversation.id });
    return { started: true, conversationId: res.conversation.id, ...decision };
  } catch (err) {
    logger.warn('Auto-start failed', { awb, error: err.message });
    return { started: false, reason: 'START_FAILED', error: err.message };
  }
}
