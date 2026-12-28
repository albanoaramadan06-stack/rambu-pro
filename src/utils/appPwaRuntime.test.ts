import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import {
  buildAppShortName,
  buildPublishedAppManifest,
  buildPublishedAppServiceWorker,
  extractAppInitials,
  generateAppIconSvg,
  injectPwaAndGpsRuntime,
  isLocationRelevantApp,
  pickAppAccentColor,
} from './appPwaRuntime';
import { generateAppIconPng } from './appIconPng';
import { prepareStandalonePublishedHtml } from './publishedHtml';

test('pickAppAccentColor, extractAppInitials, and buildAppShortName are deterministic and compliant', () => {
  const c1 = pickAppAccentColor('Juba Delivery');
  const c2 = pickAppAccentColor('juba delivery');
  assert.deepEqual(c1, c2);
  assert.equal(extractAppInitials('Juba Delivery'), 'JD');
  assert.equal(extractAppInitials('VaultPay'), 'VA');
  assert.equal(extractAppInitials('   '), 'RA');
  assert.ok(buildAppShortName('Juba Express Delivery Tracker').length <= 12);
});

test('generateAppIconSvg escapes XML safely and shrinks maskable safe-zone badge', () => {
  const normal = generateAppIconSvg('Safe <App> & Co', { size: 512, maskable: false });
  const maskable = generateAppIconSvg('Safe <App> & Co', { size: 512, maskable: true });
  assert.ok(normal.includes('aria-label="Safe &lt;App&gt; &amp; Co"'));
  assert.equal(normal.includes('<App>'), false);
  const wNormal = Number(normal.match(/width="(\d+)" stroke=/)?.[1] || 0);
  const wMask = Number(maskable.match(/width="(\d+)" stroke=/)?.[1] || 0);
  assert.ok(wMask === 0 || wNormal === 0 || wMask < wNormal);
  assert.ok(normal.includes('viewBox="0 0 512 512"'));
});

test('generateAppIconPng emits valid PNG files with exact dimensions for 180, 192, and 512', () => {
  for (const [size, maskable] of [
    [180, false],
    [192, false],
    [192, true],
    [512, false],
    [512, true],
  ] as const) {
    const buf = generateAppIconPng('Juba Market', size, maskable);
    assert.ok(buf.length > 500, `PNG ${size} should be non-trivial`);
    // PNG magic signature
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    // IHDR chunk width & height
    assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR');
    assert.equal(buf.readUInt32BE(16), size);
    assert.equal(buf.readUInt32BE(20), size);
  }
});

test('buildPublishedAppManifest satisfies Android installability rules with separate any/maskable icons', () => {
  const manifest = buildPublishedAppManifest('Juba Market Express', 'juba-market') as {
    id: string;
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    prefer_related_applications: boolean;
    icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
  };

  assert.equal(manifest.id, '/p/juba-market');
  assert.equal(manifest.start_url, '/p/juba-market');
  assert.equal(manifest.scope, '/p/juba-market');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.prefer_related_applications, false);
  assert.equal(manifest.name, 'Juba Market Express');
  assert.ok(manifest.short_name.length <= 12);
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'any' && i.type === 'image/png'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any' && i.type === 'image/png'));
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192' && i.purpose === 'maskable' && i.type === 'image/png'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable' && i.type === 'image/png'));
});

test('buildPublishedAppServiceWorker includes install, activate, fetch handler, and offline HTML', () => {
  const sw = buildPublishedAppServiceWorker('juba-market', 'Juba Market');
  assert.ok(sw.includes("addEventListener('install'"));
  assert.ok(sw.includes("addEventListener('activate'"));
  assert.ok(sw.includes("addEventListener('fetch'"));
  assert.ok(sw.includes('OFFLINE_HTML'));
  assert.doesNotThrow(() => esbuild.transformSync(sw, { loader: 'js' }));
});

test('isLocationRelevantApp detects location/delivery/weather apps accurately', () => {
  assert.equal(isLocationRelevantApp('Juba Delivery', 'Track rider GPS location near me'), true);
  assert.equal(isLocationRelevantApp('Weather Today', 'Local forecast'), true);
  assert.equal(isLocationRelevantApp('Quick Calculator', 'Add subtract multiply divide'), false);
});

test('injectPwaAndGpsRuntime injects Install App button, service worker, and on-demand GPS idempotently', () => {
  const base = '<!doctype html><html><head><title>Juba Delivery</title></head><body><h1>Hello</h1></body></html>';
  const once = injectPwaAndGpsRuntime(base, {
    appName: 'Juba Delivery',
    prompt: 'Food delivery app with live GPS location',
  });
  const twice = injectPwaAndGpsRuntime(once, {
    appName: 'Juba Delivery',
    prompt: 'Food delivery app with live GPS location',
  });

  // Idempotent: 1 style + 1 script
  assert.equal((twice.match(/data-rambu-pwa-gps="true"/g) || []).length, 2);
  assert.ok(once.includes('rel="manifest" href="./manifest.json"'));
  assert.ok(once.includes('rel="apple-touch-icon" sizes="180x180" href="./icon-180.png"'));
  assert.ok(once.includes('Install App'));
  assert.ok(once.includes('beforeinstallprompt'));
  assert.ok(once.includes('window.RAMBU_PWA'));
  assert.ok(once.includes('window.RAMBU_GPS'));
  assert.ok(once.includes('SHOW_QUICK_GPS = true'));
  assert.ok(once.includes('Location permission was denied'));

  // Never exposes developer/admin panels
  assert.equal(once.includes('rfb-fab'), false);
  assert.equal(once.includes('Firebase Cloud'), false);
  assert.equal(once.includes('preview frame'), false);
  assert.equal(once.includes('is blocked'), false);

  // Script parses cleanly
  const scriptMatch = once.match(/<script data-rambu-pwa-gps="true">([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch);
  assert.doesNotThrow(() => esbuild.transformSync(scriptMatch[1], { loader: 'js' }));
});

test('prepareStandalonePublishedHtml wires per-app /p/:slug manifest, icons, and SW scope', () => {
  const html = '<!doctype html><html><head><title>Pulse App</title><link rel="manifest" href="./manifest.json" /></head><body><h1>Hi</h1></body></html>';
  const out = prepareStandalonePublishedHtml(html, { slug: 'pulse-app', appName: 'Pulse App' });
  assert.ok(out.includes('href="/p/pulse-app/manifest.json"'));
  assert.ok(out.includes('href="/p/pulse-app/icon-192.png"'));
  assert.ok(out.includes('href="/p/pulse-app/icon-180.png"'));
  assert.ok(out.includes('"/p/pulse-app/sw.js"'));
  assert.ok(out.includes('"/p/pulse-app"'));
  assert.ok(out.includes('window.RAMBU_PWA'));
  assert.ok(out.includes('window.RAMBU_GPS'));
});
