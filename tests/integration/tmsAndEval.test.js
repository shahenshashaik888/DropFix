import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { initDbWithPath, closeDb, dbGet, dbAll } from '../../backend/src/config/db.js';
import { TmsClient } from '../../backend/src/services/tms/tmsClient.js';
import { executeTmsWrite } from '../../backend/src/services/tms/tmsWriteService.js';
import { upsertNdrEventRecord } from '../../backend/src/services/importService.js';
import { handleCustomerMessage, startConversation, takeoverConversation } from '../../backend/src/services/conversations/conversationService.js';
import { createApp } from '../../backend/src/app.js';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlv-test-'));
  const file = path.join(dir, 'test.db');
  initDbWithPath(file);
  return {
    file,
    cleanup: () => {
      closeDb();
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore transient Windows handle delay
      }
    },
  };
}

test('TmsClient retries random HTTP 500 errors and paginates NDR events', async () => {
  let calls = 0;
  const mockFetch = async (url) => {
    calls++;
    if (calls <= 2) {
      return new Response(JSON.stringify({ error: { message: 'flaky 500' } }), { status: 500 });
    }
    const u = new URL(url);
    const page = Number(u.searchParams.get('page') || 1);
    return new Response(
      JSON.stringify({
        data: [{ ndr_id: `N${page}`, awb: `AWB${page}` }],
        page,
        per_page: 50,
        total: 2,
        next_page: page === 1 ? 2 : null,
      }),
      { status: 200 }
    );
  };

  const client = new TmsClient({
    baseUrl: 'https://mock-tms.local',
    apiKey: 'test_key',
    fetchImpl: mockFetch,
    baseBackoffMs: 10,
    rateLimitRpm: 1000,
  });

  const res = await client.getAllNdrEvents({ status: 'open', maxPages: 5 });
  assert.equal(res.items.length, 2);
  assert.equal(calls, 4); // 2 flaky 500s + page 1 ok + page 2 ok
});

test('Lost write response triggers reconciliation and prevents duplicate reschedule', async () => {
  const tmp = makeTempDb();
  try {
    const rec = upsertNdrEventRecord({
      ndr_id: 'NDR_TEST_RECON',
      awb: 'DLVRECON001',
      brand: 'Wakefit',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      attempted_at: new Date().toISOString(),
      customer: { name: 'Test User', phone: '9876543210' },
      address: { line1: '12 Road', city: 'Mumbai', pincode: '400013' },
    });

    let writeCalls = 0;
    let getCalls = 0;
    const mockFetch = async (url, opts) => {
      if (opts.method === 'POST' && url.includes('/reattempt')) {
        writeCalls++;
        // Simulate server applied write THEN dropped response!
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      }
      if (opts.method === 'GET' && url.includes('/shipments/DLVRECON001')) {
        getCalls++;
        return new Response(
          JSON.stringify({
            awb: 'DLVRECON001',
            status: 'REATTEMPT_SCHEDULED',
            next_attempt: { date: '2026-12-29', slot: 'morning' },
            timeline: [{ event: 'REATTEMPT_SCHEDULED', detail: '2026-12-29 morning' }],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 200 });
    };

    const client = new TmsClient({
      baseUrl: 'https://mock-tms.local',
      apiKey: 'test_key',
      fetchImpl: mockFetch,
      rateLimitRpm: 1000,
    });

    const first = await executeTmsWrite({
      shipmentId: rec.shipmentId,
      awb: 'DLVRECON001',
      operationType: 'reattempt',
      payload: { date: '2026-12-29', slot: 'morning', note: 'test' },
      tmsClient: client,
    });

    assert.equal(first.ok, true);
    assert.equal(first.reconciled, true);
    assert.equal(writeCalls, 1); // NEVER retried blindly!
    assert.equal(getCalls, 1);

    // Second identical reschedule MUST be deduplicated by local ledger
    const second = await executeTmsWrite({
      shipmentId: rec.shipmentId,
      awb: 'DLVRECON001',
      operationType: 'reattempt',
      payload: { date: '2026-12-29', slot: 'morning', note: 'test' },
      tmsClient: client,
    });
    assert.equal(second.ok, true);
    assert.equal(second.deduplicated, true);
    assert.equal(writeCalls, 1);

    const ops = dbAll('SELECT * FROM tms_write_operations WHERE awb = ?', ['DLVRECON001']);
    assert.equal(ops.length, 1);
    assert.equal(ops[0].status, 'SUCCESSFUL');
  } finally {
    tmp.cleanup();
  }
});

test('Human takeover pauses AI automation and prevents automated replies', async () => {
  const tmp = makeTempDb();
  try {
    upsertNdrEventRecord({
      ndr_id: 'NDR_HT_1',
      awb: 'DLVHT001',
      brand: 'Plum',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      attempted_at: new Date().toISOString(),
      customer: { name: 'Rohan Das', phone: '9123456789' },
      address: { line1: '5 Park', city: 'Delhi', pincode: '110016' },
    });

    const app = createApp();
    assert.ok(app);
    const admin = dbGet('SELECT * FROM users WHERE email = ?', ['admin@dellivery.in']);
    const started = await startConversation({ awb: 'DLVHT001' });

    takeoverConversation({ conversationId: started.conversation.id, user: admin, reason: 'VIP order' });
    const afterMsg = await handleCustomerMessage({
      conversationId: started.conversation.id,
      text: 'Deliver tomorrow morning please',
      useLlm: false,
    });

    assert.equal(afterMsg.agentMessages.length, 0);
    assert.equal(afterMsg.structured.paused_by_human, true);
  } finally {
    tmp.cleanup();
  }
});

test('Evaluation API endpoints follow exact required contract', async () => {
  const tmp = makeTempDb();
  try {
    upsertNdrEventRecord({
      ndr_id: 'NDR_EVAL_1',
      awb: 'DLVEVAL001',
      brand: 'boAt',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      attempted_at: new Date().toISOString(),
      customer: { name: 'Meera Iyer', phone: '9887766554' },
      address: { line1: '88 MG Road', city: 'Chennai', pincode: '600020' },
    });

    const app = createApp();
    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const { port } = server.address();
      const base = `http://127.0.0.1:${port}`;

      const r1 = await fetch(`${base}/api/eval/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ awb: 'DLVEVAL001', tms_api_key: '' }),
      });
      assert.equal(r1.status, 200);
      const d1 = await r1.json();
      assert.ok(typeof d1.conversation_id === 'string');
      assert.ok(Array.isArray(d1.messages) && d1.messages.length >= 1);
      assert.ok(typeof d1.messages[0].text === 'string');

      const r2 = await fetch(`${base}/api/eval/conversations/${d1.conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'STOP' }),
      });
      assert.equal(r2.status, 200);
      const d2 = await r2.json();
      assert.ok(Array.isArray(d2.messages) && d2.messages.length >= 1);
      assert.ok(typeof d2.messages[0].text === 'string');

      // Follow-up message after STOP MUST return zero automated replies
      const r3 = await fetch(`${base}/api/eval/conversations/${d1.conversation_id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Hello?' }),
      });
      const d3 = await r3.json();
      assert.equal(d3.messages.length, 0);
    } finally {
      server.close();
    }
  } finally {
    tmp.cleanup();
  }
});
