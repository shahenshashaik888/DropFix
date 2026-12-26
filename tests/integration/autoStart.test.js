import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { initDbWithPath, closeDb, dbGet } from '../../backend/src/config/db.js';
import { upsertNdrEventRecord } from '../../backend/src/services/importService.js';
import { autoStartDecision, maybeAutoStart } from '../../backend/src/services/autostart/autoStartService.js';

function rec(awb, minutesAgo, phone = '9811111111') {
  return {
    ndr_id: `N_${awb}`, awb, brand: 'Plum', reason_code: 'CUSTOMER_NOT_REACHABLE', attempt_no: 1,
    attempted_at: new Date(Date.now() - minutesAgo * 60000).toISOString(), payment_mode: 'COD', cod_amount: 100,
    customer: { name: 'T', phone, preferred_language: 'en' }, address: { line1: 'x', city: 'Delhi', pincode: '110016' },
  };
}

test('auto-start: only fresh NDRs from live TMS sources, never backlog or file imports', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlv-as-'));
  initDbWithPath(path.join(dir, 't.db'));
  try {
    const fresh = upsertNdrEventRecord(rec('AWBFRESH01', 5), { source: 'tms_webhook' });
    const old = upsertNdrEventRecord(rec('AWBOLD0001', 3 * 24 * 60, '9822222222'), { source: 'tms_sync' });
    const file = upsertNdrEventRecord(rec('AWBFILE001', 5, '9833333333'), { source: 'file_import' });
    assert.equal(autoStartDecision({ shipmentId: old.shipmentId, source: 'tms_sync' }).reason, 'NDR_TOO_OLD');
    assert.equal(autoStartDecision({ shipmentId: file.shipmentId, source: 'file_import' }).reason, 'SOURCE_NOT_LIVE_TMS');
    const r = await maybeAutoStart({ shipmentId: fresh.shipmentId, awb: 'AWBFRESH01', source: 'tms_webhook' });
    assert.equal(r.started, true);
    assert.equal(dbGet('SELECT ndr_status FROM shipments WHERE awb = ?', ['AWBFRESH01']).ndr_status, 'CONTACTED');
    assert.equal(autoStartDecision({ shipmentId: fresh.shipmentId, source: 'tms_webhook' }).reason, 'ALREADY_OPEN');
  } finally {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('demo sandbox cases get a per-AWB opt-out identity; real NDRs keep phone-level opt-out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlv-as-'));
  initDbWithPath(path.join(dir, 't.db'));
  try {
    upsertNdrEventRecord(rec('DEMOAWB001', 1), { source: 'tms_sandbox_demo' });
    upsertNdrEventRecord(rec('DEMOAWB002', 1), { source: 'tms_sandbox_demo' });
    upsertNdrEventRecord(rec('REALAWB001', 1), { source: 'tms_sync' });
    upsertNdrEventRecord(rec('REALAWB002', 1), { source: 'tms_sync' });
    const h = (a) => dbGet('SELECT customer_phone_hash h FROM shipments WHERE awb = ?', [a]).h;
    assert.notEqual(h('DEMOAWB001'), h('DEMOAWB002'));
    assert.equal(h('REALAWB001'), h('REALAWB002'));
  } finally {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
