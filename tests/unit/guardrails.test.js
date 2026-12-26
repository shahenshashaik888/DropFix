import test from 'node:test';
import assert from 'node:assert/strict';
import { processCustomerTurn } from '../../backend/src/services/ai/agentOrchestrator.js';
import { maskName, maskPhone, maskPiiInText } from '../../backend/src/utils/pii.js';
import { isSundayDateString, resolveValidReattemptDate } from '../../backend/src/utils/dates.js';

const BASE_MONDAY = new Date('2026-12-28T06:00:00.000Z'); // Monday IST
const BASE_SATURDAY = new Date('2026-12-26T06:00:00.000Z'); // Saturday IST

const shipment = {
  awb: 'DLVTEST100',
  brand_name: 'Wakefit',
  city: 'Bengaluru',
  address_line1: '10 Main St',
  pincode: '560001',
  language: 'en',
};

test('PII masking redacts phone numbers, emails, names, and TMS keys', () => {
  assert.equal(maskPhone('9876543210'), '******3210');
  assert.equal(maskName('Kavya Sharma'), 'Ka*** Sh****');
  const masked = maskPiiInText('Call me on 9876543210 or test@example.com with tms_abcdef1234567890');
  assert.ok(!masked.includes('9876543210'));
  assert.ok(!masked.includes('test@example.com'));
  assert.ok(!masked.includes('tms_abcdef1234567890'));
});

test('Sunday re-attempt date automatically shifts to valid non-Sunday within IST window', () => {
  // Saturday + 1 day = Sunday -> must shift away from Sunday!
  const res = resolveValidReattemptDate(1, BASE_SATURDAY);
  assert.equal(res.adjustedFromSunday, true);
  assert.equal(isSundayDateString(res.date), false);
});

test('Invalid 5-digit PIN and unserviceable PIN are rejected before address acceptance', async () => {
  const checkPin = async (p) => ({ valid: /^[1-9]\d{5}$/.test(p), serviceable: p !== '999999' });

  const r1 = await processCustomerTurn({
    text: 'Address galat hai. Flat 12, Shanti Nagar, SBI ATM ke paas, pincode 41102',
    shipment,
    ndrReasonCode: 'ADDRESS_ISSUE',
    checkPincode: checkPin,
    useLlm: false,
    baseDate: BASE_MONDAY,
  });
  assert.equal(r1.tms_action, null);
  assert.equal(r1.extracted_data.rejected_pincode, '41102');

  const r2 = await processCustomerTurn({
    text: 'Sorry 999999 hai',
    shipment,
    ndrReasonCode: 'ADDRESS_ISSUE',
    contextState: r1.context_state,
    checkPincode: checkPin,
    useLlm: false,
    baseDate: BASE_MONDAY,
  });
  assert.equal(r2.tms_action, null);
  assert.equal(r2.extracted_data.serviceable, false);

  const r3 = await processCustomerTurn({
    text: '560038',
    shipment,
    ndrReasonCode: 'ADDRESS_ISSUE',
    contextState: r2.context_state,
    checkPincode: checkPin,
    useLlm: false,
    baseDate: BASE_MONDAY,
  });
  assert.equal(r3.pending_confirmation?.operationType, 'address');
  assert.equal(r3.pending_confirmation?.payload?.pincode, '560038');
});

test('STOP immediately triggers opt-out; abuse closes politely with NO TMS write-back', async () => {
  const stopRes = await processCustomerTurn({
    text: 'STOP',
    shipment,
    ndrReasonCode: 'CUSTOMER_NOT_REACHABLE',
    useLlm: false,
  });
  assert.equal(stopRes.intent, 'opt_out');
  assert.equal(stopRes.tms_action?.operationType, 'opt_out');

  const abuseRes = await processCustomerTurn({
    text: 'You people are useless idiots, stop wasting my time',
    shipment,
    ndrReasonCode: 'CUSTOMER_NOT_REACHABLE',
    useLlm: false,
  });
  assert.equal(abuseRes.intent, 'abuse');
  assert.equal(abuseRes.tms_action, null);
  assert.equal(abuseRes.requires_human, true);
  assert.equal(abuseRes.conversation_complete, true);
});

test('Customer claiming did not order flags human verification and asks confirmation before RTO', async () => {
  const t1 = await processCustomerTurn({
    text: 'I never ordered this. Cancel it.',
    shipment,
    ndrReasonCode: 'CUSTOMER_REFUSED',
    useLlm: false,
  });
  assert.equal(t1.outcome, 'CUSTOMER_CLAIMED_NOT_ORDERED');
  assert.equal(t1.requires_human, true);
  assert.equal(t1.tms_action, null);
  assert.equal(t1.pending_confirmation?.operationType, 'rto');

  const t2 = await processCustomerTurn({
    text: 'Yes, correct',
    shipment,
    ndrReasonCode: 'CUSTOMER_REFUSED',
    pendingConfirmation: t1.pending_confirmation,
    useLlm: false,
  });
  assert.equal(t2.tms_action?.operationType, 'rto');
});

test('Multilingual reattempt extraction works in English, Hinglish, Hindi, and Tamil', async () => {
  const cases = [
    ['en', 'Deliver tomorrow morning please', 'morning'],
    ['hinglish', 'parso dopahar theek hai', 'afternoon'],
    ['hi', 'कल शाम को भेज दीजिए।', 'evening'],
    ['ta', 'நாளை காலை வாருங்கள்.', 'morning'],
  ];
  for (const [lang, msg, expectedSlot] of cases) {
    const r1 = await processCustomerTurn({ text: msg, shipment, ndrReasonCode: 'CUSTOMER_NOT_REACHABLE', useLlm: false, baseDate: BASE_MONDAY });
    assert.equal(r1.language_code, lang, `Expected lang ${lang} for "${msg}"`);
    assert.equal(r1.extracted_data.slot, expectedSlot);
  }
});
