import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import esbuild from 'esbuild';
import {
  buildPublishedNotFoundHtml,
  isValidPublishedSlug,
  prepareStandalonePublishedHtml,
  SAMPLE_STREAM_URL,
} from './publishedHtml';

test('isValidPublishedSlug accepts lowercase slug chars and rejects traversal or invalid input', () => {
  assert.equal(isValidPublishedSlug('social-app'), true);
  assert.equal(isValidPublishedSlug('my-app-12ab'), true);
  assert.equal(isValidPublishedSlug(''), false);
  assert.equal(isValidPublishedSlug('../projects'), false);
  assert.equal(isValidPublishedSlug('Social_App'), false);
  assert.equal(isValidPublishedSlug('a'.repeat(101)), false);
});

test('prepareStandalonePublishedHtml disables false opaque-origin sandbox checks without adding wrappers or iframes', () => {
  const input = `<!DOCTYPE html><html><body><script type="module">
  const IS_OPAQUE_ORIGIN = window.location.origin === 'null';
  console.log(IS_OPAQUE_ORIGIN);
  </script></body></html>`;
  const out = prepareStandalonePublishedHtml(input);
  assert.ok(out.includes('const IS_OPAQUE_ORIGIN = false;'));
  assert.equal(out.includes("window.location.origin === 'null'"), false);
  assert.equal(/<iframe/i.test(out), false);
  assert.equal(/sandbox=/i.test(out), false);

  const input2 = `<!DOCTYPE html><html><body><script type="module">
  const IS_OPAQUE_ORIGIN = !/^https?:\\/\\//i.test(window.location.origin || '');
  </script></body></html>`;
  const out2 = prepareStandalonePublishedHtml(input2);
  assert.ok(out2.includes('const IS_OPAQUE_ORIGIN = false;'));

  const legacyHtml = `<!DOCTYPE html><html><head></head><body><button class="rfb-fab">Firebase Cloud</button><div class="rfb-tabs"></div><div class="rfb-note">Preview frame is isolated.</div><script>const err = "Google Sign-In is blocked inside this preview frame. Open published link.";</script></body></html>`;
  const cleaned = prepareStandalonePublishedHtml(legacyHtml);
  assert.ok(cleaned.includes('data-rambu-hide-dev="true"'));
  assert.equal(cleaned.includes('Google Sign-In is blocked inside this preview frame'), false);
  assert.equal(cleaned.includes('Preview frame is isolated.'), false);
});

