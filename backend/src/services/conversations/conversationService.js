import { addAuditLog, addTimelineEvent, dbAll, dbGet, dbRun, nowIso, parseJson, toJson, uid } from '../../config/db.js';
import { hashKey, maskPiiInText } from '../../utils/pii.js';
import { openingMessage, reminderMessage, writePendingFailureMessage, writeSuccessMessage } from '../ai/templates.js';
import { processCustomerTurn } from '../ai/agentOrchestrator.js';
import { normalizeLangCode } from '../ai/languageDetector.js';
import { defaultTmsClient } from '../tms/tmsClient.js';
import { executeTmsWrite } from '../tms/tmsWriteService.js';
import { upsertNdrEventRecord } from '../importService.js';
import { emitEvent } from '../realtime.js';

export function getShipmentWithLatestNdr(awb) {
  const shipment = dbGet('SELECT * FROM shipments WHERE awb = ?', [awb]);
  if (!shipment) return null;
  const ndrEvent = dbGet(
    'SELECT * FROM ndr_events WHERE shipment_id = ? ORDER BY attempted_at DESC LIMIT 1',
    [shipment.id]
  );
  return { shipment, ndrEvent };
}

/**
 * Ensures a shipment exists locally for a given AWB; if missing and a TMS API key is supplied,
 * fetches it directly from the live TMS API (critical for evaluation endpoints!).
 */
export async function ensureShipmentFromTmsIfMissing(awb, tmsApiKey = null) {
  let found = getShipmentWithLatestNdr(awb);
  if (found) return found;

  const client = defaultTmsClient.withApiKey(tmsApiKey);
  if (!client.apiKey) return null;

  // Try /v1/ndr?awb=... first for full customer/reason payload
  try {
    const { data: ndrRes } = await client.getNdrEvents({ awb });
    const rec = ndrRes?.data?.[0];
    if (rec) {
      upsertNdrEventRecord(rec, { defaultStatus: 'PENDING', source: 'tms_live_lookup' });
      found = getShipmentWithLatestNdr(awb);
      if (found) return found;
    }
  } catch {
    // fall through to /v1/shipments/:awb
  }

  try {
    const { data: s } = await client.getShipment(awb);
    if (s?.awb) {
      const firstFail = (s.timeline || []).find((t) => /DELIVERY_FAILED/i.test(String(t.event || '')));
      upsertNdrEventRecord({
        ndr_id: `NDR_LIVE_${s.awb}`,
        awb: s.awb,
        brand: s.brand || 'Dellivery Brand',
        reason_code: firstFail?.detail || 'CUSTOMER_NOT_REACHABLE',
        courier_remark: firstFail?.detail || 'Imported from TMS live lookup',
        attempt_no: 1,
        attempted_at: firstFail?.at || nowIso(),
        payment_mode: s.payment_mode || 'COD',
        cod_amount: s.cod_amount || 0,
        customer: { name: 'Customer', phone: '9000000000', preferred_language: null },
        address: s.address || { line1: '', city: '', pincode: '110001' },
      }, { source: 'tms_live_lookup' });
      return getShipmentWithLatestNdr(awb);
    }
  } catch {
    return null;
  }

  return null;
}

export function getBrandConfig(brandId) {
  const cfg = dbGet('SELECT * FROM brand_configurations WHERE brand_id = ?', [brandId]);
  if (!cfg) {
    return {
      communication_tone: 'polite_concise',
      allowed_recovery_actions: ['reattempt', 'address_update', 'landmark_update', 'prepaid', 'rto', 'opt_out', 'human_takeover'],
      supported_languages: ['en', 'hi', 'hinglish', 'ta'],
      max_reminders: 1,
      rto_cost_per_shipment: 175,
    };
  }
  return {
    ...cfg,
    allowed_recovery_actions: parseJson(cfg.allowed_recovery_actions, []),
    supported_languages: parseJson(cfg.supported_languages, ['en', 'hi', 'hinglish', 'ta']),
  };
}

