import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import {
  inferItemKind,
  injectFirebaseRuntime,
  sanitizeFirebaseAppId,
  shouldIncludeStorage,
} from './firebaseInjector';
import { analyzeProjectReadiness } from './projectStatus';
import { buildFallbackAppHtml } from './fallbackHtml';

const TEST_CONFIG = {
  projectId: 'gen-lang-client-0100610875',
  appId: '1:413775880948:web:b37f4e6acf9dd530ea74a1',
  apiKey: 'AIzaSyTESTCLIENTKEY123456',
  authDomain: 'gen-lang-client-0100610875.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-rambupro-e2bbe524-5871-4aeb-a63e-61f498778764',
  storageBucket: 'gen-lang-client-0100610875.firebasestorage.app',
  messagingSenderId: '413775880948',
};

test('sanitizeFirebaseAppId, inferItemKind, and shouldIncludeStorage classify prompts accurately', () => {
  assert.equal(sanitizeFirebaseAppId('Social App / v2!!'), 'social-app-v2');
  assert.equal(inferItemKind('Social community app with photo posts'), 'post');
  assert.equal(inferItemKind('Direct message chat room'), 'message');
  assert.equal(inferItemKind('Online shop with orders'), 'order');
  assert.equal(inferItemKind('Live Football Scores'), 'note');
  assert.equal(shouldIncludeStorage('Social app with photo posts'), true);
  assert.equal(shouldIncludeStorage('Simple calculator', '<div>calc</div>'), false);
});

test('injectFirebaseRuntime injects real config, Google/Email Auth, Firestore onSnapshot, and Storage idempotently', () => {
  const baseHtml = buildFallbackAppHtml('Social community app with photo posts and feed');
  const injectedOnce = injectFirebaseRuntime(baseHtml, {
    appId: 'social-proj-123',
    appName: 'Pulse Social',
    prompt: 'Social community app with photo posts and feed',
    firebaseConfig: TEST_CONFIG,
  });

  // No fake hardcoded posts or localStorage-only social state
  assert.equal(injectedOnce.includes('Maya Lin'), false);
  assert.equal(injectedOnce.includes('Devon Brooks'), false);
  assert.equal(injectedOnce.includes('rambu_social_v1'), false);

  // Real Firebase config & DB ID present
  assert.ok(injectedOnce.includes(TEST_CONFIG.projectId));
  assert.ok(injectedOnce.includes(TEST_CONFIG.firestoreDatabaseId));
  assert.ok(injectedOnce.includes(TEST_CONFIG.authDomain));
  assert.ok(injectedOnce.includes(TEST_CONFIG.storageBucket));

  // Auth, Firestore realtime, Storage present
  assert.ok(injectedOnce.includes('GoogleAuthProvider'));
  assert.ok(injectedOnce.includes('signInWithPopup'));
  assert.ok(injectedOnce.includes('createUserWithEmailAndPassword'));
  assert.ok(injectedOnce.includes('signInWithEmailAndPassword'));
  assert.ok(injectedOnce.includes('getFirestore(fbApp, FIRESTORE_DB_ID)'));
  assert.ok(injectedOnce.includes('onSnapshot'));
  assert.ok(injectedOnce.includes('uploadBytesResumable'));
  assert.ok(injectedOnce.includes('getDownloadURL'));

  // WebRTC, External APIs, Payments Hook present in core template
  assert.ok(injectedOnce.includes('window.RAMBU_WEBRTC'));
  assert.ok(injectedOnce.includes('stun:stun.l.google.com:19302'));
  assert.ok(injectedOnce.includes('hostCandidates'));
  assert.ok(injectedOnce.includes('viewerCandidates'));
  assert.ok(injectedOnce.includes('listActiveLives'));
  assert.ok(injectedOnce.includes('clearCandidateCol'));
  assert.ok(injectedOnce.includes('onAutoplayBlocked'));
  assert.ok(injectedOnce.includes('sawLiveDoc'));
  assert.ok(injectedOnce.includes('offerSent'));
  assert.ok(injectedOnce.includes('view-live'));
  assert.ok(injectedOnce.includes('rambu-social-live-video'));
  assert.ok(injectedOnce.includes('window.RAMBU_APIS'));
  assert.ok(injectedOnce.includes('https://api.open-meteo.com/v1/forecast'));
  assert.ok(injectedOnce.includes('https://open.er-api.com/v6/latest/'));
  assert.ok(injectedOnce.includes('https://site.api.espn.com/apis/site/v2/sports/soccer/'));
  assert.ok(injectedOnce.includes('https://hn.algolia.com/api/v1/search'));
  assert.ok(injectedOnce.includes('window.RAMBU_PAYMENTS'));
  assert.ok(injectedOnce.includes("collection(db, 'orders')"));
  assert.ok(injectedOnce.includes('window.RAMBU_SOCIAL'));
  assert.ok(injectedOnce.includes('window.RAMBU_SHARE'));
  assert.ok(injectedOnce.includes('socialProfiles'));
  assert.ok(injectedOnce.includes('usernames'));
  assert.ok(injectedOnce.includes('follows'));
  assert.ok(injectedOnce.includes('socialNotifications'));
  assert.ok(injectedOnce.includes('cohostCandidates'));
  assert.ok(injectedOnce.includes('getGuestViewerId'));

  // Readiness checklist detects 7/8 unpublished and 8/8 once published
  const unpublishedReport = analyzeProjectReadiness(
    { code_html: injectedOnce, is_published: false, slug: null },
    TEST_CONFIG
  );
  const byId = Object.fromEntries(unpublishedReport.checks.map((c) => [c.id, c.state]));
  assert.equal(byId.workspace_firebase, 'ready');
  assert.equal(byId.auth, 'ready');
  assert.equal(byId.firestore_realtime, 'ready');
  assert.equal(byId.storage, 'ready');
  assert.equal(byId.api, 'ready');
  assert.equal(byId.payments, 'ready');
  assert.equal(byId.pwa_apk, 'ready');
  assert.equal(byId.hosting, 'needs_action');

  const publishedReport = analyzeProjectReadiness(
    { code_html: injectedOnce, is_published: true, slug: 'pulse-social' },
    TEST_CONFIG
  );
  assert.equal(publishedReport.readyCount, 8);
  assert.equal(publishedReport.totalCount, 8);

  // Idempotent on second call
  const injectedTwice = injectFirebaseRuntime(injectedOnce, {
    appId: 'social-proj-123',
    appName: 'Pulse Social',
    prompt: 'Social community app with photo posts and feed',
    firebaseConfig: TEST_CONFIG,
  });
  const matches = injectedTwice.match(/data-rambu-firebase="true"/g) ?? [];
  // 1 <style> + 1 <script>
  assert.equal(matches.length, 2);

  // No developer/admin panels or preview-frame blocked notices inside generated apps
  assert.equal(injectedOnce.includes('rfb-fab'), false);
  assert.equal(injectedOnce.includes('rfb-tabs'), false);
  assert.equal(injectedOnce.includes('rfb-note'), false);
  assert.equal(injectedOnce.includes('Firebase Cloud'), false);
  assert.equal(injectedOnce.includes('preview frame'), false);
  assert.equal(injectedOnce.includes('is blocked'), false);
  assert.equal(injectedOnce.includes('auth-banner'), false);
  assert.equal(injectedOnce.includes('Cloud Panel'), false);

  // Every script tag in the generated Social app has valid JS syntax
  const scripts = [...injectedOnce.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 2);
  for (const [, code] of scripts) {
    assert.doesNotThrow(() => {
      esbuild.transformSync(code, { loader: 'js', format: 'esm' });
    });
  }
});

