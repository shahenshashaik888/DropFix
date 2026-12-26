import fs from 'node:fs';
import crypto from 'node:crypto';
import { addTimelineEvent, dbGet, dbRun, dbTransaction, nowIso, reasonLabelFromCode, toJson, uid } from '../config/db.js';
import { hashPhone, maskPhone } from '../utils/pii.js';
import { env } from '../config/env.js';

function slugify(name) {
  return String(name || 'brand')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'brand';
}

const DEFAULT_ACTIONS = ['reattempt', 'address_update', 'landmark_update', 'prepaid', 'rto', 'opt_out', 'human_takeover'];
const DEFAULT_LANGUAGES = ['en', 'hi', 'hinglish', 'ta'];

const BRAND_TONE_PRESETS = {
  'The Souled Store': 'friendly_casual',
  'Bewakoof': 'friendly_casual',
  'Snitch': 'modern_concise',
  'boAt': 'energetic_helpful',
  'Wakefit': 'warm_reassuring',
  'Plum': 'warm_polite',
  'Sugar Cosmetics': 'warm_polite',
  'Mamaearth': 'warm_reassuring',
  'Lenskart Lite': 'professional_concise',
  'Bombay Shaving Co': 'polite_concise',
};

export function ensureBrand(brandName) {
  const clean = String(brandName || 'Unknown Brand').trim();
  let existing = dbGet('SELECT * FROM brands WHERE name = ?', [clean]);
  if (existing) return existing;

  const now = nowIso();
  const brandId = uid('brd');
  const slug = slugify(clean);
  dbRun(
    `INSERT OR IGNORE INTO brands (id, name, slug, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`,
    [brandId, clean, slug, now, now]
  );
  existing = dbGet('SELECT * FROM brands WHERE name = ?', [clean]);

  const existingCfg = dbGet('SELECT id FROM brand_configurations WHERE brand_id = ?', [existing.id]);
  if (!existingCfg) {
    dbRun(
      `INSERT INTO brand_configurations
       (id, brand_id, communication_tone, allowed_recovery_actions, supported_languages, max_reminders, reminder_delay_minutes, rto_cost_per_shipment, escalation_threshold_mins, auto_start_ai, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 60, ?, 120, 1, ?, ?)`,
      [
        uid('bcfg'),
        existing.id,
        BRAND_TONE_PRESETS[clean] || 'polite_concise',
        toJson(DEFAULT_ACTIONS),
        toJson(DEFAULT_LANGUAGES),
        env.DEFAULT_RTO_COST_INR,
        now,
        now,
      ]
    );
  }
  return existing;
}

export function validateNdrRecord(record) {
  const errors = [];
  if (!record || typeof record !== 'object') return ['Record must be an object'];
  if (!record.awb || String(record.awb).trim().length < 5) errors.push('Missing or invalid awb');
  if (!record.reason_code) errors.push('Missing reason_code');
  if (!record.customer?.phone && !record.customer_phone) errors.push('Missing customer phone');
  if (!record.address?.pincode && !record.pincode) errors.push('Missing pincode');
  return errors;
}