export function saveMessage({ conversationId, sender, senderName = null, text, language = null, intent = null, structuredJson = null, isReminder = false }) {
  const id = uid('msg');
  const now = nowIso();
  dbRun(
    `INSERT INTO messages (id, conversation_id, sender, sender_name, text, language, intent, structured_json, masked_text, is_reminder, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, conversationId, sender, senderName, text, language, intent, toJson(structuredJson), maskPiiInText(text), isReminder ? 1 : 0, now]
  );
  dbRun('UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?', [now, now, conversationId]);
  return { id, conversation_id: conversationId, sender, sender_name: senderName, text, language, intent, structured_json: structuredJson, is_reminder: Boolean(isReminder), created_at: now };
}

/**
 * Starts a new AI-managed NDR conversation and emits the opening message.
 */
export async function startConversation({ awb, language = null, channel = 'whatsapp_web', isEval = false, tmsApiKey = null, forceNew = false }) {
  const found = await ensureShipmentFromTmsIfMissing(awb, tmsApiKey);
  if (!found) {
    const err = new Error(`Shipment ${awb} not found`);
    err.status = 404;
    err.code = 'SHIPMENT_NOT_FOUND';
    throw err;
  }

  const { shipment, ndrEvent } = found;

  // Respect STOP / opt-out preferences globally!
  const pref = dbGet('SELECT opted_out FROM customer_communication_preferences WHERE phone_hash = ?', [shipment.customer_phone_hash]);
  if (shipment.opted_out || pref?.opted_out) {
    const err = new Error('Customer has opted out of automated communication (STOP)');
    err.status = 409;
    err.code = 'CUSTOMER_OPTED_OUT';
    throw err;
  }

  // Prevent duplicate active non-eval conversations
  if (!forceNew && !isEval) {
    const existing = dbGet(
      `SELECT * FROM conversations WHERE awb = ? AND is_eval = 0 AND state IN ('OPEN','ACTIVE','AWAITING_CONFIRMATION','HUMAN_TAKEOVER') ORDER BY created_at DESC LIMIT 1`,
      [awb]
    );
    if (existing) {
      const messages = dbAll('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC', [existing.id]);
      return { conversation: formatConversation(existing), messages: messages.map(formatMessage), reused: true };
    }
  }

  const lang = normalizeLangCode(language || shipment.language || 'en');
  const reasonCode = ndrEvent?.reason_code || 'CUSTOMER_NOT_REACHABLE';
  const now = nowIso();
  const convId = uid('conv');

  dbRun(
    `INSERT INTO conversations
     (id, shipment_id, awb, channel, language, state, ai_controlled, reminder_count, last_message_at, is_eval, tms_api_key_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1, 0, ?, ?, ?, ?, ?)`,
    [convId, shipment.id, shipment.awb, channel, lang, now, isEval ? 1 : 0, hashKey(tmsApiKey), now, now]
  );

  // Store raw TMS key in memory map ONLY for this eval session lifecycle (never persisted in DB!)
  if (isEval && tmsApiKey) {
    evalApiKeyCache.set(convId, tmsApiKey);
  }

  const greeting = openingMessage({ reasonCode, brandName: shipment.brand_name, awb: shipment.awb, lang });
  const msg = saveMessage({
    conversationId: convId,
    sender: 'AI_AGENT',
    senderName: 'Dellivery Assistant',
    text: greeting,
    language: lang,
    intent: 'greeting',
    structuredJson: { reason_code: reasonCode, language: lang },
  });

  if (!isEval) {
    dbRun(
      `UPDATE shipments SET ndr_status='CONTACTED', ai_agent_status='AWAITING_CUSTOMER', language=?, last_contacted_at=?, updated_at=? WHERE id=?`,
      [lang, now, now, shipment.id]
    );
    addTimelineEvent({
      shipmentId: shipment.id,
      awb: shipment.awb,
      eventType: 'AI_AGENT_ACTIVATED',
      title: 'AI recovery agent contacted customer',
      description: `Opening message sent in ${lang.toUpperCase()} for ${reasonCode}`,
      status: 'info',
      actor: 'ai_agent',
      metadata: { conversationId: convId, language: lang },
    });
  }

  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [convId]);
  emitEvent('conversation:started', { conversationId: convId, awb: shipment.awb, language: lang, isEval });
  return { conversation: formatConversation(conv), messages: [formatMessage(msg)], reused: false };
}

/**
 * Processes an incoming customer message, runs AI orchestrator + live pincode validation +
 * idempotent TMS write-back (only after confirmation), and returns all new agent replies.
 */
export async function handleCustomerMessage({ conversationId, text, tmsApiKey = null, tmsClient = null, useLlm = true, senderName = 'Customer', customerMeta = null }) {
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]);
  if (!conv) {
    const err = new Error('Conversation not found');
    err.status = 404;
    err.code = 'CONVERSATION_NOT_FOUND';
    throw err;
  }

  const found = getShipmentWithLatestNdr(conv.awb);
  if (!found) {
    const err = new Error('Linked shipment not found');
    err.status = 404;
    throw err;
  }
  const { shipment, ndrEvent } = found;
  const effectiveKey = tmsApiKey || evalApiKeyCache.get(conversationId) || null;
  const client = tmsClient || defaultTmsClient.withApiKey(effectiveKey);

  // Record customer message
  // customerMeta (e.g. { simulated: true, demo_run_id }) is stored on the message so simulated
  // demo replies are always distinguishable from real customer replies.
  const customerMsg = saveMessage({
    conversationId,
    sender: 'CUSTOMER',
    senderName,
    text,
    language: conv.language,
    structuredJson: customerMeta,
  });

  // If opted out previously, do NOT send any further automated messages
  if (conv.state === 'OPTED_OUT') {
    return {
      conversation: formatConversation(dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId])),
      customerMessage: formatMessage(customerMsg),
      agentMessages: [],
      structured: { outcome: 'OPTED_OUT', conversation_complete: true, suppressed: true },
    };
  }

  // If a human agent currently controls the conversation, pause AI automation!
  if (!conv.ai_controlled || conv.state === 'HUMAN_TAKEOVER') {
    emitEvent('conversation:message', { conversationId, awb: conv.awb, sender: 'CUSTOMER', text });
    return {
      conversation: formatConversation(dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId])),
      customerMessage: formatMessage(customerMsg),
      agentMessages: [],
      structured: { paused_by_human: true, conversation_complete: false },
    };
  }

  addTimelineEvent({
    shipmentId: shipment.id,
    awb: shipment.awb,
    eventType: 'CUSTOMER_REPLIED',
    title: 'Customer replied on chat',
    description: maskPiiInText(text).slice(0, 120),
    status: 'info',
    actor: 'customer',
    metadata: { conversationId },
  });

  const pendingConfirmation = parseJson(conv.pending_confirmation, null);
  const contextState = parseJson(conv.context_state, {});

  // Live pincode serviceability validator (calls TMS GET /v1/pincodes/{pin})
  const checkPincode = async (pincode) => {
    if (!client.apiKey) {
      // Dev fallback when no TMS API key present
      return { valid: /^[1-9]\d{5}$/.test(pincode), serviceable: pincode !== '999999' && pincode !== '000000' };
    }
    const { data } = await client.checkPincode(pincode);
    return { valid: Boolean(data?.valid), serviceable: Boolean(data?.serviceable) };
  };

  const result = await processCustomerTurn({
    text,
    shipment,
    ndrReasonCode: ndrEvent?.reason_code || 'CUSTOMER_NOT_REACHABLE',
    currentLanguage: conv.language,
    pendingConfirmation,
    contextState,
    checkPincode,
    useLlm,
  });

  const langCode = result.language_code || conv.language;
  const now = nowIso();
  const agentMessages = [];
  let tmsWriteResult = null;
  let finalReplyText = result.reply_text;
  let nextState = conv.state;
  let nextAiStatus = 'AWAITING_CUSTOMER';

  // Execute TMS write-back when authorized (opt-out is immediate; others only after confirmation!)
  if (result.tms_action) {
    const { operationType, payload, didNotOrder } = result.tms_action;
    if (client.apiKey) {
      tmsWriteResult = await executeTmsWrite({
        shipmentId: shipment.id,
        awb: shipment.awb,
        operationType,
        payload,
        tmsApiKey: effectiveKey,
        tmsClient: client,
        actor: 'ai_agent',
      });
    } else {
      // Explicitly marked as dev mode without live TMS key — never pretend TMS succeeded!
      tmsWriteResult = { ok: false, status: 'FAILED', error: 'TMS_API_KEY not configured' };
    }

    if (operationType === 'opt_out') {
      // Always honor STOP locally regardless of TMS connectivity!
      dbRun(
        `UPDATE customer_communication_preferences SET opted_out=1, opted_out_at=?, opt_out_reason='STOP', updated_at=? WHERE phone_hash=?`,
        [now, now, shipment.customer_phone_hash]
      );
      dbRun(`UPDATE shipments SET opted_out=1, ndr_status='OPTED_OUT', ai_agent_status='OPTED_OUT', updated_at=? WHERE id=?`, [now, shipment.id]);
      nextState = 'OPTED_OUT';
      nextAiStatus = 'OPTED_OUT';
      finalReplyText = result.reply_text;
    } else if (tmsWriteResult.ok) {
      nextState = 'RESOLVED';
      nextAiStatus = 'COMPLETED';
      finalReplyText = writeSuccessMessage({ action: operationType, payload, lang: langCode });
      if (didNotOrder) {
        dbRun(`UPDATE shipments SET ai_agent_status='ESCALATED', updated_at=? WHERE id=?`, [now, shipment.id]);
      }
    } else {
      // Do NOT mark action successful when TMS write-back is not confirmed!
      nextState = 'HUMAN_TAKEOVER';
      nextAiStatus = 'ESCALATED';
      finalReplyText = writePendingFailureMessage(langCode);
      dbRun(`UPDATE shipments SET ndr_status='HUMAN_TAKEOVER', ai_agent_status='ESCALATED', updated_at=? WHERE id=?`, [now, shipment.id]);
    }

    // Record recovery outcome row
    const resolutionSecs = Math.max(1, Math.floor((Date.now() - new Date(conv.created_at).getTime()) / 1000));
    dbRun(
      `INSERT INTO recovery_outcomes
       (id, shipment_id, conversation_id, awb, outcome_type, intent, language, extracted_data, requires_human, confirmed_by_tms, resolution_secs, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uid('out'),
        shipment.id,
        conv.id,
        shipment.awb,
        result.outcome || operationType.toUpperCase(),
        result.intent,
        langCode,
        toJson(result.extracted_data),
        result.requires_human || !tmsWriteResult.ok ? 1 : 0,
        tmsWriteResult.ok ? 1 : 0,
        resolutionSecs,
        tmsWriteResult.ok ? 'Confirmed by TMS' : `TMS status: ${tmsWriteResult.status}`,
        now,
        now,
      ]
    );
  } else if (result.handoff_reason) {
    nextState = 'HUMAN_TAKEOVER';
    nextAiStatus = 'ESCALATED';
    dbRun(`UPDATE shipments SET ndr_status='HUMAN_TAKEOVER', ai_agent_status='ESCALATED', updated_at=? WHERE id=?`, [now, shipment.id]);
    addTimelineEvent({
      shipmentId: shipment.id,
      awb: shipment.awb,
      eventType: 'HUMAN_ESCALATED',
      title: 'Escalated: pincode could not be verified with TMS',
      description: 'Address was not changed because the TMS serviceability check failed.',
      status: 'warning',
      actor: 'ai_agent',
    });
  } else if (result.intent === 'abuse') {
    nextState = 'HUMAN_TAKEOVER';
    nextAiStatus = 'ESCALATED';
    dbRun(`UPDATE shipments SET ndr_status='HUMAN_TAKEOVER', ai_agent_status='ESCALATED', updated_at=? WHERE id=?`, [now, shipment.id]);
    addTimelineEvent({
      shipmentId: shipment.id,
      awb: shipment.awb,
      eventType: 'HUMAN_ESCALATED',
      title: 'Escalated after abusive message',
      description: 'AI ended politely without arguing and made no TMS write-back.',
      status: 'danger',
      actor: 'ai_agent',
    });
  } else if (result.pending_confirmation) {
    nextState = 'AWAITING_CONFIRMATION';
    nextAiStatus = 'AWAITING_CONFIRMATION';
  }

  dbRun(
    `UPDATE conversations SET language=?, state=?, pending_confirmation=?, context_state=?, updated_at=? WHERE id=?`,
    [langCode, nextState, toJson(result.pending_confirmation), toJson(result.context_state), now, conversationId]
  );
  if (!conv.is_eval && nextState !== 'RESOLVED' && nextState !== 'OPTED_OUT') {
    dbRun(`UPDATE shipments SET language=?, ai_agent_status=?, updated_at=? WHERE id=?`, [langCode, nextAiStatus, now, shipment.id]);
  }

  if (finalReplyText) {
    const aiMsg = saveMessage({
      conversationId,
      sender: 'AI_AGENT',
      senderName: 'Dellivery Assistant',
      text: finalReplyText,
      language: langCode,
      intent: result.intent,
      structuredJson: {
        language: result.language,
        intent: result.intent,
        outcome: result.outcome,
        extracted_data: result.extracted_data,
        requires_human: result.requires_human,
        conversation_complete: result.conversation_complete,
        ai_mode: result.ai_mode,
        ...(tmsWriteResult ? { tms_status: tmsWriteResult.status, confirmed_by_tms: tmsWriteResult.ok } : {}),
      },
    });
    agentMessages.push(formatMessage(aiMsg));
  }

  const updatedConv = formatConversation(dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]));
  emitEvent('conversation:updated', {
    conversationId,
    awb: conv.awb,
    state: updatedConv.state,
    outcome: result.outcome,
    tmsWriteStatus: tmsWriteResult?.status || null,
  });

  return {
    conversation: updatedConv,
    customerMessage: formatMessage(customerMsg),
    agentMessages,
    structured: {
      language: result.language,
      intent: result.intent,
      outcome: result.outcome,
      extracted_data: result.extracted_data,
      requires_human: result.requires_human,
      conversation_complete: result.conversation_complete,
      ai_mode: result.ai_mode,
      tms_write: tmsWriteResult,
    },
  };
}

