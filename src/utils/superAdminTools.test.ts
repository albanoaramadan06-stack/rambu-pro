import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGAL_RECOVERY_GUIDES,
  analyzeImei,
  analyzeProductSerial,
  analyzePsnIdentifier,
  classifyBanknoteMetrics,
  classifyNetworkSignal,
  detectSuspiciousPayload,
  isSafeExternalHttpsUrl,
  passesImeiLuhn,
  validateSuperAdminEmail,
  validateSuperAdminPassword,
  validateSuperAdminPin,
} from './superAdminTools.ts';
import { buildPrivacyPolicyHtml } from './appPlayStore.ts';

test('Super Admin email, password, and PIN validators reject weak inputs and accept strong ones', () => {
  assert.equal(validateSuperAdminEmail('owner@example.com'), null);
  assert.ok(validateSuperAdminEmail('bad-email'));

  assert.ok(validateSuperAdminPassword('short1'));
  assert.ok(validateSuperAdminPassword('onlyletterslong'));
  assert.equal(validateSuperAdminPassword('StrongVault2026!'), null);

  assert.ok(validateSuperAdminPin('12'));
  assert.ok(validateSuperAdminPin('1234'));
  assert.ok(validateSuperAdminPin('0000'));
  assert.ok(validateSuperAdminPin('7777'));
  assert.equal(validateSuperAdminPin('849271'), null);
});

test('IMEI analyzer enforces 15 digits, Luhn check digit, and honest blacklist status', () => {
  assert.equal(passesImeiLuhn('490154203237518'), true);
  assert.equal(passesImeiLuhn('490154203237519'), false);

  const ok = analyzeImei('490154-20-323751-8');
  assert.equal(ok.validFormat, true);
  assert.equal(ok.luhnPassed, true);
  assert.equal(ok.tac, '49015420');
  assert.equal(ok.blacklistStatus, 'unavailable_no_provider');

  const bad = analyzeImei('490154203237519');
  assert.equal(bad.validFormat, true);
  assert.equal(bad.luhnPassed, false);

  const short = analyzeImei('12345');
  assert.equal(short.validFormat, false);
});

test('PSN / PlayStation serial validator recognizes PS5, PS4, PS3, handhelds, and online IDs', () => {
  assert.equal(analyzePsnIdentifier('CFI-1215A').kind, 'ps5_console');
  assert.equal(analyzePsnIdentifier('CUH-2216A').kind, 'ps4_console');
  assert.equal(analyzePsnIdentifier('CECH-4001B').kind, 'ps3_console');
  assert.equal(analyzePsnIdentifier('PCH-2001').kind, 'psp_vita');
  assert.equal(analyzePsnIdentifier('Gamer_Tag99').kind, 'psn_online_id');
  assert.equal(analyzePsnIdentifier('!!').valid, false);
});

test('Product serial checker flags fake patterns and matches authentic registry', () => {
  const reg = new Set(['AB9X-K72Q-8812']);
  assert.equal(analyzeProductSerial('ab9x-k72q-8812', reg).verdict, 'verified_registered');
  assert.equal(analyzeProductSerial('1234567890', reg).verdict, 'suspicious_pattern');
  assert.equal(analyzeProductSerial('AAAAAAA123', reg).verdict, 'suspicious_pattern');
  assert.equal(analyzeProductSerial('DEMO-99999', reg).verdict, 'suspicious_pattern');
  assert.equal(analyzeProductSerial('ZX8Q-41PL-M902', reg).verdict, 'unverified_not_in_registry');
});

test('Banknote optical screening classifier validates scores honestly', () => {
  assert.equal(
    classifyBanknoteMetrics({
      currency: 'USD',
      sharpnessScore: 80,
      colorBalanceScore: 85,
      aspectRatioMatch: true,
      glarePercent: 5,
    }).verdict,
    'pass_optical_indicator'
  );
  assert.equal(
    classifyBanknoteMetrics({
      currency: 'USD',
      sharpnessScore: 12,
      colorBalanceScore: 50,
      aspectRatioMatch: true,
      glarePercent: 10,
    }).verdict,
    'poor_image_quality'
  );
  assert.equal(
    classifyBanknoteMetrics({
      currency: 'EUR',
      sharpnessScore: 55,
      colorBalanceScore: 50,
      aspectRatioMatch: false,
      glarePercent: 20,
    }).verdict,
    'review_manual_checks'
  );
});

test('Security detector blocks XSS, NoSQL operators, proto pollution, traversal, and SQLi probes', () => {
  assert.equal(detectSuspiciousPayload({ hello: 'world', count: 3 }).suspicious, false);
  assert.equal(detectSuspiciousPayload({ q: '<script>alert(1)</script>' }).suspicious, true);
  assert.equal(detectSuspiciousPayload({ user: { $ne: '' } }).suspicious, true);
  assert.equal(detectSuspiciousPayload({ path: '../../etc/passwd' }).suspicious, true);
  assert.equal(detectSuspiciousPayload({ q: '1 UNION SELECT * FROM users' }).suspicious, true);
  assert.equal(detectSuspiciousPayload({ url: 'javascript:void(0)' }).suspicious, true);
});

test('SSRF guard permits public HTTPS only and blocks localhost/private/metadata hosts', () => {
  assert.equal(isSafeExternalHttpsUrl('https://api.imei-provider.example/check'), true);
  assert.equal(isSafeExternalHttpsUrl('http://api.example.com/check'), false);
  assert.equal(isSafeExternalHttpsUrl('https://localhost/admin'), false);
  assert.equal(isSafeExternalHttpsUrl('https://127.0.0.1/secret'), false);
  assert.equal(isSafeExternalHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeExternalHttpsUrl('https://10.0.0.5/internal'), false);
  assert.equal(isSafeExternalHttpsUrl('https://192.168.1.1/router'), false);
});

test('Legal recovery guides cover all 6 categories with official HTTPS links and Data Safety exists in privacy policy', () => {
  const cats = new Set(LEGAL_RECOVERY_GUIDES.map((g) => g.category));
  for (const required of ['phone', 'facebook', 'youtube', 'social_media', 'bank', 'website']) {
    assert.equal(cats.has(required as (typeof LEGAL_RECOVERY_GUIDES)[number]['category']), true);
  }
  for (const g of LEGAL_RECOVERY_GUIDES) {
    assert.ok(g.steps.length >= 3);
    assert.ok(g.officialLinks.length >= 2);
    for (const l of g.officialLinks) {
      assert.equal(l.url.startsWith('https://'), true);
    }
  }

  assert.equal(classifyNetworkSignal({ online: false, rttMs: 20, downlinkMbps: 50 }).rating, 'Offline');
  assert.equal(classifyNetworkSignal({ online: true, rttMs: 45, downlinkMbps: 25 }).rating, 'Excellent');
  assert.equal(classifyNetworkSignal({ online: true, rttMs: 600, downlinkMbps: 0.5 }).rating, 'Weak');

  const html = buildPrivacyPolicyHtml('Demo App', 'com.rambupro.demo');
  assert.ok(html.includes('Data Safety (Google Play)'));
  assert.ok(html.includes('Stripe or Flutterwave'));
});
