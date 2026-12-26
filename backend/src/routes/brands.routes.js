import { Router } from 'express';
import { addAuditLog, dbAll, dbGet, dbRun, nowIso, parseJson, toJson, uid } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function formatBrand(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    logo_url: row.logo_url,
    is_active: Boolean(row.is_active),
    shipment_count: row.shipment_count || 0,
    rescued_count: row.rescued_count || 0,
    config: {
      communication_tone: row.communication_tone || 'polite_concise',
      allowed_recovery_actions: parseJson(row.allowed_recovery_actions, ['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out']),
      supported_languages: parseJson(row.supported_languages, ['en', 'hi', 'hinglish', 'ta']),
      max_reminders: row.max_reminders ?? 1,
      reminder_delay_minutes: row.reminder_delay_minutes ?? 60,
      rto_cost_per_shipment: row.rto_cost_per_shipment ?? 175,
      serviceable_pincodes: parseJson(row.serviceable_pincodes, null),
      escalation_threshold_mins: row.escalation_threshold_mins ?? 120,
      auto_start_ai: Boolean(row.auto_start_ai ?? 1),
    },
  };
}

router.get('/', (_req, res) => {
  const rows = dbAll(
    `SELECT b.*, bc.communication_tone, bc.allowed_recovery_actions, bc.supported_languages,
            bc.max_reminders, bc.reminder_delay_minutes, bc.rto_cost_per_shipment,
            bc.serviceable_pincodes, bc.escalation_threshold_mins, bc.auto_start_ai,
            (SELECT COUNT(*) FROM shipments s WHERE s.brand_id = b.id) AS shipment_count,
            (SELECT COUNT(*) FROM shipments s WHERE s.brand_id = b.id AND s.ndr_status IN ('RESCHEDULED','RESOLVED')) AS rescued_count
     FROM brands b
     LEFT JOIN brand_configurations bc ON bc.brand_id = b.id
     ORDER BY b.name ASC`
  );
  res.json({ data: rows.map(formatBrand) });
});