/**
 * Sends at most ONE reminder for non-responsive customers, then escalates to human ops!
 */
export function sendOneReminder(conversationId) {
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]);
  if (!conv) {
    const err = new Error('Conversation not found');
    err.status = 404;
    throw err;
  }
  const shipment = dbGet('SELECT * FROM shipments WHERE id = ?', [conv.shipment_id]);
  if (!shipment || shipment.opted_out || conv.state === 'OPTED_OUT') {
    const err = new Error('Cannot send reminder: customer opted out');
    err.status = 409;
    throw err;
  }
  if (!conv.ai_controlled || conv.state === 'HUMAN_TAKEOVER') {
    const err = new Error('Conversation is controlled by a human agent');
    err.status = 409;
    throw err;
  }

  const cfg = getBrandConfig(shipment.brand_id);
  const maxReminders = cfg.max_reminders ?? 1;
  const now = nowIso();

  if (conv.reminder_count >= maxReminders) {
    dbRun(`UPDATE conversations SET state='HUMAN_TAKEOVER', updated_at=? WHERE id=?`, [now, conversationId]);
    dbRun(`UPDATE shipments SET ndr_status='HUMAN_TAKEOVER', ai_agent_status='ESCALATED', updated_at=? WHERE id=?`, [now, shipment.id]);
    addTimelineEvent({
      shipmentId: shipment.id,
      awb: shipment.awb,
      eventType: 'NO_REPLY_ESCALATED',
      title: 'No reply after reminder — handed to ops',
      description: `Maximum ${maxReminders} automated reminder reached.`,
      status: 'warning',
      actor: 'ai_agent',
    });
    return { sent: false, escalated: true, reason: 'MAX_REMINDERS_REACHED' };
  }

  const text = reminderMessage({ brandName: shipment.brand_name, awb: shipment.awb, lang: conv.language });
  const msg = saveMessage({
    conversationId,
    sender: 'AI_AGENT',
    senderName: 'Dellivery Assistant',
    text,
    language: conv.language,
    intent: 'reminder',
    structuredJson: { reminder_no: conv.reminder_count + 1 },
    isReminder: true,
  });
  dbRun(`UPDATE conversations SET reminder_count=reminder_count+1, updated_at=? WHERE id=?`, [now, conversationId]);
  addTimelineEvent({
    shipmentId: shipment.id,
    awb: shipment.awb,
    eventType: 'REMINDER_SENT',
    title: 'Single automated reminder sent',
    description: `Reminder #${conv.reminder_count + 1} of ${maxReminders}`,
    status: 'info',
    actor: 'ai_agent',
  });

  emitEvent('conversation:reminder', { conversationId, awb: shipment.awb });
  return { sent: true, escalated: false, message: formatMessage(msg) };
}

