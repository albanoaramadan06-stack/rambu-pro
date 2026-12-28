import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFallbackAppHtml, deriveAppNameFromPrompt, detectFallbackKind, escapeHtml } from './fallbackHtml';

test('detectFallbackKind routes prompts to matching interactive blueprints', () => {
  assert.equal(detectFallbackKind('Build a wallet app with virtual cards'), 'wallet');
  assert.equal(detectFallbackKind('Modern social feed with stories'), 'social');
  assert.equal(detectFallbackKind('Online shop with cart and checkout'), 'shop');
  assert.equal(
    detectFallbackKind('Build a modern Shop storefront called Atelier Drop with product cards, wishlist, and cart drawer'),
    'shop'
  );
  assert.equal(detectFallbackKind('Play Store clone with installs'), 'playstore');
  assert.equal(detectFallbackKind('Chat app with direct messages'), 'chat');
  assert.equal(detectFallbackKind('Business website with FAQ and pricing'), 'business');
  assert.equal(detectFallbackKind('Live Football Scores with ESPN API'), 'football');
  assert.equal(detectFallbackKind('Daily habit checklist and notes'), 'workspace');
});

test('deriveAppNameFromPrompt extracts custom app names or falls back safely', () => {
  assert.equal(deriveAppNameFromPrompt('Build a wallet app called PayMint', 'wallet'), 'PayMint');
  assert.equal(deriveAppNameFromPrompt('Build a clean finance tracker', 'wallet'), 'VaultPay');
  assert.equal(deriveAppNameFromPrompt('Live football scores', 'football'), 'Live Football Scores');
});

test('buildFallbackAppHtml returns valid complete HTML and escapes hostile prompt input', () => {
  const html = buildFallbackAppHtml('Build a dashboard <script>alert(1)</script>');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.endsWith('</html>'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes(escapeHtml('<script>alert(1)</script>')));
  assert.ok(!html.includes('window.alert('));
});

test('football scores app uses real ESPN API with all 6 leagues, 60s refresh, Retry error state, and zero fake matches', () => {
  const html = buildFallbackAppHtml('Live Football Scores app <img src=x onerror=alert(1)>');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.endsWith('</html>'));
  assert.ok(html.includes('https://site.api.espn.com/apis/site/v2/sports/soccer/'));
  for (const code of ['eng.1', 'esp.1', 'ger.1', 'ita.1', 'fra.1', 'uefa.champions']) {
    assert.ok(html.includes(`'${code}'`), `missing league code ${code}`);
  }
  assert.ok(html.includes('60000'));
  assert.ok(html.includes("'Retry'"));
  assert.ok(!html.includes('window.alert('));
  assert.ok(!html.includes('no-store'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  // Ensure no invented sample clubs or fake fallback match arrays exist
  for (const forbidden of ['Arsenal', 'Real Madrid', 'Barcelona', 'Bayern Munich', 'Manchester', 'Liverpool', 'PSG', 'Juventus', 'sampleMatches', 'fallbackScores']) {
    assert.ok(!html.includes(forbidden), `unexpected fake data marker: ${forbidden}`);
  }
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch && scriptMatch[1], 'missing inline script');
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

test('social template includes real Social Live (Search, Online Now, Live Now, Go Live, co-host, safety notice, share buttons) with zero fake data', () => {
  const html = buildFallbackAppHtml('Social community app with live video');
  assert.ok(html.includes('id="view-live"'));
  assert.ok(html.includes('data-tab="live"'));
  assert.ok(html.includes('id="rambu-social-live-video"'));
  assert.ok(html.includes('id="rambu-social-cohost-video"'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.startHostLive'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.joinLive'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.listActiveLives'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.toggleMute'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.toggleCamera'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.endHostLive'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.reconnectLive'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.inviteCohost'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.acceptCohostInvite'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.sendLiveComment'));
  assert.ok(html.includes('window.RAMBU_WEBRTC.sendLiveHeart'));
  assert.ok(html.includes('window.RAMBU_SOCIAL.saveProfile'));
  assert.ok(html.includes('window.RAMBU_SOCIAL.searchPeople'));
  assert.ok(html.includes('window.RAMBU_SOCIAL.subscribeOnlineUsers'));
  assert.ok(html.includes('window.RAMBU_SOCIAL.followUser'));
  assert.ok(html.includes('window.RAMBU_SOCIAL.subscribeNotifications'));
  assert.ok(html.includes('Search'));
  assert.ok(html.includes('Online Now'));
  assert.ok(html.includes('Live Now'));
  assert.ok(html.includes('Go Live'));
  assert.ok(html.includes('RAMBU will never ask for OTP, PIN, or password to watch live.'));
  assert.ok(html.includes('WhatsApp'));
  assert.ok(html.includes('Facebook'));
  assert.ok(html.includes('TikTok'));
  assert.ok(html.includes('YouTube'));
  assert.ok(html.includes('Copy Link'));
  assert.ok(html.includes('Tap to Unmute / Play'));
  assert.ok(!html.includes('BigBuckBunny'));
  assert.ok(!html.includes('SAMPLE_STREAM_URL'));
  assert.ok(!html.includes('Maya Lin'));
  assert.ok(!html.includes('Devon Brooks'));
  // Guest watching must NOT be gated by a sign-in redirect
  assert.ok(!html.includes("Sign in first to watch live"));
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch && scriptMatch[1], 'missing inline script');
  assert.doesNotThrow(() => new Function(scriptMatch[1]));
});

