import crypto from 'node:crypto';
import { addTimelineEvent, dbGet, dbRun, nowIso, parseJson, toJson, uid } from '../../config/db.js';
import { logger } from '../../config/logger.js';
import { defaultTmsClient, TmsError } from './tmsClient.js';
import { emitEvent } from '../realtime.js';

function canonicalJson(obj) {
  if (obj == null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function buildIdempotencyKey(awb, operationType, payload) {
  const raw = `${awb}:${operationType}:${canonicalJson(payload)}`;
  const hash = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 28);
  return `dlv_${operationType}_${hash}`;
}

function endpointForOperation(awb, operationType) {
  const encoded = encodeURIComponent(awb);
  switch (operationType) {
    case 'reattempt':
      return `/v1/shipments/${encoded}/reattempt`;
    case 'address':
      return `/v1/shipments/${encoded}/address`;
    case 'payment_mode':
      return `/v1/shipments/${encoded}/payment-mode`;
    case 'rto':
      return `/v1/shipments/${encoded}/rto`;
    case 'opt_out':
      return `/v1/shipments/${encoded}/opt-out`;
    default:
      throw new Error(`Unsupported TMS operation type: ${operationType}`);
  }
}

/**
 * Verifies whether a TMS write already took effect on the shipment record
 * after an ambiguous timeout / dropped response.
 */
function checkStateMatchesOperation(tmsShipment, operationType, payload) {
  if (!tmsShipment || typeof tmsShipment !== 'object') return false;
  const status = String(tmsShipment.status || '').toUpperCase();
  const timeline = Array.isArray(tmsShipment.timeline) ? tmsShipment.timeline : [];

  switch (operationType) {
    case 'reattempt': {
      const na = tmsShipment.next_attempt;
      if (na && na.date === payload.date && (!payload.slot || na.slot === payload.slot)) return true;
      return timeline.some(
        (t) =>
          /REATTEMPT|RESCHED/i.test(String(t.event || '')) &&
          String(t.detail || '').includes(payload.date)
      );
    }
    case 'address': {
      const addr = tmsShipment.address;
      if (addr && addr.pincode === payload.pincode && (!payload.line1 || addr.line1 === payload.line1)) return true;
      return timeline.some(
        (t) => /ADDRESS/i.test(String(t.event || '')) && String(t.detail || '').includes(payload.pincode)
      );
    }
    case 'payment_mode': {
      if (String(tmsShipment.payment_mode || '').toLowerCase() === String(payload.mode || 'prepaid').toLowerCase()) {
        return true;
      }
      return timeline.some((t) => /PAYMENT|PREPAID/i.test(String(t.event || '')));
    }
    case 'rto': {
      if (/RTO/i.test(status)) return true;
      return timeline.some((t) => /RTO/i.test(String(t.event || '')));
    }
    case 'opt_out': {
      if (tmsShipment.opted_out === true) return true;
      return timeline.some((t) => /OPT_?OUT/i.test(String(t.event || '')));
    }
    default:
      return false;
  }
}

async function invokeTmsWrite(client, awb, operationType, payload, idempotencyKey) {
  switch (operationType) {
    case 'reattempt':
      return client.scheduleReattempt(awb, payload, idempotencyKey);
    case 'address':
      return client.updateAddress(awb, payload, idempotencyKey);
    case 'payment_mode':
      return client.switchPaymentMode(awb, payload.mode || 'prepaid', idempotencyKey);
    case 'rto':
      return client.markRto(awb, payload.reason, idempotencyKey);
    case 'opt_out':
      return client.markOptOut(awb, idempotencyKey);
    default:
      throw new Error(`Unsupported TMS operation type: ${operationType}`);
  }
}

function applyConfirmedShipmentUpdate(shipmentId, awb, operationType, payload, responseData) {
  const now = nowIso();
  if (operationType === 'reattempt') {
    dbRun(
      `UPDATE shipments SET ndr_status='RESCHEDULED', ai_agent_status='COMPLETED', tms_status='REATTEMPT_SCHEDULED',
        next_attempt_date=?, next_attempt_slot=?, resolved_at=?, updated_at=? WHERE id=?`,
      [payload.date, payload.slot, now, now, shipmentId]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_CONFIRMED',
      title: 'Re-attempt confirmed by TMS',
      description: `Scheduled for ${payload.date} (${payload.slot})`,
      status: 'success',
      actor: 'tms',
      metadata: { operationType, payload },
    });
  } else if (operationType === 'address') {
    dbRun(
      `UPDATE shipments SET address_line1=?, landmark=?, city=COALESCE(?, city), pincode=?,
        ndr_status='RESOLVED', ai_agent_status='COMPLETED', tms_status='ADDRESS_UPDATED', resolved_at=?, updated_at=? WHERE id=?`,
      [payload.line1, payload.landmark || null, payload.city || null, payload.pincode, now, now, shipmentId]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_CONFIRMED',
      title: 'Corrected address confirmed by TMS',
      description: `PIN ${payload.pincode}${payload.landmark ? `, landmark: ${payload.landmark}` : ''}`,
      status: 'success',
      actor: 'tms',
      metadata: { operationType, pincode: payload.pincode },
    });
  } else if (operationType === 'payment_mode') {
    dbRun(
      `UPDATE shipments SET payment_mode='PREPAID', ndr_status='RESOLVED', ai_agent_status='COMPLETED',
        tms_status='PREPAID_LINK_SENT', resolved_at=?, updated_at=? WHERE id=?`,
      [now, now, shipmentId]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_CONFIRMED',
      title: 'Prepaid payment switch confirmed by TMS',
      description: responseData?.payment_link ? 'Secure payment link issued by TMS' : 'Payment mode updated to prepaid',
      status: 'success',
      actor: 'tms',
      metadata: { operationType, mode: 'prepaid' },
    });
  } else if (operationType === 'rto') {
    dbRun(
      `UPDATE shipments SET ndr_status='RTO_CONFIRMED', ai_agent_status='COMPLETED', tms_status='RTO',
        resolved_at=?, updated_at=? WHERE id=?`,
      [now, now, shipmentId]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_CONFIRMED',
      title: 'RTO confirmed by TMS',
      description: payload.reason || 'Customer declined delivery',
      status: 'danger',
      actor: 'tms',
      metadata: { operationType, reason: payload.reason },
    });
  } else if (operationType === 'opt_out') {
    dbRun(
      `UPDATE shipments SET opted_out=1, ndr_status='OPTED_OUT', ai_agent_status='OPTED_OUT', updated_at=? WHERE id=?`,
      [now, shipmentId]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_CONFIRMED',
      title: 'Customer opt-out confirmed by TMS',
      description: 'Automated communication permanently suppressed',
      status: 'warning',
      actor: 'tms',
      metadata: { operationType },
    });
  }
}

