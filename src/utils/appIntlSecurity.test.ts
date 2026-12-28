import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SUPER_ADMIN_EMAIL,
  containsRawCardNumber,
  containsRawImagePayload,
  hasAdminPermission,
  isSuperAdminIdentity,
  isValidE164Phone,
  isValidOtpCode,
  maskDocumentNumber,
  maskPhoneNumber,
  normalizeAnalyticsDevice,
  parseMrzOrIdOcrText,
  passesLuhnCheck,
  sanitizeActivitySummary,
} from './appIntlSecurity.ts';
import { injectIntlSecurityRuntime } from './appIntlRuntime.ts';
import esbuild from 'esbuild';

test('Super Admin & RBAC zero-trust permission matrix rejects unverified, revoked, pending, and privilege escalation', () => {
  assert.equal(isSuperAdminIdentity(SUPER_ADMIN_EMAIL, true), true);
  assert.equal(isSuperAdminIdentity(` ${SUPER_ADMIN_EMAIL.toUpperCase()} `, true), true);
  assert.equal(isSuperAdminIdentity(SUPER_ADMIN_EMAIL, false), false); // Email spoofing guard
  assert.equal(isSuperAdminIdentity('other@example.com', true), false);

  // Super Admin has every permission
  assert.equal(hasAdminPermission(SUPER_ADMIN_EMAIL, true, null, 'manage_roles'), true);
  assert.equal(hasAdminPermission(SUPER_ADMIN_EMAIL, true, null, 'approve_verifications'), true);

  // Secondary active admin gets ONLY explicitly granted permissions (never manage_roles)
  const reviewer = {
    uid: 'u1',
    email: 'reviewer@example.com',
    role: 'reviewer' as const,
    status: 'active' as const,
    permissions: { view_verifications: true, approve_verifications: false, manage_roles: true },
  };
  assert.equal(hasAdminPermission('reviewer@example.com', true, reviewer, 'view_verifications'), true);
  assert.equal(hasAdminPermission('reviewer@example.com', true, reviewer, 'approve_verifications'), false);
  assert.equal(hasAdminPermission('reviewer@example.com', true, reviewer, 'manage_roles'), false);
  assert.equal(hasAdminPermission('reviewer@example.com', false, reviewer, 'view_verifications'), false);

  // Pending / revoked admins get ZERO permissions
  assert.equal(
    hasAdminPermission('a@b.com', true, { ...reviewer, status: 'pending' }, 'view_verifications'),
    false
  );
  assert.equal(
    hasAdminPermission('a@b.com', true, { ...reviewer, status: 'revoked' }, 'view_verifications'),
    false
  );
});

test('E.164 phone validation, masking, and OTP normalization work accurately', () => {
  assert.equal(isValidE164Phone('+211 912 345 678'), true);
  assert.equal(isValidE164Phone('+14155552671'), true);
  assert.equal(isValidE164Phone('0912345678'), false);
  assert.equal(isValidE164Phone('abc'), false);
  assert.equal(maskPhoneNumber('+211912345678'), '+211******678');
  assert.equal(isValidOtpCode('123456'), true);
  assert.equal(isValidOtpCode('12'), false);
});

test('containsRawCardNumber and containsRawImagePayload block sensitive payloads', () => {
  const testVisa = ['4111', '1111', '1111', '1111'].join('');
  assert.equal(passesLuhnCheck(testVisa), true);
  assert.equal(passesLuhnCheck('4111111111111112'), false);
  assert.equal(containsRawCardNumber({ note: `pay ${testVisa}` }), true);
  assert.equal(containsRawCardNumber({ cvv: '123' }), true);
  assert.equal(containsRawCardNumber({ amount: 9, currency: 'USD', provider: 'stripe' }), false);

  assert.equal(containsRawImagePayload({ img: 'data:image/png;base64,iVBORw0KGgo=' }), true);
  assert.equal(containsRawImagePayload({ blob: 'a'.repeat(5000) }), true);
  assert.equal(containsRawImagePayload({ maskedValue: '****4321', country: 'SSD' }), false);
});