test('injectFirebaseRuntime escapes hostile app names safely and preserves Live Football Scores', () => {
  const footballBase = buildFallbackAppHtml('Live Football Scores with ESPN API');
  const injected = injectFirebaseRuntime(footballBase, {
    appId: 'football-</script><script>alert(1)</script>',
    appName: 'Scores </script><img src=x>',
    prompt: 'Live Football Scores with ESPN API',
    firebaseConfig: TEST_CONFIG,
    includeStorage: false,
  });

  // Zero raw </script> breakout inside injected module script
  const modMatch = injected.match(
    /<script type="module" data-rambu-firebase="true"[^>]*>([\s\S]*?)<\/script>/i
  );
  assert.ok(modMatch);
  assert.equal(modMatch[1].includes('</script>'), false);

  // Real ESPN API preserved & zero fake matches
  assert.ok(injected.includes('https://site.api.espn.com/apis/site/v2/sports/soccer/'));
  assert.ok(injected.includes('eng.1'));
  assert.ok(injected.includes('uefa.champions'));

  // Auth & Firestore & API all Ready
  const report = analyzeProjectReadiness(
    { code_html: injected, is_published: false, slug: null },
    TEST_CONFIG
  );
  const byId = Object.fromEntries(report.checks.map((c) => [c.id, c.state]));
  assert.equal(byId.auth, 'ready');
  assert.equal(byId.firestore_realtime, 'ready');
  assert.equal(byId.api, 'ready');

  // Module script parses cleanly
  assert.doesNotThrow(() => {
    esbuild.transformSync(modMatch[1], { loader: 'js', format: 'esm' });
  });
});
