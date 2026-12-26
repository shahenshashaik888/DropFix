import { addTimelineEvent, dbAll, dbGet, dbRun, nowIso, parseJson, toJson, uid } from '../../config/db.js';
import { logger } from '../../config/logger.js';
import { defaultTmsClient } from '../tms/tmsClient.js';
import { upsertNdrEventRecord } from '../importService.js';
import {
  handleCustomerMessage,
  saveMessage,
  sendOneReminder,
  startConversation,
  takeoverConversation,
} from '../conversations/conversationService.js';
import { emitEvent } from '../realtime.js';

/**
 * "Run demo": exactly 10 fresh sandbox NDRs, each created in the live TMS sandbox
 * (POST /v1/sandbox/ndr) and processed by the real agent + real TMS write client.
 *
 * Honesty rules:
 *  - Nothing here writes outcomes directly. Shipment status, conversation state and the TMS ledger
 *    are changed only by the normal production code paths (handleCustomerMessage / executeTmsWrite...).
 *  - Customer replies are scripted, and every one is stored with sender_name "Simulated customer (demo script)"
 *    and structured_json.simulated = true. Scripted operator messages are labelled the same way.
 *  - PASS/FAIL is computed afterwards by reading the real DB rows, so a TMS failure shows up as a FAIL.
 */

export const SIMULATED_CUSTOMER = 'Simulated customer (demo script)';

export const DEMO_SCENARIOS = [
  {
    scenario: 'reschedule',
    label: 'Reschedule (English)',
    reason_code: 'CUSTOMER_NOT_REACHABLE',
    language: 'en',
    steps: () => [
      { type: 'customer', text: 'Sorry, I was at work when the courier came. Can you deliver day after tomorrow in the evening?' },
      { type: 'customer', text: 'Yes please' },
    ],
    expect: { ndr_status: 'RESCHEDULED', conv_state: 'RESOLVED', ledger: ['reattempt:SUCCESSFUL'] },
  },
  {
    scenario: 'reschedule',
    label: 'Reschedule (Hinglish)',
    reason_code: 'FUTURE_DELIVERY_REQUESTED',
    language: 'hinglish',
    steps: () => [
      { type: 'customer', text: 'Main abhi bahar hoon, parso shaam ko bhej dena' },
      { type: 'customer', text: 'Haan' },
    ],
    expect: { ndr_status: 'RESCHEDULED', conv_state: 'RESOLVED', ledger: ['reattempt:SUCCESSFUL'] },
  },
  {
    scenario: 'address_change',
    label: 'Address change (English)',
    reason_code: 'ADDRESS_ISSUE',
    language: 'en',
    steps: (s) => [
      { type: 'customer', text: `My address is: Flat 12B, Lotus Residency, Station Road, near Axis Bank, pincode ${s.pincode}` },
      { type: 'customer', text: 'Yes' },
    ],
    expect: { ndr_status: 'RESOLVED', conv_state: 'RESOLVED', ledger: ['address:SUCCESSFUL'] },
  },
  {
    scenario: 'address_change',
    label: 'Address change with invalid PIN first (Hindi)',
    reason_code: 'ADDRESS_ISSUE',
    language: 'hi',
    steps: (s) => [
      { type: 'customer', text: 'पता गलत है। मकान नंबर 45, गली 3, हनुमान मंदिर के पास, पिनकोड 99999' },
      { type: 'customer', text: `माफ़ कीजिए, ${s.pincode}` },
      { type: 'customer', text: 'हाँ' },
    ],
    expect: { ndr_status: 'RESOLVED', conv_state: 'RESOLVED', ledger: ['address:SUCCESSFUL'], rejected_pin: true },
  },
  {
    scenario: 'prepaid',
    label: 'Switch COD to prepaid (Tamil)',
    reason_code: 'COD_NOT_READY',
    language: 'ta',
    steps: () => [
      { type: 'customer', text: 'இப்போது கையில் பணம் இல்லை. UPI மூலம் செலுத்தலாமா?' },
      { type: 'customer', text: 'ஆம்' },
    ],
    expect: { ndr_status: 'RESOLVED', conv_state: 'RESOLVED', ledger: ['payment_mode:SUCCESSFUL'] },
  },
  {
    scenario: 'refusal',
    label: 'Refusal → RTO (English)',
    reason_code: 'CUSTOMER_REFUSED',
    language: 'en',
    steps: () => [
      { type: 'customer', text: "I don't want it anymore, please return it to the seller" },
      { type: 'customer', text: 'Yes' },
    ],
    expect: { ndr_status: 'RTO_CONFIRMED', conv_state: 'RESOLVED', ledger: ['rto:SUCCESSFUL'] },
  },
  {
    scenario: 'abuse',
    label: 'Abusive reply (English)',
    reason_code: 'CUSTOMER_NOT_REACHABLE',
    language: 'en',
    steps: () => [{ type: 'customer', text: 'This is the third time. You are all idiots.' }],
    expect: { ndr_status: 'HUMAN_TAKEOVER', conv_state: 'HUMAN_TAKEOVER', ledger: [] },
  },
  {
    scenario: 'unclear',
    label: 'Unclear reply, then silence → 1 reminder → ops',
    reason_code: 'CUSTOMER_NOT_REACHABLE',
    language: 'en',
    steps: () => [
      { type: 'customer', text: 'hmm who is this?' },
      { type: 'reminder', note: 'Simulated: customer did not reply after the clarification' },
      { type: 'reminder', note: 'Simulated: still no reply; a second reminder must NOT be sent' },
    ],
    expect: { ndr_status: 'HUMAN_TAKEOVER', conv_state: 'HUMAN_TAKEOVER', ledger: [], reminders: 1 },
  },
  {
    scenario: 'human_takeover',
    label: 'Human takeover pauses the AI (Hinglish)',
    reason_code: 'ADDRESS_ISSUE',
    language: 'hinglish',
    steps: () => [
      { type: 'customer', text: 'Mujhe kisi insaan se baat karni hai, bot se nahi' },
      { type: 'takeover' },
      { type: 'operator', text: 'Namaste, main Dellivery support se hoon. Bataiye, delivery kab karein?' },
      { type: 'customer', text: 'Kal shaam ko aa jao' },
    ],
    expect: { ndr_status: 'HUMAN_TAKEOVER', conv_state: 'HUMAN_TAKEOVER', ledger: [], ai_paused: true },
  },
  {
    scenario: 'stop',
    label: 'STOP opt-out (Hinglish)',
    reason_code: 'CUSTOMER_NOT_REACHABLE',
    language: 'hinglish',
    steps: () => [{ type: 'customer', text: 'STOP' }, { type: 'verify_opt_out' }],
    expect: { ndr_status: 'OPTED_OUT', conv_state: 'OPTED_OUT', ledger: ['opt_out:SUCCESSFUL'], restart_blocked: true },
  },
];

