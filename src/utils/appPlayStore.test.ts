import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import {
  buildAppRobotsTxt,
  buildAppSeoDescription,
  buildAppSeoTitle,
  buildAppSitemapXml,
  buildAssetLinksJson,
  buildFeatureGraphicSvg,
  buildPrivacyPolicyHtml,
  buildSignedAabPowerShellScript,
  buildSignedAabShellScript,
  buildTwaManifest,
  evaluateGeofenceTransition,
  haversineMeters,
  isValidDeviceId,
  LATEST_ANDROID_API,
  parseTrackerPayload,
  toAndroidPackageId,
} from './appPlayStore';
import { injectSatelliteTrackerRuntime } from './appTrackerRuntime';
import { generateFeatureGraphicPng } from './appIconPng';
import { prepareStandalonePublishedHtml } from './publishedHtml';

test('toAndroidPackageId and isValidDeviceId validate identifiers strictly', () => {
  assert.equal(toAndroidPackageId('juba-delivery'), 'com.rambupro.jubadelivery');
  assert.equal(toAndroidPackageId('123 Tracker!'), 'com.rambupro.app123tracker');
  assert.equal(isValidDeviceId('TRK-001'), true);
  assert.equal(isValidDeviceId('phone_abc12'), true);
  assert.equal(isValidDeviceId('../bad'), false);
  assert.equal(isValidDeviceId('x'), false);
});

test('haversineMeters and evaluateGeofenceTransition detect enter and exit alerts accurately', () => {
  const zero = haversineMeters(4.8594, 31.5713, 4.8594, 31.5713);
  assert.equal(zero, 0);
  const moved = haversineMeters(4.8594, 31.5713, 4.8684, 31.5713);
  assert.ok(moved > 900 && moved < 1100);

  const entering = evaluateGeofenceTransition(
    { id: 'gf1', name: 'Warehouse', lat: 4.8594, lng: 31.5713, radiusMeters: 300, lastState: 'outside' },
    4.8595,
    31.5714
  );
  assert.equal(entering.state, 'inside');
  assert.equal(entering.event, 'enter');

  const exiting = evaluateGeofenceTransition(
    { id: 'gf1', name: 'Warehouse', lat: 4.8594, lng: 31.5713, radiusMeters: 300, lastState: 'inside' },
    4.87,
    31.59
  );
  assert.equal(exiting.state, 'outside');
  assert.equal(exiting.event, 'exit');
});

test('parseTrackerPayload accepts valid GPS fixes and rejects invalid coordinates', () => {
  const ok = parseTrackerPayload({ lat: 4.8594, lng: 31.5713, battery: 82, speed: 12.4 }, 'TRK-1');
  assert.ok(ok);
  assert.equal(ok.lat, 4.8594);
  assert.equal(ok.lng, 31.5713);
  assert.equal(ok.battery, 82);
  assert.equal(ok.source, 'TRK-1');

  const nested = parseTrackerPayload({ coords: { latitude: -1.2921, longitude: 36.8219 } }, 'PHN-9');
  assert.ok(nested);
  assert.equal(nested.lat, -1.2921);

  assert.equal(parseTrackerPayload({ lat: 120, lng: 10 }), null);
  assert.equal(parseTrackerPayload({ lat: 'bad', lng: 10 }), null);
});