/**
 * Idempotent TMS write-back with local ledger + safe reconciliation after ambiguous timeouts.
 */
export async function executeTmsWrite({
  shipmentId,
  awb,
  operationType,
  payload,
  tmsApiKey = null,
  tmsClient = null,
  actor = 'ai_agent',
}) {
  const client = tmsClient || defaultTmsClient.withApiKey(tmsApiKey);
  const idempotencyKey = buildIdempotencyKey(awb, operationType, payload);
  const endpoint = endpointForOperation(awb, operationType);
  const now = nowIso();

  // Step 1: Check existing ledger record
  let op = dbGet('SELECT * FROM tms_write_operations WHERE idempotency_key = ?', [idempotencyKey]);
  if (op) {
    if (op.status === 'SUCCESSFUL') {
      logger.info('Skipped duplicate TMS write via idempotency ledger', { awb, operationType, idempotencyKey });
      return {
        ok: true,
        deduplicated: true,
        status: 'SUCCESSFUL',
        operationId: op.id,
        idempotencyKey,
        data: parseJson(op.response_payload, {}),
      };
    }

    // If previously ambiguous, reconcile BEFORE deciding to retry
    if (op.status === 'RECONCILIATION_REQUIRED') {
      const reconciled = await reconcileOperation(op.id, client, shipmentId, awb);
      if (reconciled.reconciled) {
        return {
          ok: true,
          deduplicated: true,
          reconciled: true,
          status: 'SUCCESSFUL',
          operationId: op.id,
          idempotencyKey,
          data: reconciled.data,
        };
      }
    }
  } else {
    const opId = uid('tmsop');
    dbRun(
      `INSERT INTO tms_write_operations
       (id, shipment_id, awb, operation_type, endpoint, idempotency_key, request_payload, status, attempt_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)`,
      [opId, shipmentId, awb, operationType, endpoint, idempotencyKey, toJson(payload), now, now]
    );
    op = dbGet('SELECT * FROM tms_write_operations WHERE id = ?', [opId]);
  }

  // Step 2: Mark PROCESSING and record timeline initiation
  dbRun(
    `UPDATE tms_write_operations SET status='PROCESSING', attempt_count=attempt_count+1, updated_at=? WHERE id=?`,
    [nowIso(), op.id]
  );
  addTimelineEvent({
    shipmentId,
    awb,
    eventType: 'TMS_WRITE_INITIATED',
    title: `TMS update initiated (${operationType})`,
    description: `Idempotency key: ${idempotencyKey.slice(0, 18)}…`,
    status: 'pending',
    actor,
    metadata: { operationType, endpoint },
  });

  // Step 3: Execute write with safe reconciliation on ambiguous failure
  try {
    const result = await invokeTmsWrite(client, awb, operationType, payload, idempotencyKey);
    const doneAt = nowIso();
    dbRun(
      `UPDATE tms_write_operations SET status='SUCCESSFUL', response_payload=?, last_http_status=?, last_error=NULL, confirmed_at=?, updated_at=? WHERE id=?`,
      [toJson(result.data), result.status, doneAt, doneAt, op.id]
    );
    applyConfirmedShipmentUpdate(shipmentId, awb, operationType, payload, result.data);
    emitEvent('tms:write_confirmed', { awb, operationType, status: 'SUCCESSFUL', operationId: op.id });
    return {
      ok: true,
      deduplicated: false,
      status: 'SUCCESSFUL',
      operationId: op.id,
      idempotencyKey,
      data: result.data,
    };
  } catch (err) {
    const isAmbiguous = err instanceof TmsError && err.ambiguous;
    if (isAmbiguous) {
      dbRun(
        `UPDATE tms_write_operations SET status='RECONCILIATION_REQUIRED', last_http_status=?, last_error=?, updated_at=? WHERE id=?`,
        [err.status || null, err.message, nowIso(), op.id]
      );
      addTimelineEvent({
        shipmentId,
        awb,
        eventType: 'TMS_RECONCILIATION_REQUIRED',
        title: `TMS response lost — reconciling (${operationType})`,
        description: 'Checking actual TMS shipment state before retrying to avoid duplicate update.',
        status: 'warning',
        actor: 'system',
        metadata: { operationType, error: err.message },
      });

      const reconciled = await reconcileOperation(op.id, client, shipmentId, awb);
      if (reconciled.reconciled) {
        return {
          ok: true,
          reconciled: true,
          status: 'SUCCESSFUL',
          operationId: op.id,
          idempotencyKey,
          data: reconciled.data,
        };
      }

      // Confirmed NOT applied in TMS → one safe retry with the exact same Idempotency-Key
      if (reconciled.safeToRetry) {
        try {
          dbRun(`UPDATE tms_write_operations SET status='PROCESSING', attempt_count=attempt_count+1, updated_at=? WHERE id=?`, [nowIso(), op.id]);
          const retryResult = await invokeTmsWrite(client, awb, operationType, payload, idempotencyKey);
          const doneAt = nowIso();
          dbRun(
            `UPDATE tms_write_operations SET status='SUCCESSFUL', response_payload=?, last_http_status=?, last_error=NULL, confirmed_at=?, reconciled_at=?, updated_at=? WHERE id=?`,
            [toJson(retryResult.data), retryResult.status, doneAt, doneAt, doneAt, op.id]
          );
          applyConfirmedShipmentUpdate(shipmentId, awb, operationType, payload, retryResult.data);
          emitEvent('tms:write_confirmed', { awb, operationType, status: 'SUCCESSFUL', operationId: op.id, retriedAfterReconcile: true });
          return {
            ok: true,
            retriedAfterReconcile: true,
            status: 'SUCCESSFUL',
            operationId: op.id,
            idempotencyKey,
            data: retryResult.data,
          };
        } catch (retryErr) {
          dbRun(
            `UPDATE tms_write_operations SET status='RECONCILIATION_REQUIRED', last_http_status=?, last_error=?, updated_at=? WHERE id=?`,
            [retryErr.status || null, retryErr.message, nowIso(), op.id]
          );
          emitEvent('tms:write_failed', { awb, operationType, status: 'RECONCILIATION_REQUIRED', operationId: op.id });
          return {
            ok: false,
            status: 'RECONCILIATION_REQUIRED',
            operationId: op.id,
            idempotencyKey,
            error: retryErr.message,
          };
        }
      }

      emitEvent('tms:write_failed', { awb, operationType, status: 'RECONCILIATION_REQUIRED', operationId: op.id });
      return {
        ok: false,
        status: 'RECONCILIATION_REQUIRED',
        operationId: op.id,
        idempotencyKey,
        error: err.message,
      };
    }

    // Definite failure (e.g., 4xx validation or exhausted 5xx)
    dbRun(
      `UPDATE tms_write_operations SET status='FAILED', last_http_status=?, last_error=?, updated_at=? WHERE id=?`,
      [err.status || null, err.message, nowIso(), op.id]
    );
    addTimelineEvent({
      shipmentId,
      awb,
      eventType: 'TMS_WRITE_FAILED',
      title: `TMS update failed (${operationType})`,
      description: err.message,
      status: 'danger',
      actor: 'tms',
      metadata: { operationType, httpStatus: err.status || null },
    });
    emitEvent('tms:write_failed', { awb, operationType, status: 'FAILED', operationId: op.id, error: err.message });
    return {
      ok: false,
      status: 'FAILED',
      operationId: op.id,
      idempotencyKey,
      error: err.message,
      httpStatus: err.status || null,
    };
  }
}

