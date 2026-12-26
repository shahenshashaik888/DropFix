import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { dbAll, dbGet } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { env, ROOT_DIR } from '../config/env.js';

const router = Router();
router.use(requireAuth);

router.get('/summary', (_req, res) => {
  const totalShipments = dbGet('SELECT COUNT(*) AS c FROM shipments')?.c || 0;
  const rescued = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE ndr_status IN ('RESCHEDULED','RESOLVED')")?.c || 0;
  const rtoConfirmed = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE ndr_status = 'RTO_CONFIRMED'")?.c || 0;
  const optedOut = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE ndr_status = 'OPTED_OUT'")?.c || 0;
  const humanTakeover = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE ndr_status = 'HUMAN_TAKEOVER'")?.c || 0;
  const contacted = dbGet("SELECT COUNT(*) AS c FROM shipments WHERE ndr_status != 'PENDING'")?.c || 0;

  const avgCost = Math.round(dbGet('SELECT AVG(rto_cost_per_shipment) AS c FROM brand_configurations')?.c || env.DEFAULT_RTO_COST_INR);
  const avgResSecs = Math.round(dbGet('SELECT AVG(resolution_secs) AS s FROM recovery_outcomes WHERE resolution_secs IS NOT NULL')?.s || 0);

  const byReason = dbAll(
    `SELECT ne.reason_code, ne.reason_label, COUNT(*) AS total,
            SUM(CASE WHEN s.ndr_status IN ('RESCHEDULED','RESOLVED') THEN 1 ELSE 0 END) AS rescued,
            SUM(CASE WHEN s.ndr_status = 'RTO_CONFIRMED' THEN 1 ELSE 0 END) AS rto
     FROM ndr_events ne
     JOIN shipments s ON s.id = ne.shipment_id
     GROUP BY ne.reason_code, ne.reason_label
     ORDER BY total DESC`
  );

  const byLanguage = dbAll(
    `SELECT language, COUNT(*) AS total,
            SUM(CASE WHEN ndr_status IN ('RESCHEDULED','RESOLVED') THEN 1 ELSE 0 END) AS rescued,
            SUM(CASE WHEN ndr_status = 'RTO_CONFIRMED' THEN 1 ELSE 0 END) AS rto
     FROM shipments
     GROUP BY language
     ORDER BY total DESC`
  );

  const byBrand = dbAll(
    `SELECT s.brand_name, COUNT(*) AS total,
            SUM(CASE WHEN s.ndr_status IN ('RESCHEDULED','RESOLVED') THEN 1 ELSE 0 END) AS rescued,
            SUM(CASE WHEN s.ndr_status = 'RTO_CONFIRMED' THEN 1 ELSE 0 END) AS rto,
            COALESCE(bc.rto_cost_per_shipment, ?) AS rto_cost
     FROM shipments s
     LEFT JOIN brand_configurations bc ON bc.brand_id = s.brand_id
     GROUP BY s.brand_name, bc.rto_cost_per_shipment
     ORDER BY total DESC`,
    [env.DEFAULT_RTO_COST_INR]
  ).map((b) => ({
    ...b,
    estimated_savings_inr: (b.rescued || 0) * (b.rto_cost || env.DEFAULT_RTO_COST_INR),
  }));

  const tmsOpsSummary = dbAll(
    `SELECT status, COUNT(*) AS count FROM tms_write_operations GROUP BY status`
  );

  const totalConversations = dbGet('SELECT COUNT(*) AS c FROM conversations WHERE is_eval = 0')?.c || 0;
  const humanInterventions = dbGet("SELECT COUNT(*) AS c FROM human_assignments WHERE status != 'note'")?.c || 0;

  const resolvedTotal = rescued + rtoConfirmed + optedOut;
  res.json({
    overview: {
      totalShipments,
      contacted,
      rescued,
      rtoConfirmed,
      optedOut,
      humanTakeover,
      resolvedTotal,
      recoveryRatePct: resolvedTotal > 0 ? Number(((rescued / resolvedTotal) * 100).toFixed(1)) : 0,
      humanInterventionRatePct: totalConversations > 0 ? Number(((humanInterventions / totalConversations) * 100).toFixed(1)) : 0,
      avgResolutionSecs: avgResSecs,
      avgRtoCostInr: avgCost,
      estimatedCostSavedInr: rescued * avgCost,
    },
    byReason,
    byLanguage,
    byBrand,
    tmsOpsSummary,
  });
});

