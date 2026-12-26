import { Router } from 'express';
import { dbAll, dbGet } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';

const router = Router();
router.use(requireAuth);

function buildDateFilter(query, column = 'created_at') {
  const range = String(query.range || 'all').toLowerCase();
  const now = new Date();
  let from = null;
  let to = null;

  if (range === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    from = start.toISOString();
  } else if (range === '7d') {
    from = new Date(now.getTime() - 7 * 86400_000).toISOString();
  } else if (range === '30d') {
    from = new Date(now.getTime() - 30 * 86400_000).toISOString();
  } else if (range === 'custom') {
    if (query.from) from = new Date(query.from).toISOString();
    if (query.to) {
      const end = new Date(query.to);
      end.setHours(23, 59, 59, 999);
      to = end.toISOString();
    }
  }

  const clauses = [];
  const params = [];
  if (from) {
    clauses.push(`${column} >= ?`);
    params.push(from);
  }
  if (to) {
    clauses.push(`${column} <= ?`);
    params.push(to);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

router.get('/metrics', (req, res) => {
  const { where, params } = buildDateFilter(req.query, 'created_at');
  const totalNdr = dbGet(`SELECT COUNT(*) AS c FROM shipments ${where}`, params)?.c || 0;
  const contacted = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status != 'PENDING'`,
    params
  )?.c || 0;
  const rescued = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status IN ('RESCHEDULED','RESOLVED')`,
    params
  )?.c || 0;
  const rtoConfirmed = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status = 'RTO_CONFIRMED'`,
    params
  )?.c || 0;
  const humanTakeover = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status = 'HUMAN_TAKEOVER'`,
    params
  )?.c || 0;
  const optedOut = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status = 'OPTED_OUT'`,
    params
  )?.c || 0;
  const pending = dbGet(
    `SELECT COUNT(*) AS c FROM shipments ${where ? `${where} AND` : 'WHERE'} ndr_status = 'PENDING'`,
    params
  )?.c || 0;

  const avgResRow = dbGet(`SELECT AVG(resolution_secs) AS avg_s FROM recovery_outcomes WHERE resolution_secs IS NOT NULL`);
  const avgResolutionSecs = Math.round(avgResRow?.avg_s || 0);

  // Use average configured RTO cost across brands (initial configurable range ₹150-₹200)
  const costRow = dbGet(`SELECT AVG(rto_cost_per_shipment) AS avg_cost FROM brand_configurations`);
  const rtoCostInr = Math.round(costRow?.avg_cost || env.DEFAULT_RTO_COST_INR);
  const estimatedSavingsInr = rescued * rtoCostInr;

  const resolvedTotal = rescued + rtoConfirmed + optedOut;
  const rescueSuccessPct = resolvedTotal > 0 ? Number(((rescued / resolvedTotal) * 100).toFixed(1)) : 0;

  const tmsOpsFailed = dbGet(
    `SELECT COUNT(*) AS c FROM tms_write_operations WHERE status IN ('FAILED','RECONCILIATION_REQUIRED')`
  )?.c || 0;

  res.json({
    totalNdrEvents: totalNdr,
    customersContacted: contacted,
    successfullyResolved: resolvedTotal,
    rescuedDeliveries: rescued,
    rtoConfirmed,
    humanTakeover,
    optedOut,
    pending,
    rescueSuccessPct,
    avgResolutionSecs,
    rtoCostPerShipmentInr: rtoCostInr,
    estimatedCostSavingsInr: estimatedSavingsInr,
    tmsOpsNeedingAttention: tmsOpsFailed,
  });
});

router.get('/charts', (req, res) => {
  const { where, params } = buildDateFilter(req.query, 'attempted_at');

  const ndrOverTime = dbAll(
    `SELECT substr(attempted_at, 1, 10) AS date, COUNT(*) AS ndr_count
     FROM ndr_events ${where}
     GROUP BY substr(attempted_at, 1, 10)
     ORDER BY date ASC
     LIMIT 30`,
    params
  );

  const shipFilter = buildDateFilter(req.query, 'created_at');
  // Outcomes only: a shipment counts on the day it was resolved with a TMS-confirmed result.
  // Pending / contacted / human-takeover cases are not results and are deliberately excluded.
  const resFilter = buildDateFilter(req.query, 'resolved_at');
  const dailyRecovery = dbAll(
    `SELECT substr(resolved_at, 1, 10) AS date,
            SUM(CASE WHEN ndr_status IN ('RESCHEDULED','RESOLVED') THEN 1 ELSE 0 END) AS rescued,
            SUM(CASE WHEN ndr_status = 'RTO_CONFIRMED' THEN 1 ELSE 0 END) AS rto
     FROM shipments
     ${resFilter.where ? `${resFilter.where} AND` : 'WHERE'} resolved_at IS NOT NULL AND ndr_status IN ('RESCHEDULED','RESOLVED','RTO_CONFIRMED')
     GROUP BY substr(resolved_at, 1, 10)
     ORDER BY date ASC
     LIMIT 30`,
    resFilter.params
  );

  const failureReasons = dbAll(
    `SELECT reason_code, reason_label AS name, COUNT(*) AS value
     FROM ndr_events ${where}
     GROUP BY reason_code, reason_label
     ORDER BY value DESC`,
    params
  );

  const languageDistribution = dbAll(
    `SELECT language, COUNT(*) AS value
     FROM shipments ${shipFilter.where}
     GROUP BY language
     ORDER BY value DESC`,
    shipFilter.params
  );

  const brandPerformance = dbAll(
    `SELECT brand_name AS brand,
            COUNT(*) AS total,
            SUM(CASE WHEN ndr_status IN ('RESCHEDULED','RESOLVED') THEN 1 ELSE 0 END) AS rescued,
            SUM(CASE WHEN ndr_status = 'RTO_CONFIRMED' THEN 1 ELSE 0 END) AS rto
     FROM shipments ${shipFilter.where}
     GROUP BY brand_name
     ORDER BY total DESC
     LIMIT 10`,
    shipFilter.params
  );

  const statusBreakdown = dbAll(
    `SELECT ndr_status AS status, COUNT(*) AS count
     FROM shipments ${shipFilter.where}
     GROUP BY ndr_status`,
    shipFilter.params
  );

  const outcomeCounts = dbAll(
    `SELECT outcome_type AS outcome, COUNT(*) AS count, SUM(CASE WHEN confirmed_by_tms=1 THEN 1 ELSE 0 END) AS confirmed
     FROM recovery_outcomes
     GROUP BY outcome_type
     ORDER BY count DESC`
  );

  const aiTotalConvs = dbGet(`SELECT COUNT(*) AS c FROM conversations WHERE is_eval = 0`)?.c || 0;
  const aiCompleted = dbGet(`SELECT COUNT(*) AS c FROM conversations WHERE is_eval = 0 AND state IN ('RESOLVED','OPTED_OUT')`)?.c || 0;
  const aiEscalated = dbGet(`SELECT COUNT(*) AS c FROM conversations WHERE is_eval = 0 AND state = 'HUMAN_TAKEOVER'`)?.c || 0;

  res.json({
    ndrOverTime,
    dailyRecovery,
    failureReasons,
    languageDistribution,
    brandPerformance,
    statusBreakdown,
    outcomeCounts,
    aiAgentPerformance: {
      totalConversations: aiTotalConvs,
      resolvedByAi: aiCompleted,
      escalatedToHuman: aiEscalated,
      successRatePct: aiTotalConvs > 0 ? Number(((aiCompleted / aiTotalConvs) * 100).toFixed(1)) : 0,
    },
  });
});

export default router;
