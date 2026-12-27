import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  FREE_DAILY_LIMIT,
  canGenerateApp,
  generateProCode,
  getRemainingFreeGenerations,
  getTodayKey,
  isAdminEmail,
  isProActive,
  normalizeProCode,
  validatePaymentRequestInput,
} from './billing';

test('billing daily free limit enforces 3/day and resets on next UTC day', () => {
  const day1 = new Date('2026-12-27T10:00:00Z');
  const day2 = new Date('2026-12-28T00:05:00Z');
  const k1 = getTodayKey(day1);

  assert.equal(getRemainingFreeGenerations(null, k1), FREE_DAILY_LIMIT);
  assert.equal(
    getRemainingFreeGenerations({ gen_count_date: k1, gen_count_today: 2 }, k1),
    1
  );
  assert.equal(
    canGenerateApp(
      {
        user_id: 'u1',
        email: 'a@b.com',
        proUntil: null,
        pro_code: null,
        gen_count_date: k1,
        gen_count_today: 3,
      },
      day1
    ),
    false
  );
  assert.equal(
    canGenerateApp(
      {
        user_id: 'u1',
        email: 'a@b.com',
        proUntil: null,
        pro_code: null,
        gen_count_date: k1,
        gen_count_today: 3,
      },
      day2
    ),
    true
  );
});

test('billing unlocks unlimited generations while proUntil is in the future and expires cleanly', () => {
  const now = new Date('2026-12-27T10:00:00Z');
  const future = new Date(now.getTime() + 10 * 86400_000).toISOString();
  const past = new Date(now.getTime() - 60_000).toISOString();
  const today = getTodayKey(now);

  assert.equal(isProActive(future, now.getTime()), true);
  assert.equal(isProActive(past, now.getTime()), false);
  assert.equal(
    canGenerateApp(
      {
        user_id: 'u1',
        email: 'a@b.com',
        proUntil: future,
        pro_code: 'RAMBU-ABCD-EFGH',
        gen_count_date: today,
        gen_count_today: 99,
      },
      now
    ),
    true
  );
  assert.equal(
    canGenerateApp(
      {
        user_id: 'u1',
        email: 'a@b.com',
        proUntil: past,
        pro_code: 'RAMBU-ABCD-EFGH',
        gen_count_date: today,
        gen_count_today: 3,
      },
      now
    ),
    false
  );
});

test('admin check, Pro code format, normalization, and payment request validation', () => {
  assert.equal(ADMIN_EMAIL, 'albanobb405@gmail.com');
  assert.equal(isAdminEmail('albanobb405@gmail.com'), true);
  assert.equal(isAdminEmail(' ALBANOBB405@GMAIL.COM '), true);
  assert.equal(isAdminEmail('jusphinearamadan9@gmail.com'), false);
  assert.equal(isAdminEmail('other@example.com'), false);

  const code = generateProCode(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.match(code, /^RAMBU-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(normalizeProCode(' rambu-ab12-cd34 '), 'RAMBU-AB12-CD34');

  assert.ok(validatePaymentRequestInput({ name: 'A', phone: '+255712345678', transactionId: 'TX123' }));
  assert.ok(validatePaymentRequestInput({ name: 'Albano', phone: '12', transactionId: 'TX123' }));
  assert.ok(validatePaymentRequestInput({ name: 'Albano', phone: '+255712345678', transactionId: 'X' }));
  assert.equal(
    validatePaymentRequestInput({ name: 'Albano', phone: '+255712345678', transactionId: 'MPESA98765' }),
    null
  );
});