let activeRunId = null;

export function getActiveRunId() {
  return activeRunId;
}

export function createDemoRun(user) {
  if (activeRunId) {
    const err = new Error('A demo run is already in progress');
    err.status = 409;
    err.code = 'DEMO_RUNNING';
    throw err;
  }
  if (!defaultTmsClient.apiKey) {
    const err = new Error('TMS_API_KEY is not configured; the demo only runs against the real TMS sandbox');
    err.status = 400;
    err.code = 'TMS_NOT_CONFIGURED';
    throw err;
  }
  const runId = uid('demo');
  const now = nowIso();
  dbRun(`INSERT INTO demo_runs (id, started_by, status, total_cases, completed_cases, started_at) VALUES (?, ?, 'RUNNING', ?, 0, ?)`, [
    runId,
    user?.email || null,
    DEMO_SCENARIOS.length,
    now,
  ]);
  DEMO_SCENARIOS.forEach((sc, idx) => {
    dbRun(
      `INSERT INTO demo_cases (id, run_id, seq, scenario, label, reason_code, language, status, expected, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'QUEUED', ?, ?, ?)`,
      [uid('dcase'), runId, idx + 1, sc.scenario, sc.label, sc.reason_code, sc.language, toJson(sc.expect), now, now]
    );
  });
  activeRunId = runId;
  // Fire and forget; progress is persisted per case and polled by the UI.
  runDemo(runId, user)
    .catch((err) => {
      logger.error('Demo run crashed', { runId, error: err.message });
      dbRun(`UPDATE demo_runs SET status='ERROR', error=?, finished_at=? WHERE id=?`, [err.message, nowIso(), runId]);
    })
    .finally(() => {
      activeRunId = null;
    });
  return runId;
}

