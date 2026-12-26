import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { createDemoRun, DEMO_SCENARIOS, getDemoRun } from '../services/demo/demoRunner.js';
import { addAuditLog } from '../config/db.js';

const router = Router();
router.use(requireAuth);

router.get('/scenarios', (_req, res) => {
  res.json({ data: DEMO_SCENARIOS.map((s, i) => ({ seq: i + 1, scenario: s.scenario, label: s.label, reason_code: s.reason_code, language: s.language })) });
});

router.post('/run', requireRole('ADMIN', 'OPS_MANAGER'), (req, res) => {
  const runId = createDemoRun(req.user);
  addAuditLog({ userId: req.user.id, action: 'DEMO_RUN_STARTED', entityType: 'demo_run', entityId: runId, ipAddress: req.ip });
  res.status(202).json({ runId });
});

router.get('/runs/latest', (_req, res) => {
  res.json(getDemoRun(null) || { run: null, cases: [], ledger: [] });
});

router.get('/runs/:id', (req, res) => {
  const r = getDemoRun(req.params.id);
  if (!r) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Demo run not found' } });
  res.json(r);
});

export default router;