test('buildTwaManifest, assetlinks, privacy policy, and AAB scripts target latest Android API', () => {
  const twa = buildTwaManifest({ appName: 'Juba Track', slug: 'juba-track', host: 'example.com' }) as {
    packageId: string;
    targetSdkVersion: number;
    compileSdkVersion: number;
    signingKey: { path: string };
  };
  assert.equal(twa.packageId, 'com.rambupro.jubatrack');
  assert.equal(twa.targetSdkVersion, LATEST_ANDROID_API);
  assert.equal(twa.compileSdkVersion, LATEST_ANDROID_API);
  assert.equal(twa.signingKey.path, './android.keystore');

  const links = buildAssetLinksJson('com.rambupro.jubatrack', ['AA:BB:CC']);
  assert.equal((links[0].target as { sha256_cert_fingerprints: string[] }).sha256_cert_fingerprints[0], 'AA:BB:CC');

  const privacy = buildPrivacyPolicyHtml('Juba <Track>', 'com.rambupro.jubatrack');
  assert.ok(privacy.includes('Privacy Policy'));
  assert.ok(privacy.includes('Juba &lt;Track&gt;'));
  assert.equal(privacy.includes('<Track>'), false);

  assert.ok(buildSignedAabShellScript('com.rambupro.jubatrack', 'example.com').includes('bubblewrap build'));
  assert.ok(buildSignedAabPowerShellScript('com.rambupro.jubatrack', 'example.com').includes('bubblewrap build'));
});

test('SEO metadata, robots.txt, sitemap.xml, and 1024x500 feature graphic PNG are valid', () => {
  assert.ok(buildAppSeoTitle('Juba Fleet Tracker').length <= 60);
  assert.ok(buildAppSeoDescription('Juba Fleet Tracker').length <= 160);
  assert.ok(buildAppRobotsTxt('https://example.com', 'juba-fleet').includes('sitemap.xml'));
  assert.ok(buildAppSitemapXml('https://example.com', 'juba-fleet').includes('/privacy'));
  assert.ok(buildFeatureGraphicSvg('Juba Fleet').includes('1024'));

  const png = generateFeatureGraphicPng('Juba Fleet');
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 500);
});

test('injectSatelliteTrackerRuntime is idempotent, syntax-valid, and contains satellite/geofence/API controls', () => {
  const base = '<!doctype html><html><head><title>Fleet</title></head><body><h1>Map</h1></body></html>';
  const once = injectSatelliteTrackerRuntime(base, {
    appName: 'Fleet Tracker',
    slug: 'fleet-tracker',
    accentColor: '#7C3AED',
    accentBtnText: '#FFFFFF',
    showQuickButton: true,
  });
  const twice = injectSatelliteTrackerRuntime(once, {
    appName: 'Fleet Tracker',
    slug: 'fleet-tracker',
    accentColor: '#7C3AED',
    accentBtnText: '#FFFFFF',
    showQuickButton: true,
  });

  assert.equal((twice.match(/data-rambu-tracker="true"/g) || []).length, 2);
  assert.ok(once.includes('window.RAMBU_TRACKER'));
  assert.ok(once.includes('World_Imagery'));
  assert.ok(once.includes('openstreetmap.org'));
  assert.ok(once.includes('/api/tracker/devices/'));
  assert.ok(once.includes('Geofence'));
  assert.ok(once.includes('Live Map'));

  const scriptMatch = once.match(/<script data-rambu-tracker="true">([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch);
  assert.doesNotThrow(() => esbuild.transformSync(scriptMatch[1], { loader: 'js' }));
});

test('prepareStandalonePublishedHtml injects SEO JSON-LD, OpenGraph, canonical URL, and tracker', () => {
  const html = '<!doctype html><html><head><title>Fleet Pro</title></head><body><main>App</main></body></html>';
  const out = prepareStandalonePublishedHtml(html, {
    slug: 'fleet-pro',
    appName: 'Fleet Pro',
    origin: 'https://example.com',
  });
  assert.ok(out.includes('rel="canonical" href="https://example.com/p/fleet-pro"'));
  assert.ok(out.includes('property="og:image" content="https://example.com/p/fleet-pro/feature-graphic.png"'));
  assert.ok(out.includes('application/ld+json'));
  assert.ok(out.includes('WebApplication'));
  assert.ok(out.includes('window.RAMBU_PWA'));
  assert.ok(out.includes('window.RAMBU_GPS'));
  assert.ok(out.includes('window.RAMBU_TRACKER'));
});
