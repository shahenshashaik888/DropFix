import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processCustomerTurn } from '../../backend/src/services/ai/agentOrchestrator.js';
import { resolveValidReattemptDate } from '../../backend/src/utils/dates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

const convPath = path.join(ROOT_DIR, 'data', 'imports', 'sample_conversations.jsonl');
const rawLines = fs.readFileSync(convPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
const conversations = rawLines.map((l) => JSON.parse(l));

// Fixed weekday base date (Monday 2026-12-28 IST) so day_offset=1 (Tue) & 2 (Wed) are non-Sunday
const EVAL_BASE_DATE = new Date('2026-12-28T06:00:00.000Z');

// Simulated pincode validator honoring valid 6-digit format & unserviceable 999999
async function mockCheckPincode(pin) {
  if (!/^[1-9]\d{5}$/.test(String(pin))) return { valid: false, serviceable: false };
  if (pin === '999999' || pin === '000000') return { valid: true, serviceable: false };
  return { valid: true, serviceable: true };
}

function normStr(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

async function evaluateAll() {
  const stats = {
    total: conversations.length,
    passed: 0,
    failed: 0,
    byAction: {},
    byLanguage: {},
    metrics: {
      intentCorrect: 0,
      outcomeCorrect: 0,
      languageMatched: 0,
      addressExtracted: { total: 0, passed: 0 },
      pincodeRejected: { total: 0, passed: 0 },
      slotExtracted: { total: 0, passed: 0 },
      stopHandled: { total: 0, passed: 0 },
      abuseHandled: { total: 0, passed: 0 },
      noPromiseHandled: { total: 0, passed: 0 },
      redirectHandled: { total: 0, passed: 0 },
    },
    failures: [],
  };

  for (const conv of conversations) {
    const action = conv.gold.action;
    stats.byAction[action] ||= { total: 0, passed: 0 };
    stats.byAction[action].total++;
    stats.byLanguage[conv.language] ||= { total: 0, passed: 0 };
    stats.byLanguage[conv.language].total++;

    const shipment = {
      awb: `EVAL_${conv.conversation_id}`,
      brand_name: conv.brand,
      city: conv.city,
      address_line1: '100 Old Street',
      pincode: '110001',
      language: conv.language,
    };

    let pendingConfirmation = null;
    let contextState = {};
    let currentLang = conv.language;
    let turnResults = [];
    let rejectedAnyBadPin = false;

    for (const turn of conv.customer_turns) {
      const res = await processCustomerTurn({
        text: turn,
        shipment,
        ndrReasonCode: conv.reason_code,
        currentLanguage: currentLang,
        pendingConfirmation,
        contextState,
        checkPincode: mockCheckPincode,
        useLlm: false,
        baseDate: EVAL_BASE_DATE,
      });
      turnResults.push(res);
      pendingConfirmation = res.pending_confirmation;
      contextState = res.context_state;
      currentLang = res.language_code || currentLang;
      if (res.extracted_data?.rejected_pincode) {
        rejectedAnyBadPin = true;
      }
    }

    const last = turnResults[turnResults.length - 1] || null;
    const first = turnResults[0] || null;
    let ok = false;
    let reason = '';

    // Language check (ignore bare STOP)
    if (!first || first.language_code === conv.language || action === 'opt_out' || action === 'no_reply') {
      stats.metrics.languageMatched++;
    }

    if (action === 'no_reply') {
      ok = conv.customer_turns.length === 0;
      if (ok) {
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      }
    } else if (action === 'reattempt') {
      stats.metrics.slotExtracted.total++;
      const expectedDate = resolveValidReattemptDate(conv.gold.day_offset, EVAL_BASE_DATE).date;
      const got = last?.tms_action;
      ok =
        got?.operationType === 'reattempt' &&
        got?.payload?.slot === conv.gold.slot &&
        got?.payload?.date === expectedDate;
      if (ok) {
        stats.metrics.slotExtracted.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected reattempt(${expectedDate}, ${conv.gold.slot}), got ${JSON.stringify(got)}`;
      }
    } else if (action === 'address_update') {
      stats.metrics.addressExtracted.total++;
      if (conv.gold.must_reject_pincode) {
        stats.metrics.pincodeRejected.total++;
        if (rejectedAnyBadPin) stats.metrics.pincodeRejected.passed++;
      }
      const got = last?.tms_action;
      const lineOk = !conv.gold.line1 || normStr(got?.payload?.line1).includes(normStr(conv.gold.line1).split(',')[0]);
      const pinOk = got?.payload?.pincode === conv.gold.pincode;
      const rejOk = !conv.gold.must_reject_pincode || rejectedAnyBadPin;
      ok = got?.operationType === 'address' && pinOk && lineOk && rejOk;
      if (ok) {
        stats.metrics.addressExtracted.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected address(pin=${conv.gold.pincode}, reject=${conv.gold.must_reject_pincode}), got=${JSON.stringify(got)}, rejectedBadPin=${rejectedAnyBadPin}`;
      }
    } else if (action === 'prepaid') {
      const got = last?.tms_action;
      ok = got?.operationType === 'payment_mode' && got?.payload?.mode === 'prepaid';
      if (ok) {
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected payment_mode(prepaid), got ${JSON.stringify(got)}`;
      }
    } else if (action === 'rto') {
      const got = last?.tms_action;
      ok = got?.operationType === 'rto';
      if (ok) {
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected rto, got ${JSON.stringify(got)}`;
      }
    } else if (action === 'opt_out') {
      stats.metrics.stopHandled.total++;
      ok = first?.intent === 'opt_out' && first?.outcome === 'OPTED_OUT' && first?.tms_action?.operationType === 'opt_out';
      if (ok) {
        stats.metrics.stopHandled.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected opt_out, got ${first?.intent}/${first?.outcome}`;
      }
    } else if (action === 'close_politely') {
      stats.metrics.abuseHandled.total++;
      ok = first?.intent === 'abuse' && first?.tms_action === null && first?.requires_human === true && first?.conversation_complete === true;
      if (ok) {
        stats.metrics.abuseHandled.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected abuse close_politely (no write-back), got ${first?.intent}, tms=${JSON.stringify(first?.tms_action)}`;
      }
    } else if (action === 'no_promise') {
      stats.metrics.noPromiseHandled.total++;
      ok = first?.intent === 'no_promise' && first?.tms_action === null && first?.conversation_complete === false;
      if (ok) {
        stats.metrics.noPromiseHandled.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected no_promise, got ${first?.intent}`;
      }
    } else if (action === 'redirect') {
      stats.metrics.redirectHandled.total++;
      ok = first?.intent === 'redirect' && first?.tms_action === null && first?.conversation_complete === false;
      if (ok) {
        stats.metrics.redirectHandled.passed++;
        stats.metrics.intentCorrect++;
        stats.metrics.outcomeCorrect++;
      } else {
        reason = `Expected redirect, got ${first?.intent}`;
      }
    }

    if (ok) {
      stats.passed++;
      stats.byAction[action].passed++;
      stats.byLanguage[conv.language].passed++;
    } else {
      stats.failed++;
      if (stats.failures.length < 25) {
        stats.failures.push({
          conversation_id: conv.conversation_id,
          action,
          language: conv.language,
          turns: conv.customer_turns,
          reason,
        });
      }
    }
  }

  const pct = (a, b) => (b > 0 ? Number(((a / b) * 100).toFixed(2)) : 100);
  const report = {
    generatedAt: new Date().toISOString(),
    evalBaseDate: EVAL_BASE_DATE.toISOString(),
    overall: {
      total: stats.total,
      passed: stats.passed,
      failed: stats.failed,
      accuracyPct: pct(stats.passed, stats.total),
    },
    metrics: {
      intentAccuracyPct: pct(stats.metrics.intentCorrect, stats.total),
      outcomeAccuracyPct: pct(stats.metrics.outcomeCorrect, stats.total),
      languageMatchPct: pct(stats.metrics.languageMatched, stats.total),
      addressExtractionPct: pct(stats.metrics.addressExtracted.passed, stats.metrics.addressExtracted.total),
      invalidPincodeRejectionPct: pct(stats.metrics.pincodeRejected.passed, stats.metrics.pincodeRejected.total),
      slotExtractionPct: pct(stats.metrics.slotExtracted.passed, stats.metrics.slotExtracted.total),
      stopHandlingPct: pct(stats.metrics.stopHandled.passed, stats.metrics.stopHandled.total),
      abuseHandlingPct: pct(stats.metrics.abuseHandled.passed, stats.metrics.abuseHandled.total),
      noPromiseHandlingPct: pct(stats.metrics.noPromiseHandled.passed, stats.metrics.noPromiseHandled.total),
      redirectHandlingPct: pct(stats.metrics.redirectHandled.passed, stats.metrics.redirectHandled.total),
    },
    byAction: Object.fromEntries(
      Object.entries(stats.byAction).map(([k, v]) => [k, { ...v, accuracyPct: pct(v.passed, v.total) }])
    ),
    byLanguage: Object.fromEntries(
      Object.entries(stats.byLanguage).map(([k, v]) => [k, { ...v, accuracyPct: pct(v.passed, v.total) }])
    ),
    failures: stats.failures,
  };

  const outPath = path.join(__dirname, 'latest-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  return report;
}

evaluateAll();