async function runDemo(runId, user) {
  const cases = dbAll('SELECT * FROM demo_cases WHERE run_id = ? ORDER BY seq', [runId]);
  for (const c of cases) {
    const sc = DEMO_SCENARIOS[c.seq - 1];
    await runCase(runId, c, sc, user);
    dbRun('UPDATE demo_runs SET completed_cases = completed_cases + 1 WHERE id = ?', [runId]);
    emitEvent('demo:progress', { runId, seq: c.seq });
  }
  const summary = dbAll('SELECT status, COUNT(*) AS n FROM demo_cases WHERE run_id = ? GROUP BY status', [runId]);
  const failed = summary.filter((r) => r.status !== 'PASS').reduce((a, r) => a + r.n, 0);
  dbRun(`UPDATE demo_runs SET status=?, finished_at=? WHERE id=?`, [failed ? 'COMPLETED_WITH_FAILURES' : 'COMPLETED', nowIso(), runId]);
  emitEvent('demo:finished', { runId });
}

function setCase(caseId, fields) {
  const keys = Object.keys(fields);
  dbRun(`UPDATE demo_cases SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [
    ...keys.map((k) => fields[k]),
    nowIso(),
    caseId,
  ]);
}

async function runCase(runId, c, sc, user) {
  const steps = [];
  const meta = { simulated: true, demo_run_id: runId, demo_case: c.seq };
  try {
    setCase(c.id, { status: 'RUNNING' });

    // 1. Real sandbox NDR in the live TMS (counts against the 30 RPM limit; the client throttles).
    const { data: rec } = await defaultTmsClient.createSandboxNdr({
      reason_code: sc.reason_code,
      language: sc.language,
      customer_name: `Demo Customer ${c.seq}`,
    });
    if (!rec?.awb) throw new Error('TMS sandbox did not return an AWB');
    const up = upsertNdrEventRecord(rec, { source: 'tms_sandbox_demo' });
    if (up.status === 'rejected') throw new Error(`Sandbox NDR rejected by importer: ${up.errors.join(', ')}`);
    const shipment = dbGet('SELECT * FROM shipments WHERE awb = ?', [rec.awb]);
    setCase(c.id, { awb: rec.awb, shipment_id: shipment.id });
    steps.push({ type: 'tms_sandbox_ndr_created', awb: rec.awb, ndr_id: rec.ndr_id, reason_code: rec.reason_code });
    addTimelineEvent({
      shipmentId: shipment.id,
      awb: rec.awb,
      eventType: 'DEMO_CASE',
      title: `Demo case ${c.seq}: ${sc.label}`,
      description: 'Sandbox NDR created for "Run demo". Customer replies in this case are simulated.',
      status: 'info',
      actor: user?.email || 'system',
    });

    // 2. Real agent opening message
    const started = await startConversation({ awb: rec.awb, language: sc.language });
    const conversationId = started.conversation.id;
    setCase(c.id, { conversation_id: conversationId });
    steps.push({ type: 'agent_opening', text: started.messages[0]?.text });

    // 3. Scripted steps
    for (const step of sc.steps(shipment)) {
      if (step.type === 'customer') {
        const r = await handleCustomerMessage({ conversationId, text: step.text, senderName: SIMULATED_CUSTOMER, customerMeta: meta });
        steps.push({
          type: 'simulated_customer',
          text: step.text,
          agent_reply: r.agentMessages.map((m) => m.text).join('\n') || null,
          intent: r.structured?.intent ?? null,
          outcome: r.structured?.outcome ?? null,
          paused_by_human: Boolean(r.structured?.paused_by_human),
          rejected_pincode: r.structured?.extracted_data?.rejected_pincode ?? null,
          tms_write: r.structured?.tms_write
            ? { status: r.structured.tms_write.status, ok: r.structured.tms_write.ok, error: r.structured.tms_write.error || null }
            : null,
        });
      } else if (step.type === 'reminder') {
        try {
          const r = sendOneReminder(conversationId);
          steps.push({ type: 'no_reply_reminder', note: step.note, sent: r.sent, escalated: r.escalated, reason: r.reason || null });
        } catch (err) {
          steps.push({ type: 'no_reply_reminder', note: step.note, error: err.message });
        }
      } else if (step.type === 'takeover') {
        takeoverConversation({ conversationId, user, reason: 'Demo: customer asked for a human' });
        steps.push({ type: 'human_takeover', by: user?.email });
      } else if (step.type === 'operator') {
        saveMessage({
          conversationId,
          sender: 'HUMAN_AGENT',
          senderName: `${user?.name || 'Operator'} (scripted demo operator)`,
          text: step.text,
          structuredJson: meta,
        });
        steps.push({ type: 'scripted_operator_message', text: step.text });
      } else if (step.type === 'verify_opt_out') {
        try {
          await startConversation({ awb: rec.awb, forceNew: true });
          steps.push({ type: 'restart_after_stop', blocked: false });
        } catch (err) {
          steps.push({ type: 'restart_after_stop', blocked: err.code === 'CUSTOMER_OPTED_OUT', code: err.code || null });
        }
      }
      setCase(c.id, { steps_json: toJson(steps) });
    }

    // 4. Judge the case from real rows only
    const observed = observeCase(shipment.id, conversationId, rec.awb, steps);
    const failures = compare(sc.expect, observed);
    setCase(c.id, {
      status: failures.length ? 'FAIL' : 'PASS',
      observed: toJson(observed),
      error: failures.length ? failures.join('; ') : null,
      steps_json: toJson(steps),
    });
  } catch (err) {
    logger.warn('Demo case errored', { seq: c.seq, error: err.message });
    setCase(c.id, { status: 'ERROR', error: err.message, steps_json: toJson(steps) });
  }
}

function observeCase(shipmentId, conversationId, awb, steps) {
  const s = dbGet('SELECT ndr_status, ai_agent_status, tms_status, next_attempt_date, next_attempt_slot, payment_mode, opted_out FROM shipments WHERE id = ?', [shipmentId]);
  const conv = dbGet('SELECT state, ai_controlled, reminder_count FROM conversations WHERE id = ?', [conversationId]);
  const ledger = dbAll('SELECT operation_type, status, last_http_status, last_error FROM tms_write_operations WHERE awb = ? ORDER BY created_at', [awb]);
  return {
    ndr_status: s?.ndr_status,
    ai_agent_status: s?.ai_agent_status,
    tms_status: s?.tms_status,
    next_attempt: s?.next_attempt_date ? `${s.next_attempt_date} ${s.next_attempt_slot}` : null,
    conv_state: conv?.state,
    ai_controlled: Boolean(conv?.ai_controlled),
    reminders: conv?.reminder_count ?? 0,
    ledger: ledger.map((l) => `${l.operation_type}:${l.status}`),
    ledger_errors: ledger.filter((l) => l.last_error).map((l) => `${l.operation_type}: HTTP ${l.last_http_status ?? '-'} ${l.last_error}`),
    rejected_pin: steps.some((st) => st.rejected_pincode) || undefined,
    restart_blocked: steps.find((st) => st.type === 'restart_after_stop')?.blocked,
    ai_paused: steps.some((st) => st.paused_by_human) || undefined,
  };
}

function compare(expect, obs) {
  const out = [];
  if (expect.ndr_status && obs.ndr_status !== expect.ndr_status) out.push(`ndr_status ${obs.ndr_status} ≠ ${expect.ndr_status}`);
  if (expect.conv_state && obs.conv_state !== expect.conv_state) out.push(`conversation ${obs.conv_state} ≠ ${expect.conv_state}`);
  const want = (expect.ledger || []).join(',');
  const got = obs.ledger.join(',');
  if (want !== got) out.push(`ledger [${got}] ≠ [${want}]`);
  if (expect.reminders !== undefined && obs.reminders !== expect.reminders) out.push(`reminders ${obs.reminders} ≠ ${expect.reminders}`);
  if (expect.restart_blocked && !obs.restart_blocked) out.push('conversation could be restarted after STOP');
  if (expect.ai_paused && !obs.ai_paused) out.push('AI replied while a human had control');
  if (expect.rejected_pin && !obs.rejected_pin) out.push('invalid PIN was not rejected');
  return out;
}

export function getDemoRun(runId) {
  const run = runId ? dbGet('SELECT * FROM demo_runs WHERE id = ?', [runId]) : dbGet('SELECT * FROM demo_runs ORDER BY started_at DESC LIMIT 1');
  if (!run) return null;
  const cases = dbAll('SELECT * FROM demo_cases WHERE run_id = ? ORDER BY seq', [run.id]).map((c) => ({
    ...c,
    expected: parseJson(c.expected, null),
    observed: parseJson(c.observed, null),
    steps: parseJson(c.steps_json, []),
    steps_json: undefined,
  }));
  const awbs = cases.map((c) => c.awb).filter(Boolean);
  const ledger = awbs.length
    ? dbAll(
        `SELECT id, awb, operation_type, endpoint, idempotency_key, status, attempt_count, last_http_status, last_error, request_payload, created_at, confirmed_at
         FROM tms_write_operations WHERE awb IN (${awbs.map(() => '?').join(',')}) ORDER BY created_at`,
        awbs
      ).map((r) => ({ ...r, request_payload: parseJson(r.request_payload, {}) }))
    : [];
  return { run: { ...run, active: activeRunId === run.id }, cases, ledger };
}
