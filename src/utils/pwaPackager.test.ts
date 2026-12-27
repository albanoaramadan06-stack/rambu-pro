import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCapacitorConfig,
  buildGeneratedFirestoreRules,
  buildGeneratedStorageRules,
  buildOfflineHtml,
  buildPwaManifest,
  buildServiceWorker,
  buildShortName,
  enhanceHtmlForPwa,
} from './pwaPackager';

test('buildShortName enforces <= 12 character Android home-screen limit', () => {
  assert.ok(buildShortName('Live Football Scores').length <= 12);
  assert.ok(buildShortName('SupercalifragilisticApp').length <= 12);
  assert.equal(buildShortName('VaultPay'), 'VaultPay');
});

test('buildPwaManifest produces valid installable manifest with separate any/maskable icons', () => {
  const manifest = buildPwaManifest('VaultPay Wallet', 'vaultpay-wallet') as {
    name: string;
    short_name: string;
    display: string;
    icons: { sizes: string; purpose: string }[];
  };
  assert.equal(manifest.name, 'VaultPay Wallet');
  assert.ok(manifest.short_name.length <= 12);
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
});

test('enhanceHtmlForPwa injects manifest, icons, theme-color, and service worker idempotently', () => {
  const base = '<!doctype html><html><head><title>App</title></head><body><h1>Hi</h1></body></html>';
  const once = enhanceHtmlForPwa(base, 'My App');
  const twice = enhanceHtmlForPwa(once, 'My App');
  assert.ok(once.includes('rel="manifest"'));
  assert.ok(once.includes('apple-touch-icon'));
  assert.ok(once.includes('serviceWorker.register'));
  assert.equal((twice.match(/rel="manifest"/g) || []).length, 1);
  assert.equal((twice.match(/serviceWorker\.register/g) || []).length, 1);
});

test('generated rules, SW, offline HTML, and Capacitor config are complete and safe', () => {
  const cap = buildCapacitorConfig('Live Football Scores', 'live-football-scores') as {
    appId: string;
    webDir: string;
  };
  assert.equal(cap.appId, 'com.rambupro.livefootballscores');
  assert.equal(cap.webDir, 'www');
  assert.ok(buildServiceWorker('demo').includes('./offline.html'));
  assert.ok(buildOfflineHtml('<script>x</script>').includes('&lt;script&gt;'));
  assert.ok(buildGeneratedFirestoreRules().includes("rules_version = '2'"));
  assert.ok(buildGeneratedFirestoreRules().includes('request.auth.uid'));
  assert.ok(buildGeneratedStorageRules().includes("service firebase.storage"));
});