test('parseMrzOrIdOcrText extracts masked passport TD3 and generic National ID metadata safely', () => {
  const mrz = [
    'P<SSDDENG<<JOHN<PETER<<<<<<<<<<<<<<<<<<<<<<<',
    'PB12345674SSD9001012M3012319<<<<<<<<<<<<<<02',
  ].join('\n');
  const parsed = parseMrzOrIdOcrText(mrz);
  assert.ok(parsed);
  assert.equal(parsed.docType, 'passport');
  assert.equal(parsed.countryCode, 'SSD');
  assert.equal(parsed.documentNumberMasked, maskDocumentNumber('PB1234567'));
  assert.equal(parsed.expiryDate, '2030-12-31');
  assert.ok(!parsed.documentNumberMasked.includes('PB1234'));

  const idText = 'REPUBLIC ID\nNAME: Mary Deng\nID: SSD99887766\nEXPIRY: 2029-05-01';
  const idParsed = parseMrzOrIdOcrText(idText);
  assert.ok(idParsed);
  assert.equal(idParsed.docType, 'national_id');
  assert.equal(idParsed.documentNumberMasked, '*******7766');
});

test('normalizeAnalyticsDevice classifies mobile, tablet, and desktop cleanly', () => {
  const android = normalizeAnalyticsDevice(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/128.0 Mobile Safari/537.36'
  );
  assert.equal(android.deviceType, 'mobile');
  assert.equal(android.os, 'Android');
  assert.equal(android.browser, 'Chrome');

  const ipad = normalizeAnalyticsDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/604.1');
  assert.equal(ipad.deviceType, 'tablet');
  assert.equal(ipad.os, 'iOS');
});

test('sanitizeActivitySummary redacts card numbers, base64 images, and secret keys', () => {
  const fakeCard = ['4111', '1111', '1111', '1111'].join(' ');
  const out = sanitizeActivitySummary(`test ${fakeCard} sk_test_abc123 data:image/jpeg;base64,AAAA`);
  assert.ok(!out.includes('4111'));
  assert.ok(!out.includes('sk_test_'));
  assert.ok(!out.includes('base64,AAAA'));
});

test('injectIntlSecurityRuntime emits valid JS exposing window.RAMBU_INTL with zero admin panels or secrets', async () => {
  const html = injectIntlSecurityRuntime('<!doctype html><html><head></head><body><h1>Shop</h1></body></html>', {
    appName: 'Global Shop',
    slug: 'global-shop',
    accentColor: '#7C3AED',
    accentBtnText: '#FFFFFF',
  });
  const m = html.match(/<script data-rambu-intl="true">([\s\S]*?)<\/script>/);
  assert.ok(m, 'intl script block should exist');
  // Parse emitted JS with esbuild to guarantee zero syntax or regex-escaping bugs
  await esbuild.transform(m[1], { loader: 'js' });
  assert.ok(m[1].includes('window.RAMBU_INTL'));
  assert.ok(m[1].includes('/api/intl/payments/checkout'));
  assert.ok(m[1].includes('/api/intl/otp/send'));
  assert.ok(!m[1].includes('STRIPE_SECRET_KEY'));
  assert.ok(!m[1].includes('FLUTTERWAVE_SECRET_KEY'));
  assert.ok(!m[1].includes('TWILIO_AUTH_TOKEN'));
  assert.ok(!m[1].includes('AdminSecurityPanel'));
  assert.ok(!m[1].includes('adminRoles'));
  // Idempotent on second call
  const twice = injectIntlSecurityRuntime(html, {
    appName: 'Global Shop',
    slug: 'global-shop',
    accentColor: '#7C3AED',
    accentBtnText: '#FFFFFF',
  });
  assert.equal((twice.match(/data-rambu-intl="true"/g) || []).length, 2);
});
