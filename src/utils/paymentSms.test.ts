import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchPendingPaymentRequest,
  normalizeTransactionId,
  parsePaymentSms,
  toTxDocKey,
  validateCheckoutRequestInput,
} from './paymentSms';

test('normalizeTransactionId and toTxDocKey produce canonical uppercase Firestore keys', () => {
  assert.equal(normalizeTransactionId('  mp-2412.ab 99 '), 'MP2412AB99');
  assert.equal(toTxDocKey('mp-2412.ab 99'), 'TX_MP2412AB99');
  assert.equal(toTxDocKey('ab'), '');
});

test('parsePaymentSms extracts M-Pesa / MTN MoMo alerts accurately', () => {
  const mpesa = parsePaymentSms(
    'UBX9K2M14P Confirmed. You have received TZS 25,000 from JOHN DOE 255712345678 on 27/12/2026 at 10:15 AM.'
  );
  assert.equal(mpesa.method, 'momo');
  assert.equal(mpesa.provider, 'M-Pesa');
  assert.equal(mpesa.amount, 25000);
  assert.equal(mpesa.currency, 'TZS');
  assert.equal(mpesa.transactionId, 'UBX9K2M14P');
  assert.equal(mpesa.txKey, 'TX_UBX9K2M14P');
  assert.equal(mpesa.senderPhone, '255712345678');
  assert.ok(mpesa.senderName.includes('JOHN DOE'));

  const mtn = parsePaymentSms(
    'You have received USD 9.00 from Albano (+255755001122). Financial Transaction Id: 10984736251 on 2026-12-27 12:30.'
  );
  assert.equal(mtn.method, 'momo');
  assert.equal(mtn.provider, 'MTN MoMo');
  assert.equal(mtn.amount, 9);
  assert.equal(mtn.currency, 'USD');
  assert.equal(mtn.transactionId, '10984736251');
  assert.equal(mtn.senderPhone, '+255755001122');
});

test('parsePaymentSms extracts Bank transfer alerts accurately', () => {
  const bank = parsePaymentSms(
    'CRDB Alert: Your account has been credited with TZS 25,000.00 from JANE SMITH Ref: CRDB8839201 on 27/12/2026 09:40.'
  );
  assert.equal(bank.method, 'bank');
  assert.equal(bank.provider, 'CRDB Bank');
  assert.equal(bank.amount, 25000);
  assert.equal(bank.currency, 'TZS');
  assert.equal(bank.transactionId, 'CRDB8839201');
  assert.equal(bank.txKey, 'TX_CRDB8839201');
  assert.ok(bank.senderName.includes('JANE SMITH'));
});

test('matchPendingPaymentRequest requires EXACT transactionId AND EXACT amount', () => {
  const pending = [
    {
      id: 'TX_UBX9K2M14P',
      user_id: 'u1',
      transaction_id: 'ubx9k2m14p',
      amount: 25000,
      status: 'pending',
    },
    {
      id: 'TX_OLD123',
      user_id: 'u2',
      transaction_id: 'OLD123',
      amount: 9,
      status: 'approved',
    },
  ];

  // Exact match succeeds
  const exactSms = parsePaymentSms(
    'UBX9K2M14P Confirmed. You have received TZS 25,000 from JOHN DOE 255712345678 on 27/12/2026.'
  );
  assert.equal(matchPendingPaymentRequest(exactSms, pending)?.id, 'TX_UBX9K2M14P');

  // Wrong amount MUST NOT match
  const wrongAmtSms = parsePaymentSms(
    'UBX9K2M14P Confirmed. You have received TZS 24,999 from JOHN DOE 255712345678 on 27/12/2026.'
  );
  assert.equal(matchPendingPaymentRequest(wrongAmtSms, pending), null);

  // Wrong TX ID MUST NOT match
  const wrongTxSms = parsePaymentSms(
    'UBX9K2M99Z Confirmed. You have received TZS 25,000 from JOHN DOE 255712345678 on 27/12/2026.'
  );
  assert.equal(matchPendingPaymentRequest(wrongTxSms, pending), null);

  // Already approved request MUST NOT match again
  const approvedSms = parsePaymentSms(
    'You have received USD 9.00. Ref: OLD123 on 2026-12-27.'
  );
  assert.equal(matchPendingPaymentRequest(approvedSms, pending), null);
});

test('validateCheckoutRequestInput checks method, phone, amount, and transactionId', () => {
  assert.equal(
    validateCheckoutRequestInput({
      method: 'momo',
      name: 'Albano',
      phone: '255712345678',
      amount: 9,
      transactionId: 'TX9988',
    }),
    null
  );
  assert.ok(
    validateCheckoutRequestInput({
      method: 'bank',
      name: 'Albano',
      phone: '255712345678',
      amount: 0,
      transactionId: 'TX9988',
    })
  );
  assert.ok(
    validateCheckoutRequestInput({
      method: 'momo',
      name: 'Albano',
      phone: '255712345678',
      amount: 9,
      transactionId: 'a',
    })
  );
});