export function upsertNdrEventRecord(record, { defaultStatus = 'PENDING', preserveSource = true, source = 'file_import' } = {}) {
  const errors = validateNdrRecord(record);
  if (errors.length > 0) {
    return { status: 'rejected', errors };
  }

  const now = nowIso();
  const awb = String(record.awb).trim();
  const ndrExternalId = String(record.ndr_id || `NDR_${awb}_${record.attempt_no || 1}`).trim();
  const existingNdr = dbGet('SELECT id FROM ndr_events WHERE ndr_external_id = ?', [ndrExternalId]);
  const existingShipment = dbGet('SELECT id FROM shipments WHERE awb = ?', [awb]);

  if (existingNdr && existingShipment) {
    return { status: 'duplicate', awb, ndrExternalId };
  }

  const brand = ensureBrand(record.brand || 'Unknown Brand');
  const customerName = record.customer?.name || record.customer_name || 'Customer';
  const customerPhone = String(record.customer?.phone || record.customer_phone || '').replace(/\D/g, '');
  // The TMS sandbox's POST /v1/sandbox/ndr gives every created NDR the same template customer phone.
  // For demo-created sandbox cases only, key the opt-out identity by phone + AWB so one simulated STOP
  // does not silence every other demo case. Real NDRs (sync/webhook/file) keep phone-level opt-out.
  const phoneHash = source === 'tms_sandbox_demo'
      ? crypto.createHash('sha256').update(`dlv_phone_demo:${customerPhone}#${awb}`).digest('hex')
      : hashPhone(customerPhone);
  const addressLine1 = record.address?.line1 || record.address_line1 || '';
  const city = record.address?.city || record.city || '';
  const pincode = String(record.address?.pincode || record.pincode || '').trim();
  const lang = record.customer?.preferred_language || record.language || 'en';
  const attemptedAt = record.attempted_at || now;
  const orderId = record.order_id || `ORD-${awb.slice(-6)}`;

  let shipmentId = existingShipment?.id;
  if (!shipmentId) {
    shipmentId = uid('shp');
    dbRun(
      `INSERT INTO shipments (
        id, awb, order_id, brand_id, brand_name, customer_name, customer_phone, customer_phone_hash,
        address_line1, landmark, city, pincode, payment_mode, cod_amount, items_json, language,
        ndr_status, ai_agent_status, tms_status, opted_out, source_data, source, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IDLE', 'NDR', 0, ?, ?, ?, ?)`,
      [
        shipmentId,
        awb,
        orderId,
        brand.id,
        brand.name,
        customerName,
        customerPhone,
        phoneHash,
        addressLine1,
        record.address?.landmark || null,
        city,
        pincode,
        String(record.payment_mode || 'COD').toUpperCase(),
        Number(record.cod_amount || 0),
        toJson(record.items || []),
        lang,
        defaultStatus,
        preserveSource ? toJson(record) : null,
        source,
        attemptedAt,
        now,
      ]
    );

    // Ensure communication preferences entry exists
    dbRun(
      `INSERT OR IGNORE INTO customer_communication_preferences
       (id, phone_hash, masked_phone, opted_out, preferred_lang, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, ?)`,
      [uid('pref'), phoneHash, maskPhone(customerPhone), lang, now, now]
    );

    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'NDR_RECEIVED',
      title: `NDR event received (${reasonLabelFromCode(record.reason_code)})`,
      description: record.courier_remark || `Attempt #${record.attempt_no || 1} failed`,
      status: 'warning',
      actor: 'tms',
      metadata: { reasonCode: record.reason_code, attemptNo: record.attempt_no || 1 },
      occurredAt: attemptedAt,
    });
  }

  if (!existingNdr) {
    dbRun(
      `INSERT INTO ndr_events (
        id, ndr_external_id, shipment_id, awb, reason_code, reason_label, courier_remark, attempt_no, attempted_at, status, raw_payload, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      [
        uid('ndr'),
        ndrExternalId,
        shipmentId,
        awb,
        record.reason_code,
        reasonLabelFromCode(record.reason_code),
        record.courier_remark || null,
        Number(record.attempt_no || 1),
        attemptedAt,
        preserveSource ? toJson(record) : null,
        now,
        now,
      ]
    );
  }

  return { status: 'imported', awb, ndrExternalId, shipmentId, brandId: brand.id, attemptedAt, isNewShipment: !existingShipment };
}

export function importNdrJsonlFile(filePath, sourceName = 'ndr_events.jsonl') {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  let imported = 0;
  let duplicates = 0;
  let rejected = 0;
  const rejectedSamples = [];

  dbTransaction(() => {
    lines.forEach((line, idx) => {
      try {
        const rec = JSON.parse(line);
        const res = upsertNdrEventRecord(rec);
        if (res.status === 'imported') imported++;
        else if (res.status === 'duplicate') duplicates++;
        else {
          rejected++;
          if (rejectedSamples.length < 10) rejectedSamples.push({ line: idx + 1, errors: res.errors });
        }
      } catch (err) {
        rejected++;
        if (rejectedSamples.length < 10) rejectedSamples.push({ line: idx + 1, errors: [err.message] });
      }
    });

    dbRun(
      `INSERT INTO import_batches (id, source_name, total_records, imported_count, duplicate_count, rejected_count, rejected_samples, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid('imp'), sourceName, lines.length, imported, duplicates, rejected, toJson(rejectedSamples), nowIso()]
    );
  });

  return { sourceName, total: lines.length, imported, duplicates, rejected, rejectedSamples };
}