export function takeoverConversation({ conversationId, user, reason = 'Manual operator takeover', internalNotes = null }) {
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]);
  if (!conv) {
    const err = new Error('Conversation not found');
    err.status = 404;
    throw err;
  }
  const now = nowIso();
  dbRun(`UPDATE conversations SET ai_controlled=0, state='HUMAN_TAKEOVER', updated_at=? WHERE id=?`, [now, conversationId]);
  dbRun(`UPDATE shipments SET ndr_status='HUMAN_TAKEOVER', ai_agent_status='PAUSED_HUMAN', updated_at=? WHERE id=?`, [now, conv.shipment_id]);
  dbRun(
    `INSERT INTO human_assignments (id, shipment_id, conversation_id, assigned_to_id, reason, internal_notes, status, assigned_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [uid('asn'), conv.shipment_id, conversationId, user.id, reason, internalNotes, now, now, now]
  );
  saveMessage({
    conversationId,
    sender: 'SYSTEM',
    senderName: 'System',
    text: `${user.name} took over this conversation. AI automation is paused.`,
  });
  addTimelineEvent({
    shipmentId: conv.shipment_id,
    awb: conv.awb,
    eventType: 'HUMAN_TAKEOVER',
    title: `Human takeover by ${user.name}`,
    description: reason,
    status: 'warning',
    actor: user.email,
  });
  addAuditLog({ userId: user.id, action: 'CONVERSATION_TAKEOVER', entityType: 'conversation', entityId: conversationId, details: { awb: conv.awb, reason } });
  emitEvent('conversation:takeover', { conversationId, awb: conv.awb, agentName: user.name });
  return formatConversation(dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]));
}

export function releaseConversation({ conversationId, user }) {
  const conv = dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]);
  if (!conv) {
    const err = new Error('Conversation not found');
    err.status = 404;
    throw err;
  }
  const now = nowIso();
  dbRun(`UPDATE conversations SET ai_controlled=1, state='ACTIVE', updated_at=? WHERE id=?`, [now, conversationId]);
  dbRun(`UPDATE shipments SET ai_agent_status='AWAITING_CUSTOMER', updated_at=? WHERE id=?`, [now, conv.shipment_id]);
  dbRun(`UPDATE human_assignments SET status='released', released_at=?, updated_at=? WHERE conversation_id=? AND status='active'`, [now, now, conversationId]);
  saveMessage({
    conversationId,
    sender: 'SYSTEM',
    senderName: 'System',
    text: `${user.name} released control back to AI Assistant.`,
  });
  addTimelineEvent({
    shipmentId: conv.shipment_id,
    awb: conv.awb,
    eventType: 'HUMAN_RELEASED',
    title: `Control released by ${user.name}`,
    description: 'AI recovery assistant resumed.',
    status: 'info',
    actor: user.email,
  });
  addAuditLog({ userId: user.id, action: 'CONVERSATION_RELEASE', entityType: 'conversation', entityId: conversationId, details: { awb: conv.awb } });
  emitEvent('conversation:released', { conversationId, awb: conv.awb });
  return formatConversation(dbGet('SELECT * FROM conversations WHERE id = ?', [conversationId]));
}

export function formatConversation(row) {
  if (!row) return null;
  return {
    ...row,
    ai_controlled: Boolean(row.ai_controlled),
    is_eval: Boolean(row.is_eval),
    pending_confirmation: parseJson(row.pending_confirmation, null),
    context_state: parseJson(row.context_state, {}),
  };
}

export function formatMessage(row) {
  if (!row) return null;
  return {
    ...row,
    structured_json: parseJson(row.structured_json, null),
    is_reminder: Boolean(row.is_reminder),
  };
}

// Ephemeral in-memory map for eval session API keys (never written to DB!)
const evalApiKeyCache = new Map();
