import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env, ROOT_DIR } from './env.js';

let _db = null;

export function uid(prefix = '') {
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  return prefix ? `${prefix}_${id}` : id;
}

export function nowIso() {
  return new Date().toISOString();
}

export function parseJson(val, fallback = null) {
  if (val == null) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

export function toJson(val) {
  if (val == null) return null;
  return typeof val === 'string' ? val : JSON.stringify(val);
}

// The only database engine this backend actually runs on is SQLite (Node's built-in node:sqlite).
// prisma/schema.prisma is documentation only and is not used at runtime. Refuse any other URL loudly
// instead of silently falling back to a throwaway local file.
function resolveSqlitePath() {
  const url = env.DATABASE_URL || 'file:./data/dellivery.db';
  if (!url.startsWith('file:')) {
    throw new Error(
      `Unsupported DATABASE_URL "${url.split(':')[0]}:…". This backend runs on SQLite only; use DATABASE_URL=file:/absolute/path/dellivery.db (on a persistent volume in production).`
    );
  }
  const raw = url.slice(5);
  return path.isAbsolute(raw) ? raw : path.resolve(ROOT_DIR, raw);
}

export function getDatabaseInfo() {
  return { engine: 'SQLite', driver: 'node:sqlite', path: resolveSqlitePath() };
}

const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'SUPPORT_AGENT',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS brand_configurations (
  id TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL UNIQUE,
  communication_tone TEXT NOT NULL DEFAULT 'polite_concise',
  allowed_recovery_actions TEXT NOT NULL,
  supported_languages TEXT NOT NULL,
  max_reminders INTEGER NOT NULL DEFAULT 1,
  reminder_delay_minutes INTEGER NOT NULL DEFAULT 60,
  rto_cost_per_shipment INTEGER NOT NULL DEFAULT 175,
  serviceable_pincodes TEXT,
  escalation_threshold_mins INTEGER NOT NULL DEFAULT 120,
  auto_start_ai INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  awb TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  brand_id TEXT NOT NULL,
  brand_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_phone_hash TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  landmark TEXT,
  city TEXT NOT NULL,
  pincode TEXT NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'COD',
  cod_amount REAL NOT NULL DEFAULT 0,
  items_json TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  ndr_status TEXT NOT NULL DEFAULT 'PENDING',
  ai_agent_status TEXT NOT NULL DEFAULT 'IDLE',
  tms_status TEXT NOT NULL DEFAULT 'NDR',
  next_attempt_date TEXT,
  next_attempt_slot TEXT,
  opted_out INTEGER NOT NULL DEFAULT 0,
  last_contacted_at TEXT,
  resolved_at TEXT,
  source_data TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (brand_id) REFERENCES brands(id)
);
CREATE INDEX IF NOT EXISTS idx_shipments_brand_id ON shipments(brand_id);
CREATE INDEX IF NOT EXISTS idx_shipments_ndr_status ON shipments(ndr_status);
CREATE INDEX IF NOT EXISTS idx_shipments_pincode ON shipments(pincode);
CREATE INDEX IF NOT EXISTS idx_shipments_phone_hash ON shipments(customer_phone_hash);
CREATE INDEX IF NOT EXISTS idx_shipments_created_at ON shipments(created_at);

CREATE TABLE IF NOT EXISTS ndr_events (
  id TEXT PRIMARY KEY,
  ndr_external_id TEXT NOT NULL UNIQUE,
  shipment_id TEXT NOT NULL,
  awb TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  reason_label TEXT NOT NULL,
  courier_remark TEXT,
  attempt_no INTEGER NOT NULL DEFAULT 1,
  attempted_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  raw_payload TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ndr_events_awb ON ndr_events(awb);
CREATE INDEX IF NOT EXISTS idx_ndr_events_reason_code ON ndr_events(reason_code);
CREATE INDEX IF NOT EXISTS idx_ndr_events_attempted_at ON ndr_events(attempted_at);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  awb TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp_web',
  language TEXT NOT NULL DEFAULT 'en',
  state TEXT NOT NULL DEFAULT 'OPEN',
  ai_controlled INTEGER NOT NULL DEFAULT 1,
  reminder_count INTEGER NOT NULL DEFAULT 0,
  last_message_at TEXT,
  pending_confirmation TEXT,
  context_state TEXT,
  is_eval INTEGER NOT NULL DEFAULT 0,
  tms_api_key_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_conversations_awb ON conversations(awb);
CREATE INDEX IF NOT EXISTS idx_conversations_state ON conversations(state);
CREATE INDEX IF NOT EXISTS idx_conversations_is_eval ON conversations(is_eval);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender TEXT NOT NULL,
  sender_name TEXT,
  text TEXT NOT NULL,
  language TEXT,
  intent TEXT,
  structured_json TEXT,
  masked_text TEXT,
  is_reminder INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS recovery_outcomes (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  conversation_id TEXT,
  awb TEXT NOT NULL,
  outcome_type TEXT NOT NULL,
  intent TEXT,
  language TEXT,
  extracted_data TEXT,
  requires_human INTEGER NOT NULL DEFAULT 0,
  confirmed_by_tms INTEGER NOT NULL DEFAULT 0,
  resolution_secs INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id)
);
CREATE INDEX IF NOT EXISTS idx_outcomes_awb ON recovery_outcomes(awb);
CREATE INDEX IF NOT EXISTS idx_outcomes_type ON recovery_outcomes(outcome_type);

CREATE TABLE IF NOT EXISTS tms_write_operations (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  awb TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  request_payload TEXT NOT NULL,
  response_payload TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_http_status INTEGER,
  last_error TEXT,
  reconciled_at TEXT,
  confirmed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tms_ops_awb ON tms_write_operations(awb);
CREATE INDEX IF NOT EXISTS idx_tms_ops_status ON tms_write_operations(status);

CREATE TABLE IF NOT EXISTS shipment_timeline_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  awb TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'info',
  actor TEXT NOT NULL DEFAULT 'system',
  metadata TEXT,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_timeline_awb_occurred ON shipment_timeline_events(awb, occurred_at);

CREATE TABLE IF NOT EXISTS human_assignments (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  conversation_id TEXT,
  assigned_to_id TEXT NOT NULL,
  reason TEXT,
  internal_notes TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  assigned_at TEXT NOT NULL,
  released_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id),
  FOREIGN KEY (assigned_to_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_assignments_user_status ON human_assignments(assigned_to_id, status);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details_json TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS customer_communication_preferences (
  id TEXT PRIMARY KEY,
  phone_hash TEXT NOT NULL UNIQUE,
  masked_phone TEXT NOT NULL,
  opted_out INTEGER NOT NULL DEFAULT 0,
  opted_out_at TEXT,
  opt_out_reason TEXT,
  preferred_lang TEXT,
  last_channel TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS demo_runs (
  id TEXT PRIMARY KEY,
  started_by TEXT,
  status TEXT NOT NULL DEFAULT 'RUNNING',
  total_cases INTEGER NOT NULL DEFAULT 0,
  completed_cases INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS demo_cases (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  scenario TEXT NOT NULL,
  label TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  language TEXT NOT NULL,
  awb TEXT,
  shipment_id TEXT,
  conversation_id TEXT,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  expected TEXT,
  observed TEXT,
  error TEXT,
  steps_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES demo_runs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_demo_cases_run ON demo_cases(run_id, seq);

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  source_name TEXT NOT NULL,
  total_records INTEGER NOT NULL DEFAULT 0,
  imported_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0,
  rejected_samples TEXT,
  created_at TEXT NOT NULL
);
`;

export function getDb() {
  if (_db) return _db;
  const dbPath = resolveSqlitePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  _db = new DatabaseSync(dbPath);
  _db.exec(SCHEMA_SQL);
  runMigrations(_db);
  return _db;
}

// Additive, idempotent column migrations for databases created by earlier versions.
function runMigrations(db) {
  const cols = db.prepare('PRAGMA table_info(shipments)').all().map((c) => c.name);
  if (!cols.includes('source')) {
    // file_import | tms_sync | tms_webhook | tms_sandbox_demo | tms_live_lookup
    db.exec("ALTER TABLE shipments ADD COLUMN source TEXT NOT NULL DEFAULT 'file_import'");
  }
}

export function closeDb() {
  if (_db) {
    try {
      _db.close();
    } catch {}
    _db = null;
  }
}

export function initDbWithPath(customPath) {
  closeDb();
  fs.mkdirSync(path.dirname(customPath), { recursive: true });
  _db = new DatabaseSync(customPath);
  _db.exec(SCHEMA_SQL);
  runMigrations(_db);
  return _db;
}

export function dbAll(sql, params = []) {
  return getDb().prepare(sql).all(...params);
}

export function dbGet(sql, params = []) {
  return getDb().prepare(sql).get(...params) || null;
}

export function dbRun(sql, params = []) {
  return getDb().prepare(sql).run(...params);
}

export function dbTransaction(fn) {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function addTimelineEvent({ shipmentId, awb, eventType, title, description = null, status = 'info', actor = 'system', metadata = null, occurredAt = null }) {
  const now = nowIso();
  const id = uid('tl');
  dbRun(
    `INSERT INTO shipment_timeline_events (id, shipment_id, awb, event_type, title, description, status, actor, metadata, occurred_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, shipmentId, awb, eventType, title, description, status, actor, toJson(metadata), occurredAt || now, now]
  );
  return id;
}

export function addAuditLog({ userId = null, action, entityType, entityId = null, details = null, ipAddress = null }) {
  const id = uid('aud');
  dbRun(
    `INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details_json, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, action, entityType, entityId, toJson(details), ipAddress, nowIso()]
  );
  return id;
}

export function reasonLabelFromCode(code) {
  const map = {
    CUSTOMER_NOT_REACHABLE: 'Customer Unreachable',
    ADDRESS_ISSUE: 'Wrong Address',
    FUTURE_DELIVERY_REQUESTED: 'Customer Not Available',
    CUSTOMER_REFUSED: 'Customer Refused',
    COD_NOT_READY: 'COD Not Ready',
    CUSTOMER_DID_NOT_ORDER: 'Customer Did Not Order',
  };
  return map[code] || 'Other';
}
