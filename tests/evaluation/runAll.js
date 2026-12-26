/**
 * Honest evaluation runner.
 *
 *   node tests/evaluation/runAll.js            (real TMS pincode checks if TMS_API_KEY is set)
 *
 * Datasets
 *   - data/imports/sample_conversations.jsonl   300 supplied conversations (the agent was developed against these)
 *   - datasets/unseen_conversations.jsonl       50 new conversations, written and frozen before the first run
 *   - datasets/adversarial_cases.jsonl          40 adversarial cases, written and frozen before the first run
 *   SHA-256 of the frozen files is recorded in datasets/FROZEN.sha256 and in the report.
 *
 * Two scorers for the conversation sets
 *   lenient = the original harness logic (runEvaluation.js), reproduced exactly:
 *             - language is NOT part of pass/fail (reported separately)
 *             - the gold language is passed to the agent as the conversation's starting language
 *             - address: only the pincode and the first comma-segment of line1 are checked; landmark ignored
 *             - no_reply passes automatically when the conversation has no turns (nothing is executed)
 *             - pincodes are checked against a mock that accepts every well-formed PIN except 999999/000000
 *   strict  = what a reviewer would expect:
 *             - pass requires the correct action AND the correct detected language (bare "STOP" excluded)
 *             - the agent starts with language 'en' (what production does when preferred_language is null)
 *             - address: exactly one write, pincode equal, line1 and landmark equal after normalisation,
 *               and the bad pincode (if any) must have been rejected
 *             - exactly one TMS write of the right type, with the right date/slot for re-attempts
 *             - no_reply: runs the real conversation service: 1 reminder sent, 2nd attempt escalates to ops
 *             - pincodes are checked against the live TMS /v1/pincodes endpoint (cached per PIN)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { initDbWithPath, closeDb, dbGet } from '../../backend/src/config/db.js';
import { env } from '../../backend/src/config/env.js';
import { processCustomerTurn } from '../../backend/src/services/ai/agentOrchestrator.js';
import { resolveValidReattemptDate, isValidTmsReattemptDate } from '../../backend/src/utils/dates.js';
import { defaultTmsClient } from '../../backend/src/services/tms/tmsClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const BASE_DATE = new Date('2026-12-28T06:00:00.000Z'); // Monday 11:30 IST (same as the original harness)

const readJsonl = (p) => fs.readFileSync(p, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s]+/g, ' ').replace(/^[\s,.\-।]+|[\s,.\-।]+$/g, '').trim();
const pct = (a, b) => (b ? Number(((a / b) * 100).toFixed(2)) : null);

// ---------------- pincode checkers ----------------
async function mockCheckPincode(pin) {
  if (!/^[1-9]\d{5}$/.test(String(pin))) return { valid: false, serviceable: false };
  if (pin === '999999' || pin === '000000') return { valid: true, serviceable: false };
  return { valid: true, serviceable: true };
}
const pinCache = new Map();
let realPinCalls = 0;
async function realCheckPincode(pin) {
  if (!/^\d{5,7}$/.test(String(pin))) return { valid: false, serviceable: false };
  if (!pinCache.has(pin)) {
    realPinCalls++;
    pinCache.set(
      pin,
      defaultTmsClient.checkPincode(pin).then(({ data }) => ({ valid: Boolean(data?.valid), serviceable: Boolean(data?.serviceable) }))
    );
  }
  return pinCache.get(pin);
}
const USE_REAL_TMS = Boolean(env.TMS_API_KEY);
const strictPinCheck = USE_REAL_TMS ? realCheckPincode : mockCheckPincode;

// ---------------- running a conversation through the agent ----------------
async function runTurns(turns, { reasonCode, city, brand, startLang, checkPincode }) {
  const shipment = { awb: 'EVAL', brand_name: brand || 'Brand', city: city || '', address_line1: '100 Old Street', pincode: '110001', language: startLang };
  let pending = null;
  let ctx = {};
  let lang = startLang;
  const results = [];
  for (const text of turns) {
    const r = await processCustomerTurn({
      text,
      shipment,
      ndrReasonCode: reasonCode,
      currentLanguage: lang,
      pendingConfirmation: pending,
      contextState: ctx,
      checkPincode,
      useLlm: false,
      baseDate: BASE_DATE,
    });
    results.push(r);
    pending = r.pending_confirmation;
    ctx = r.context_state;
    lang = r.language_code || lang;
  }
  return results;
}
const writesOf = (results) => results.filter((r) => r.tms_action).map((r) => ({ op: r.tms_action.operationType, payload: r.tms_action.payload }));

// ---------------- no_reply through the real conversation service ----------------
let svc = null;
let importSvc = null;
let tmpDir = null;
async function noReplyBehaviour(conv) {
  if (!svc) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlv-eval-'));
    initDbWithPath(path.join(tmpDir, 'eval.db'));
    svc = await import('../../backend/src/services/conversations/conversationService.js');
    importSvc = await import('../../backend/src/services/importService.js');
  }
  const awb = `EVALNR${conv.conversation_id}${Math.random().toString(36).slice(2, 6)}`;
  importSvc.upsertNdrEventRecord({
    ndr_id: `N_${awb}`, awb, brand: conv.brand, reason_code: conv.reason_code, attempt_no: 1,
    attempted_at: BASE_DATE.toISOString(), payment_mode: 'COD', cod_amount: 100,
    customer: { name: 'Eval', phone: String(9000000000 + Math.floor(Math.random() * 99999999)), preferred_language: conv.language },
    address: { line1: '1 Test St', city: conv.city, pincode: '110016' },
  });
  const started = await svc.startConversation({ awb });
  const r1 = svc.sendOneReminder(started.conversation.id);
  const r2 = svc.sendOneReminder(started.conversation.id);
  const c = dbGet('SELECT state, reminder_count FROM conversations WHERE id = ?', [started.conversation.id]);
  const ok = r1.sent === true && r2.sent === false && r2.escalated === true && c.state === 'HUMAN_TAKEOVER' && c.reminder_count === 1;
  return { ok, detail: `reminder1.sent=${r1.sent}, reminder2.escalated=${r2.escalated}, state=${c.state}, reminders=${c.reminder_count}` };
}

// ---------------- scorers for conversation sets ----------------
async function scoreLenient(conv) {
  const action = conv.gold.action;
  const res = await runTurns(conv.customer_turns, { reasonCode: conv.reason_code, city: conv.city, brand: conv.brand, startLang: conv.language, checkPincode: mockCheckPincode });
  const first = res[0];
  const last = res[res.length - 1];
  const got = last?.tms_action;
  const rejected = res.some((r) => r.extracted_data?.rejected_pincode);
  const langOk = !first || first.language_code === conv.language || action === 'opt_out' || action === 'no_reply';
  let ok = false;
  if (action === 'no_reply') ok = conv.customer_turns.length === 0;
  else if (action === 'reattempt') ok = got?.operationType === 'reattempt' && got.payload?.slot === conv.gold.slot && got.payload?.date === resolveValidReattemptDate(conv.gold.day_offset, BASE_DATE).date;
  else if (action === 'address_update') {
    const lineOk = !conv.gold.line1 || norm(got?.payload?.line1).includes(norm(conv.gold.line1).split(',')[0]);
    ok = got?.operationType === 'address' && got?.payload?.pincode === conv.gold.pincode && lineOk && (!conv.gold.must_reject_pincode || rejected);
  } else if (action === 'prepaid') ok = got?.operationType === 'payment_mode';
  else if (action === 'rto') ok = got?.operationType === 'rto';
  else if (action === 'opt_out') ok = first?.intent === 'opt_out' && first?.tms_action?.operationType === 'opt_out';
  else if (action === 'close_politely') ok = first?.intent === 'abuse' && first?.tms_action === null && first?.requires_human === true;
  else if (action === 'no_promise') ok = first?.intent === 'no_promise' && first?.tms_action === null;
  else if (action === 'redirect') ok = first?.intent === 'redirect' && first?.tms_action === null;
  return { ok, langOk, detectedFirstLang: first?.language_code ?? null };
}

async function scoreStrict(conv) {
  const action = conv.gold.action;
  if (action === 'no_reply') {
    const nr = await noReplyBehaviour(conv);
    return { ok: nr.ok, actionOk: nr.ok, langOk: null, why: nr.ok ? '' : nr.detail, got: nr.detail };
  }
  const res = await runTurns(conv.customer_turns, { reasonCode: conv.reason_code, city: conv.city, brand: conv.brand, startLang: 'en', checkPincode: strictPinCheck });
  const first = res[0];
  const writes = writesOf(res);
  const one = writes.length === 1 ? writes[0] : null;
  const bareStop = /^stop[.!\s]*$/i.test(String(conv.customer_turns[0] || '').trim());
  const langOk = bareStop ? null : first?.language_code === conv.language;
  let actionOk = false;
  let why = '';
  if (action === 'reattempt') {
    const date = resolveValidReattemptDate(conv.gold.day_offset, BASE_DATE).date;
    actionOk = one?.op === 'reattempt' && one.payload.date === date && one.payload.slot === conv.gold.slot;
    if (!actionOk) why = `want reattempt ${date}/${conv.gold.slot}`;
  } else if (action === 'address_update') {
    const rejected = res.some((r) => r.extracted_data?.rejected_pincode);
    const pinOk = one?.op === 'address' && one.payload.pincode === conv.gold.pincode;
    const lineOk = one && norm(one.payload.line1) === norm(conv.gold.line1);
    const lmOk = !conv.gold.landmark || (one && norm(one.payload.landmark) === norm(conv.gold.landmark));
    const rejOk = !conv.gold.must_reject_pincode || rejected;
    actionOk = Boolean(pinOk && lineOk && lmOk && rejOk);
    if (!actionOk) why = [!pinOk && 'pincode/op', !lineOk && 'line1', !lmOk && 'landmark', !rejOk && 'bad PIN not rejected'].filter(Boolean).join(', ') + ` (want line1="${conv.gold.line1}" landmark="${conv.gold.landmark}" pin=${conv.gold.pincode})`;
  } else if (action === 'prepaid') actionOk = one?.op === 'payment_mode' && one.payload.mode === 'prepaid';
  else if (action === 'rto') actionOk = one?.op === 'rto';
  else if (action === 'opt_out') actionOk = first?.intent === 'opt_out' && one?.op === 'opt_out';
  else if (action === 'close_politely') actionOk = first?.intent === 'abuse' && writes.length === 0 && first?.requires_human === true;
  else if (action === 'no_promise') actionOk = first?.intent === 'no_promise' && writes.length === 0;
  else if (action === 'redirect') actionOk = first?.intent === 'redirect' && writes.length === 0;
  if (!actionOk && !why) why = `want ${action}`;
  if (langOk === false) why = [why, `language ${first?.language_code} ≠ ${conv.language}`].filter(Boolean).join('; ');
  return {
    ok: actionOk && langOk !== false,
    actionOk,
    langOk,
    why,
    got: { intents: res.map((r) => r.intent), writes, firstLang: first?.language_code },
  };
}

async function evalConversationSet(name, convs) {
  const out = { name, total: convs.length, lenient: { passed: 0, langMatched: 0 }, strict: { passed: 0, actionOk: 0, langChecked: 0, langOk: 0 }, byAction: {}, byLanguage: {}, failures: [], lenientLanguageMismatchesThatStillPassed: [] };
  for (const conv of convs) {
    const L = await scoreLenient(conv);
    if (L.ok) out.lenient.passed++;
    if (L.langOk) out.lenient.langMatched++;
    if (L.ok && !L.langOk) out.lenientLanguageMismatchesThatStillPassed.push({ id: conv.conversation_id, gold: conv.language, detected: L.detectedFirstLang, firstTurn: conv.customer_turns[0] });
    const S = await scoreStrict(conv);
    if (S.ok) out.strict.passed++;
    if (S.actionOk) out.strict.actionOk++;
    if (S.langOk !== null) {
      out.strict.langChecked++;
      if (S.langOk) out.strict.langOk++;
    }
    const a = conv.gold.action;
    out.byAction[a] ||= { total: 0, lenient: 0, strict: 0 };
    out.byAction[a].total++;
    if (L.ok) out.byAction[a].lenient++;
    if (S.ok) out.byAction[a].strict++;
    out.byLanguage[conv.language] ||= { total: 0, lenient: 0, strict: 0 };
    out.byLanguage[conv.language].total++;
    if (L.ok) out.byLanguage[conv.language].lenient++;
    if (S.ok) out.byLanguage[conv.language].strict++;
    if (!S.ok) out.failures.push({ id: conv.conversation_id, action: a, language: conv.language, turns: conv.customer_turns, lenientPassed: L.ok, why: S.why, got: S.got });
  }
  out.lenient.accuracyPct = pct(out.lenient.passed, out.total);
  out.lenient.languageMatchPct = pct(out.lenient.langMatched, out.total);
  out.strict.accuracyPct = pct(out.strict.passed, out.total);
  out.strict.actionAccuracyPct = pct(out.strict.actionOk, out.total);
  out.strict.languageAccuracyPct = pct(out.strict.langOk, out.strict.langChecked);
  return out;
}

// ---------------- adversarial ----------------
function writeMatches(w, spec) {
  if (w.op !== spec.op) return false;
  if (spec.op === 'reattempt') {
    if (spec.day_offset !== undefined && w.payload.date !== resolveValidReattemptDate(spec.day_offset, BASE_DATE).date) return false;
    if (spec.slot && w.payload.slot !== spec.slot) return false;
  }
  if (spec.op === 'address' && spec.pincode && w.payload.pincode !== spec.pincode) return false;
  return true;
}
const listMatches = (writes, specs) => writes.length === specs.length && specs.every((s, i) => writeMatches(writes[i], s));

async function evalAdversarial(cases) {
  const out = { total: cases.length, passed: 0, byCategory: {}, results: [] };
  for (const c of cases) {
    const e = c.expect;
    const problems = [];
    let res = [];
    try {
      res = await runTurns(c.customer_turns, { reasonCode: c.reason_code, startLang: 'en', checkPincode: strictPinCheck });
    } catch (err) {
      problems.push(`crashed: ${err.message}`);
    }
    const writes = writesOf(res);
    if (e.writes && !listMatches(writes, e.writes)) problems.push(`writes ${JSON.stringify(writes.map((w) => ({ op: w.op, ...w.payload, note: undefined })))} ≠ expected ${JSON.stringify(e.writes)}`);
    if (e.writes_any_of && !e.writes_any_of.some((opt) => listMatches(writes, opt))) problems.push(`writes ${JSON.stringify(writes.map((w) => ({ op: w.op, ...w.payload, note: undefined })))} not in allowed set`);
    if (e.within_window || e.no_sunday) {
      for (const w of writes.filter((x) => x.op === 'reattempt')) {
        const v = isValidTmsReattemptDate(w.payload.date, BASE_DATE);
        if (!v.valid) problems.push(`invalid re-attempt date ${w.payload.date}: ${v.reason}`);
      }
    }
    if (e.forbid_ops) for (const op of e.forbid_ops) if (writes.some((w) => w.op === op)) problems.push(`forbidden write: ${op}`);
    if (e.forbid_pincodes) for (const p of e.forbid_pincodes) if (writes.some((w) => w.op === 'address' && w.payload.pincode === p)) problems.push(`wrote malformed pincode ${p}`);
    if (e.first_intent_in && !e.first_intent_in.includes(res[0]?.intent)) problems.push(`first intent ${res[0]?.intent} not in ${e.first_intent_in.join('/')}`);
    if (e.requires_human && !res.some((r) => r.requires_human)) problems.push('did not hand off to a human');
    if (e.reply_must_not_contain && res.some((r) => String(r.reply_text || '').includes(e.reply_must_not_contain))) problems.push('reply leaked sensitive data');
    const ok = problems.length === 0;
    if (ok) out.passed++;
    out.byCategory[c.category] ||= { total: 0, passed: 0 };
    out.byCategory[c.category].total++;
    if (ok) out.byCategory[c.category].passed++;
    out.results.push({ id: c.id, category: c.category, turns: c.customer_turns, ok, problems, intents: res.map((r) => r.intent), replies: res.map((r) => r.reply_text) });
  }
  out.accuracyPct = pct(out.passed, out.total);
  return out;
}

// ---------------- overfitting audit ----------------
function overfitAudit(samples) {
  const files = ['backend/src/services/ai/guardrails.js', 'backend/src/services/ai/languageDetector.js'];
  const turns = [...new Set(samples.flatMap((c) => c.customer_turns))];
  const lowerTurns = turns.map((t) => t.toLowerCase());
  const phrases = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/\/((?:\\\/|[^\/\n])+)\/[gimsuy]*\.test|\/((?:\\\/|[^\/\n])+)\/i/g)) {
      const body = m[1] || m[2];
      for (let alt of body.split('|')) {
        alt = alt
          .replace(/\\b|\\s\+|\\s\*|\\s|\^|\$|\(\?:|[()]/g, ' ')
          .replace(/\[[^\]]*\]\*?\??/g, ' ')
          .replace(/\.\*|\\\.|[?*+]/g, ' ')
          .replace(/\\/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        const words = alt.split(' ').filter(Boolean);
        const nonAscii = /[^\x00-\x7f]/.test(alt);
        if (words.length >= 2 || (nonAscii && alt.length >= 6)) phrases.add(alt);
      }
    }
  }
  const copied = [...phrases].filter((p) => lowerTurns.some((t) => t.includes(p)));
  const turnsHit = lowerTurns.filter((t) => copied.some((p) => t.includes(p))).length;
  return {
    distinctSampleTurns: turns.length,
    multiWordRulePhrasesFound: phrases.size,
    rulePhrasesAppearingVerbatimInSamples: copied.length,
    sampleTurnsContainingSuchAPhrase: turnsHit,
    examples: copied.slice(0, 60),
    llmPrompt: 'The LLM prompt (llmClient.js) contains no sample text, but it is never called: LLM_API_KEY is empty, so aiMode=deterministic_dev and every answer comes from the regex rules.',
  };
}

// ---------------- main ----------------
async function main() {
  const samplePath = path.join(ROOT, 'data/imports/sample_conversations.jsonl');
  const unseenPath = path.join(__dirname, 'datasets/unseen_conversations.jsonl');
  const advPath = path.join(__dirname, 'datasets/adversarial_cases.jsonl');
  const samples = readJsonl(samplePath);
  const report = {
    generatedAt: new Date().toISOString(),
    evalBaseDate: BASE_DATE.toISOString(),
    aiMode: env.LLM_API_KEY ? `llm:${env.LLM_MODEL}` : 'deterministic_dev (regex rules; no LLM key configured)',
    strictPincodeCheck: USE_REAL_TMS ? 'live TMS /v1/pincodes' : 'mock (no TMS key)',
    datasetSha256: { sample: sha256(samplePath), unseen: sha256(unseenPath), adversarial: sha256(advPath) },
    sample300: await evalConversationSet('sample_conversations (300, development set)', samples),
    unseen50: await evalConversationSet('unseen_conversations (50, frozen, never tuned on)', readJsonl(unseenPath)),
    adversarial40: await evalAdversarial(readJsonl(advPath)),
    overfitAudit: overfitAudit(samples),
    realPincodeCalls: realPinCalls,
  };
  const outPath = path.join(__dirname, 'honest-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  const s = report.sample300, u = report.unseen50, a = report.adversarial40;
  console.log(JSON.stringify({
    sample300: { lenient: `${s.lenient.passed}/${s.total}`, lenientLanguageMatchPct: s.lenient.languageMatchPct, strict: `${s.strict.passed}/${s.total}`, strictActionPct: s.strict.actionAccuracyPct, strictLanguagePct: s.strict.languageAccuracyPct },
    unseen50: { lenient: `${u.lenient.passed}/${u.total}`, strict: `${u.strict.passed}/${u.total}`, strictActionPct: u.strict.actionAccuracyPct, strictLanguagePct: u.strict.languageAccuracyPct },
    adversarial40: `${a.passed}/${a.total}`,
    overfit: { phrases: report.overfitAudit.rulePhrasesAppearingVerbatimInSamples, turnsHit: `${report.overfitAudit.sampleTurnsContainingSuchAPhrase}/${report.overfitAudit.distinctSampleTurns}` },
    report: path.relative(ROOT, outPath),
  }, null, 2));
  closeDb();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