test('prepareStandalonePublishedHtml stacks 16:9 Live Room above chat, opens host camera via getUserMedia when Media URL is empty, supports MP4/HLS, and provides End Live for host', async () => {
  const sampleLiveHtml = `<!DOCTYPE html><html><head></head><body>
  <div id="streams-grid"></div>
  <div id="modal-golive" class="hidden"></div>
  <input id="golive-title" /><input id="golive-category" /><input id="golive-media" />
  <div id="view-watch"><div class="watch-container"><div class="video-player-section"><div class="video-box" id="watch-video-box"></div><div id="watch-title"></div><div id="watch-streamer"></div><div id="watch-avatar"></div><button onclick="followStreamer()">Follow</button></div><div class="chat-panel"></div></div></div>
  <script>
    const state = { currentUser: null, streams: [], activeStream: null, currentView: 'feed', chatMessages: [] };
    function submitGoLive() {
      const s = state.currentUser.displayName || state.currentUser.email.split('@')[0];
      return s;
    }
    window.addEventListener('rambu:auth', (e) => {
      state.currentUser = e.detail;
    });
    window.addEventListener('rambu:items', (e) => {
      state.streams = e.detail || [];
    });
  </script></body></html>`;

  const out = prepareStandalonePublishedHtml(sampleLiveHtml);
  assert.equal(out.includes('state.currentUser.email.split('), false);
  assert.ok(out.includes("e.detail && 'user' in e.detail"));
  assert.ok(out.includes('Array.isArray(e && e.detail && e.detail.items)'));
  assert.ok(out.includes('aspect-ratio: 16 / 9 !important;'));
  assert.ok(out.includes('flex-direction: column !important;'));
  assert.ok(out.includes('getUserMedia'));
  assert.ok(out.includes('End Live'));
  assert.ok(out.includes('onAutoplayBlocked'));
  assert.ok(out.includes('Tap to Unmute / Play'));
  assert.ok(out.includes('hls.js'));

  const patchMatch = out.match(/<script data-rambu-livefix="true">([\s\S]*?)<\/script>/i);
  assert.ok(patchMatch);
  assert.doesNotThrow(() => {
    esbuild.transformSync(patchMatch[1], { loader: 'js' });
  });

  // Simulate Albano clicking Go Live Now with empty Media URL and missing email/photoURL
  const createdChildren: Record<string, unknown>[] = [];
  const videoEl = {
    src: '',
    srcObject: null as unknown,
    play: async () => {},
    canPlayType: () => '',
  };
  const actionsHost = {
    id: 'rambu-watch-actions',
    className: '',
    children: [] as Record<string, unknown>[],
    appendChild(el: Record<string, unknown>) {
      this.children.push(el);
      createdChildren.push(el);
    },
  };
  const els: Record<string, { value: string; innerText: string; innerHTML: string; classList: { remove: () => void; add: () => void }; dataset: Record<string, string> }> = {
    'golive-title': { value: 'Evening Coding Live', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'golive-category': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'golive-media': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'streams-grid': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'watch-title': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'watch-streamer': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'watch-avatar': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'watch-video-box': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'modal-golive': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'auth-header-action': { value: '', innerText: '', innerHTML: '', classList: { remove: () => {}, add: () => {} }, dataset: {} },
    'live-video': videoEl as unknown as { value: string; innerText: string; innerHTML: string; classList: { remove: () => void; add: () => void }; dataset: Record<string, string> },
    'rambu-watch-actions': actionsHost as unknown as { value: string; innerText: string; innerHTML: string; classList: { remove: () => void; add: () => void }; dataset: Record<string, string> },
  };
  let savedPayload: Record<string, unknown> | null = null;
  let deletedId = '';
  let camStopped = false;
  let switchedTo = '';
  let getUserMediaCalled = false;
  const toasts: string[] = [];
  const fakeStream = {
    getTracks: () => [{ stop: () => { camStopped = true; } }],
  };
  const ctx: Record<string, unknown> = {
    state: { currentUser: null, streams: [], activeStream: null, currentView: 'feed', chatMessages: [] },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => {
          getUserMediaCalled = true;
          return fakeStream;
        },
      },
    },
    document: {
      readyState: 'complete',
      getElementById: (id: string) => els[id] ?? null,
      querySelector: () => null,
      createElement: () => ({ id: '', type: '', className: '', textContent: '', onclick: null, remove: () => {} }),
      addEventListener: () => {},
    },
    window: null as unknown,
    setTimeout: () => 0,
    showToast: (m: string) => toasts.push(m),
    switchView: (v: string) => { switchedTo = v; },
    closeGoLiveModal: () => {},
    loadChatMessages: () => {},
    RAMBU_FIREBASE: {
      getUser: () => ({ uid: 'uid-albano', displayName: 'Albano', email: undefined, photoURL: undefined }),
      getItems: () => [],
      createItem: async (p: Record<string, unknown>) => {
        savedPayload = p;
        return { id: 'firestore-live-1' };
      },
      deleteItem: async (id: string) => { deletedId = id; },
    },
    addEventListener: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(patchMatch[1], ctx);

  await (ctx.submitGoLive as () => Promise<void>)();
  // Let microtask for getUserMedia settle
  await new Promise((r) => setTimeout(r, 10));

  assert.ok(savedPayload);
  assert.equal((savedPayload as { title: string }).title, 'Evening Coding Live');
  assert.equal((savedPayload as { body: string }).body, 'General');
  assert.equal((savedPayload as { mediaUrl: string }).mediaUrl, '');
  assert.equal(((savedPayload as { meta: { streamer: string } }).meta).streamer, 'Albano');
  assert.equal(switchedTo, 'watch');
  assert.equal(getUserMediaCalled, true);
  assert.equal(videoEl.srcObject, fakeStream);
  assert.ok(els['watch-video-box'].innerHTML.includes('rambu-live-badge'));
  assert.ok(createdChildren.some((el) => el.textContent === 'Mute'));
  assert.ok(createdChildren.some((el) => el.textContent === 'Camera Off'));
  assert.ok(createdChildren.some((el) => el.textContent === 'End Live'));
  assert.ok(toasts.includes('You are now live!'));
  assert.equal(out.includes('rambu-play-sample'), false);

  // Host clicks End Live -> stops camera, deletes from Firestore, returns to feed
  await (ctx.endLiveStream as (id: string) => Promise<void>)('firestore-live-1');
  assert.equal(camStopped, true);
  assert.equal(deletedId, 'firestore-live-1');
  assert.equal(switchedTo, 'feed');

  // Viewer joining a live stream with empty mediaUrl uses WebRTC, NOT SAMPLE_STREAM_URL
  videoEl.src = '';
  (ctx.state as { currentUser: unknown; streams: unknown[] }).currentUser = { uid: 'viewer-99', displayName: 'Viewer' };
  (ctx.state as { streams: unknown[] }).streams = [{ id: 'host-live-7', title: 'Host Cam', authorId: 'host-1', mediaUrl: '' }];
  (ctx.openStream as (id: string) => void)('host-live-7');
  assert.equal(videoEl.src, '');
  assert.equal(els['watch-video-box'].innerHTML.includes(SAMPLE_STREAM_URL), false);

  // Verify MP4 playback URL works directly when provided
  assert.ok(SAMPLE_STREAM_URL.endsWith('.mp4'));
  els['golive-title'].value = 'MP4 Demo';
  els['golive-media'].value = SAMPLE_STREAM_URL;
  await (ctx.submitGoLive as () => Promise<void>)();
  assert.equal(videoEl.src, SAMPLE_STREAM_URL);
});

test('buildPublishedNotFoundHtml escapes message text cleanly', () => {
  const html = buildPublishedNotFoundHtml('<script>alert(1)</script>');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('App not available'));
});