router.get('/export', (req, res) => {
  const brand = req.query.brand || null;
  const where = brand && brand !== 'ALL' ? 'WHERE s.brand_name = ?' : '';
  const params = brand && brand !== 'ALL' ? [brand] : [];

  const rows = dbAll(
    `SELECT s.awb, s.order_id, s.brand_name, s.city, s.pincode, s.language, s.payment_mode, s.cod_amount,
            s.ndr_status, s.ai_agent_status, s.tms_status, s.next_attempt_date, s.next_attempt_slot,
            ne.reason_code, ne.attempt_no, ne.attempted_at
     FROM shipments s
     LEFT JOIN ndr_events ne ON ne.shipment_id = s.id
     ${where}
     ORDER BY s.created_at DESC`,
    params
  );

  const headers = ['AWB', 'Order ID', 'Brand', 'City', 'Pincode', 'Language', 'Payment Mode', 'COD Amount', 'NDR Status', 'AI Status', 'TMS Status', 'Next Attempt Date', 'Next Attempt Slot', 'Reason Code', 'Attempt No', 'Attempted At'];
  const csvEscape = (v) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    headers.join(','),
    ...rows.map((r) =>
      [r.awb, r.order_id, r.brand_name, r.city, r.pincode, r.language, r.payment_mode, r.cod_amount, r.ndr_status, r.ai_agent_status, r.tms_status, r.next_attempt_date, r.next_attempt_slot, r.reason_code, r.attempt_no, r.attempted_at]
        .map(csvEscape)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="dellivery-ndr-report.csv"');
  res.send(lines.join('\n'));
});

router.get('/evaluation', (_req, res) => {
  const reportPath = path.join(ROOT_DIR, 'tests', 'evaluation', 'latest-report.json');
  if (!fs.existsSync(reportPath)) {
    return res.json({ available: false, message: 'Evaluation harness has not been run yet.' });
  }
  try {
    const data = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    const honestPath = path.join(ROOT_DIR, 'tests', 'evaluation', 'honest-report.json');
    let honest = null;
    if (fs.existsSync(honestPath)) {
      const h = JSON.parse(fs.readFileSync(honestPath, 'utf8'));
      const slim = (set) => ({ name: set.name, total: set.total, lenient: set.lenient, strict: set.strict, byAction: set.byAction, byLanguage: set.byLanguage, failures: set.failures.map((f) => ({ id: f.id, action: f.action, language: f.language, turn: f.turns[0] || '(no reply)', why: f.why })) });
      honest = {
        generatedAt: h.generatedAt,
        aiMode: h.aiMode,
        strictPincodeCheck: h.strictPincodeCheck,
        datasetSha256: h.datasetSha256,
        sample300: slim(h.sample300),
        unseen50: slim(h.unseen50),
        adversarial40: { total: h.adversarial40.total, passed: h.adversarial40.passed, accuracyPct: h.adversarial40.accuracyPct, failures: h.adversarial40.results.filter((r) => !r.ok).map((r) => ({ id: r.id, category: r.category, turn: r.turns[0], why: r.problems.join('; ') })) },
        overfitAudit: { ...h.overfitAudit, examples: h.overfitAudit.examples.slice(0, 25) },
      };
    }
    res.json({ available: true, ...data, honest });
  } catch (err) {
    res.status(500).json({ error: { code: 'READ_ERROR', message: err.message } });
  }
});

export default router;