export async function reconcileOperation(operationId, tmsClient = defaultTmsClient, shipmentId = null, awb = null) {
  const op = dbGet('SELECT * FROM tms_write_operations WHERE id = ?', [operationId]);
  if (!op) return { reconciled: false, safeToRetry: false };

  const targetAwb = awb || op.awb;
  const targetShipmentId = shipmentId || op.shipment_id;
  const payload = parseJson(op.request_payload, {});

  try {
    const { data: tmsShipment } = await tmsClient.getShipment(targetAwb);
    const applied = checkStateMatchesOperation(tmsShipment, op.operation_type, payload);
    const now = nowIso();

    if (applied) {
      dbRun(
        `UPDATE tms_write_operations SET status='SUCCESSFUL', response_payload=?, last_error=NULL, reconciled_at=?, confirmed_at=?, updated_at=? WHERE id=?`,
        [toJson({ reconciled: true, shipment: tmsShipment }), now, now, now, op.id]
      );
      applyConfirmedShipmentUpdate(targetShipmentId, targetAwb, op.operation_type, payload, tmsShipment);
      addTimelineEvent({
        shipmentId: targetShipmentId,
        awb: targetAwb,
        eventType: 'TMS_RECONCILED',
        title: `Reconciled ${op.operation_type} as already applied`,
        description: 'Duplicate write prevented after verifying live TMS state.',
        status: 'success',
        actor: 'system',
      });
      return { reconciled: true, safeToRetry: false, data: tmsShipment };
    }

    return { reconciled: false, safeToRetry: true, data: tmsShipment };
  } catch (err) {
    logger.warn('TMS reconciliation lookup failed', { awb: targetAwb, operationId, error: err.message });
    return { reconciled: false, safeToRetry: false, error: err.message };
  }
}