router.post('/', requireRole('ADMIN', 'OPS_MANAGER'), (req, res) => {
  const { name, logo_url = null, config = {} } = req.body || {};
  if (!name || String(name).trim().length < 2) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Brand name is required' } });
  }
  const cleanName = String(name).trim();
  const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const existing = dbGet('SELECT id FROM brands WHERE name = ? OR slug = ?', [cleanName, slug]);
  if (existing) {
    return res.status(409).json({ error: { code: 'BRAND_EXISTS', message: 'Brand already exists' } });
  }

  const now = nowIso();
  const id = uid('brd');
  dbRun('INSERT INTO brands (id, name, slug, logo_url, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)', [id, cleanName, slug, logo_url, now, now]);
  dbRun(
    `INSERT INTO brand_configurations
     (id, brand_id, communication_tone, allowed_recovery_actions, supported_languages, max_reminders, reminder_delay_minutes, rto_cost_per_shipment, serviceable_pincodes, escalation_threshold_mins, auto_start_ai, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uid('bcfg'),
      id,
      config.communication_tone || 'polite_concise',
      toJson(config.allowed_recovery_actions || ['reattempt', 'address_update', 'landmark_update', 'prepaid', 'rto', 'opt_out', 'human_takeover']),
      toJson(config.supported_languages || ['en', 'hi', 'hinglish', 'ta']),
      Math.min(2, Math.max(0, Number(config.max_reminders ?? 1))),
      Number(config.reminder_delay_minutes ?? 60),
      Math.max(50, Math.min(1000, Number(config.rto_cost_per_shipment ?? 175))),
      config.serviceable_pincodes ? toJson(config.serviceable_pincodes) : null,
      Number(config.escalation_threshold_mins ?? 120),
      config.auto_start_ai === false ? 0 : 1,
      now,
      now,
    ]
  );

  addAuditLog({ userId: req.user.id, action: 'BRAND_CREATED', entityType: 'brand', entityId: id, details: { name: cleanName } });
  const row = dbGet(
    `SELECT b.*, bc.communication_tone, bc.allowed_recovery_actions, bc.supported_languages,
            bc.max_reminders, bc.reminder_delay_minutes, bc.rto_cost_per_shipment,
            bc.serviceable_pincodes, bc.escalation_threshold_mins, bc.auto_start_ai
     FROM brands b LEFT JOIN brand_configurations bc ON bc.brand_id = b.id WHERE b.id = ?`,
    [id]
  );
  res.status(201).json({ brand: formatBrand(row) });
});

router.put('/:id', requireRole('ADMIN', 'OPS_MANAGER'), (req, res) => {
  const brand = dbGet('SELECT * FROM brands WHERE id = ?', [req.params.id]);
  if (!brand) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Brand not found' } });

  const { name, logo_url, is_active, config = {} } = req.body || {};
  const now = nowIso();
  if (name || logo_url !== undefined || is_active !== undefined) {
    dbRun(
      `UPDATE brands SET name = COALESCE(?, name), logo_url = COALESCE(?, logo_url), is_active = COALESCE(?, is_active), updated_at = ? WHERE id = ?`,
      [name ? String(name).trim() : null, logo_url ?? null, is_active === undefined ? null : is_active ? 1 : 0, now, brand.id]
    );
  }

  const existingCfg = dbGet('SELECT * FROM brand_configurations WHERE brand_id = ?', [brand.id]);
  if (existingCfg) {
    dbRun(
      `UPDATE brand_configurations SET
         communication_tone = COALESCE(?, communication_tone),
         allowed_recovery_actions = COALESCE(?, allowed_recovery_actions),
         supported_languages = COALESCE(?, supported_languages),
         max_reminders = COALESCE(?, max_reminders),
         reminder_delay_minutes = COALESCE(?, reminder_delay_minutes),
         rto_cost_per_shipment = COALESCE(?, rto_cost_per_shipment),
         serviceable_pincodes = COALESCE(?, serviceable_pincodes),
         escalation_threshold_mins = COALESCE(?, escalation_threshold_mins),
         auto_start_ai = COALESCE(?, auto_start_ai),
         updated_at = ?
       WHERE brand_id = ?`,
      [
        config.communication_tone || null,
        config.allowed_recovery_actions ? toJson(config.allowed_recovery_actions) : null,
        config.supported_languages ? toJson(config.supported_languages) : null,
        config.max_reminders !== undefined ? Math.min(2, Math.max(0, Number(config.max_reminders))) : null,
        config.reminder_delay_minutes !== undefined ? Number(config.reminder_delay_minutes) : null,
        config.rto_cost_per_shipment !== undefined ? Number(config.rto_cost_per_shipment) : null,
        config.serviceable_pincodes !== undefined ? toJson(config.serviceable_pincodes) : null,
        config.escalation_threshold_mins !== undefined ? Number(config.escalation_threshold_mins) : null,
        config.auto_start_ai !== undefined ? (config.auto_start_ai ? 1 : 0) : null,
        now,
        brand.id,
      ]
    );
  }

  addAuditLog({ userId: req.user.id, action: 'BRAND_UPDATED', entityType: 'brand', entityId: brand.id, details: { config } });
  const row = dbGet(
    `SELECT b.*, bc.communication_tone, bc.allowed_recovery_actions, bc.supported_languages,
            bc.max_reminders, bc.reminder_delay_minutes, bc.rto_cost_per_shipment,
            bc.serviceable_pincodes, bc.escalation_threshold_mins, bc.auto_start_ai,
            (SELECT COUNT(*) FROM shipments s WHERE s.brand_id = b.id) AS shipment_count,
            (SELECT COUNT(*) FROM shipments s WHERE s.brand_id = b.id AND s.ndr_status IN ('RESCHEDULED','RESOLVED')) AS rescued_count
     FROM brands b LEFT JOIN brand_configurations bc ON bc.brand_id = b.id WHERE b.id = ?`,
    [brand.id]
  );
  res.json({ brand: formatBrand(row) });
});

export default router;
