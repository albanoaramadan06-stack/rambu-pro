import { injectPwaAndGpsRuntime } from './appPwaRuntime.ts';
import { buildSeoAndJsonLdTags } from './appPlayStore.ts';

const SLUG_RE = /^[a-z0-9-]{1,100}$/;
export const SAMPLE_STREAM_URL =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4';

export function isValidPublishedSlug(slug: string): boolean {
  return SLUG_RE.test(String(slug ?? '').trim());
}

export function escapePublishedText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildLiveStreamStylePatch(): string {
  return `<style data-rambu-livefix="true">
  #view-watch {
    overflow-y: auto !important;
    padding-bottom: 92px !important;
  }
  #view-watch .watch-container {
    display: flex !important;
    flex-direction: column !important;
    height: auto !important;
    min-height: 0 !important;
    max-width: 960px;
    margin: 0 auto;
    gap: 1rem !important;
  }
  #view-watch .video-player-section {
    display: flex !important;
    flex-direction: column !important;
    gap: 0.75rem !important;
    overflow: visible !important;
    flex-shrink: 0 !important;
    width: 100% !important;
  }
  #view-watch .video-box {
    position: relative !important;
    width: 100% !important;
    aspect-ratio: 16 / 9 !important;
    min-height: 200px !important;
    flex-shrink: 0 !important;
    background: #000 !important;
    border-radius: 12px !important;
    overflow: hidden !important;
    border: 1px solid #262634 !important;
    display: block !important;
  }
  #view-watch .video-box video {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
    object-fit: cover !important;
    display: block !important;
    background: #000;
  }
  #view-watch .video-box video.rambu-mirror {
    transform: scaleX(-1);
  }
  .rambu-live-badge {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 999px;
    background: #e11d48;
    color: #fff;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.05em;
    box-shadow: 0 4px 14px rgba(225, 29, 72, 0.45);
    pointer-events: none;
  }
  .rambu-live-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #fff;
    animation: rambuPulse 1.2s ease-in-out infinite;
  }
  @keyframes rambuPulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  .rambu-cam-fallback {
    position: absolute;
    inset: 0;
    z-index: 5;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 18px;
    text-align: center;
    background: rgba(9, 9, 13, 0.9);
    color: #f4f3f8;
    font-size: 13px;
  }
  .rambu-cam-fallback p {
    max-width: 320px;
    color: #a6a3b8;
    line-height: 1.45;
  }
  .rambu-cam-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  .rambu-ctrl-btn {
    background: #181822 !important;
    color: #f4f3f8 !important;
    border: 1px solid #262634 !important;
    padding: 0.45rem 0.75rem !important;
    border-radius: 8px !important;
    font-size: 0.78rem !important;
    font-weight: 600 !important;
    cursor: pointer !important;
    white-space: nowrap !important;
  }
  .rambu-ctrl-btn.active {
    background: #3f1d2e !important;
    border-color: #e11d48 !important;
    color: #fecdd3 !important;
  }
  .rambu-end-live-btn {
    background: #e11d48 !important;
    color: #fff !important;
    border: none !important;
    padding: 0.5rem 0.9rem !important;
    border-radius: 8px !important;
    font-size: 0.85rem !important;
    font-weight: 700 !important;
    cursor: pointer !important;
    white-space: nowrap !important;
  }
  .rambu-end-live-btn:hover {
    background: #be123c !important;
  }
  .rambu-webrtc-status {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 6;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(9, 9, 13, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: #f4f3f8;
    font-size: 11px;
    font-weight: 600;
    pointer-events: none;
  }
  .rambu-unmute-btn {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    z-index: 7;
    padding: 8px 16px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: rgba(9, 9, 13, 0.88);
    color: #facc15;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5);
  }
  #view-watch .rambu-watch-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  #view-watch .chat-panel {
    width: 100% !important;
    height: auto !important;
    min-height: 320px !important;
    max-height: 460px !important;
    flex-shrink: 0 !important;
  }
  #view-watch .chat-messages {
    min-height: 180px !important;
    max-height: 320px !important;
    overflow-y: auto !important;
  }
</style>`;
}

function buildLiveStreamRuntimePatch(): string {
  return `<script data-rambu-livefix="true">
(function () {
  var SAMPLE_STREAM_URL = '${SAMPLE_STREAM_URL}';
  var activeMediaStream = null;
  var activeHls = null;

  function escHtml(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeHttpsUrl(url) {
    var u = String(url || '').trim();
    if (!u) return '';
    return u.indexOf('https://') === 0 || u.indexOf('http://') === 0 ? u : '';
  }

  function isHlsUrl(url) {
    var clean = String(url || '').toLowerCase().split('?')[0].split('#')[0];
    return clean.endsWith('.m3u8');
  }

  function stopActivePlayback() {
    if (activeHls) {
      try { activeHls.destroy(); } catch (_) {}
      activeHls = null;
    }
    if (window.RAMBU_WEBRTC) {
      try {
        if (typeof window.RAMBU_WEBRTC.endHostLive === 'function') window.RAMBU_WEBRTC.endHostLive().catch(function () {});
        if (typeof window.RAMBU_WEBRTC.leaveLive === 'function') window.RAMBU_WEBRTC.leaveLive().catch(function () {});
      } catch (_) {}
    }
    if (activeMediaStream) {
      try {
        activeMediaStream.getTracks().forEach(function (t) {
          try { t.stop(); } catch (_) {}
        });
      } catch (_) {}
      activeMediaStream = null;
    }
  }

  function getSafeUser(raw) {
    var u = raw && typeof raw === 'object' && 'user' in raw ? raw.user : raw;
    if (!u && window.RAMBU_FIREBASE && typeof window.RAMBU_FIREBASE.getUser === 'function') {
      u = window.RAMBU_FIREBASE.getUser();
    }
    if (!u) return null;
    var email = String(u.email || '').trim();
    var emailPrefix = (email || '').split('@')[0] || '';
    var displayName = String(u.displayName || '').trim() || emailPrefix || 'Creator';
    return {
      uid: String(u.uid || ''),
      displayName: displayName,
      email: email,
      photoURL: safeHttpsUrl(u.photoURL || '')
    };
  }

  function parseMeta(raw) {
    if (!raw || typeof raw !== 'string') return {};
    try {
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function normalizeStream(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var meta = parseMeta(s.meta_json);
    var title = String(s.title || meta.title || '').trim() || 'Untitled Live Stream';
    var category = String(s.category || meta.category || s.body || '').trim() || 'General';
    var rawMedia = safeHttpsUrl(s.mediaUrl || s.media_url || meta.mediaUrl || '');
    var streamer = String(s.streamer || s.author_name || meta.streamer || '').trim() || 'Creator';
    var authorId = String(s.authorId || s.user_id || meta.authorId || '');
    var photoURL = safeHttpsUrl(s.photoURL || meta.photoURL || '');
    var viewers = Number(s.viewers || meta.viewers || 1);
    if (!isFinite(viewers) || viewers < 1) viewers = 1;
    return {
      id: String(s.id || ('live_' + Date.now())),
      title: title,
      category: category,
      body: category,
      mediaUrl: rawMedia,
      media_url: rawMedia,
      streamer: streamer,
      author_name: streamer,
      authorId: authorId,
      user_id: authorId,
      photoURL: photoURL,
      viewers: Math.floor(viewers),
      created_at: s.created_at || null
    };
  }

  function safeNotify(msg) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg);
    }
  }

  function syncHeader(user) {
    var headerAction = document.getElementById('auth-header-action');
    if (!headerAction) return;
    if (user) {
      headerAction.innerHTML = '<button class="btn btn-secondary" onclick="switchView(\\'profile\\')">' + escHtml(user.displayName) + '</button>';
    } else {
      headerAction.innerHTML = '<button class="btn" onclick="openAuthModal()">Sign In</button>';
    }
  }

  function createLiveBadgeHtml(label) {
    return '<div class="rambu-live-badge"><span class="rambu-live-dot"></span><span>' + escHtml(label || 'LIVE') + '</span></div>';
  }

  function loadHlsScript() {
    return new Promise(function (resolve, reject) {
      if (window.Hls) return resolve(window.Hls);
      var existing = document.querySelector('script[data-rambu-hls="true"]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(window.Hls); });
        existing.addEventListener('error', reject);
        return;
      }
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
      s.setAttribute('data-rambu-hls', 'true');
      s.onload = function () { resolve(window.Hls); };
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  function mountVideoUrl(videoBox, url, badgeLabel) {
    var safeUrl = safeHttpsUrl(url) || SAMPLE_STREAM_URL;
    videoBox.innerHTML =
      createLiveBadgeHtml(badgeLabel || 'LIVE') +
      '<video id="live-video" controls autoplay muted playsinline></video>';
    var video = document.getElementById('live-video');
    if (!video) return;

    if (isHlsUrl(safeUrl)) {
      if (video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = safeUrl;
        if (typeof video.play === 'function') video.play().catch(function () {});
      } else {
        loadHlsScript()
          .then(function (HlsLib) {
            if (HlsLib && HlsLib.isSupported()) {
              activeHls = new HlsLib();
              activeHls.loadSource(safeUrl);
              activeHls.attachMedia(video);
              activeHls.on(HlsLib.Events.MANIFEST_PARSED, function () {
                if (typeof video.play === 'function') video.play().catch(function () {});
              });
            } else {
              video.src = safeUrl;
            }
          })
          .catch(function () {
            video.src = safeUrl;
          });
      }
    } else {
      video.src = safeUrl;
      if (typeof video.play === 'function') video.play().catch(function () {});
    }
  }

  function setWebRtcStatus(videoBox, label) {
    if (!videoBox) return;
    var badge = document.getElementById('rambu-webrtc-status');
    if (!label) {
      if (badge) badge.remove();
      return;
    }
    if (!badge && typeof videoBox.insertAdjacentHTML === 'function') {
      videoBox.insertAdjacentHTML('beforeend', '<div id="rambu-webrtc-status" class="rambu-webrtc-status">' + escHtml(label) + '</div>');
      return;
    }
    if (badge) badge.textContent = label;
  }

  function mountHostCamera(videoBox, stream) {
    videoBox.innerHTML =
      createLiveBadgeHtml('LIVE') +
      '<video id="live-video" class="rambu-mirror" autoplay muted playsinline></video>';
    var video = document.getElementById('live-video');

    if (window.RAMBU_WEBRTC && typeof window.RAMBU_WEBRTC.startHostLive === 'function') {
      setWebRtcStatus(videoBox, 'Starting broadcast...');
      window.RAMBU_WEBRTC
        .startHostLive({
          liveId: stream.id,
          title: stream.title,
          category: stream.category,
          videoEl: video,
          onState: function (st) {
            setWebRtcStatus(videoBox, st);
          },
          onViewerCount: function (cnt) {
            setWebRtcStatus(videoBox, 'LIVE · ' + cnt + ' watching');
          }
        })
        .then(function (res) {
          if (res && res.stream) activeMediaStream = res.stream;
        })
        .catch(function (err) {
          var msg = (err && err.message) ? err.message : 'Camera permission was blocked.';
          showCameraFallback(videoBox, stream, 'Could not start live camera: ' + msg);
        });
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showCameraFallback(videoBox, stream, 'Camera access is not available in this browser.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true
      })
      .catch(function () {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      })
      .then(function (mediaStream) {
        activeMediaStream = mediaStream;
        if (video) {
          video.srcObject = mediaStream;
          if (typeof video.play === 'function') video.play().catch(function () {});
        }
      })
      .catch(function (err) {
        var msg = (err && err.message) ? err.message : 'Camera permission was blocked.';
        showCameraFallback(videoBox, stream, 'Could not open your camera: ' + msg);
      });
  }

  function mountViewerWebRtc(videoBox, stream) {
    videoBox.innerHTML =
      createLiveBadgeHtml('LIVE') +
      '<video id="live-video" controls autoplay playsinline></video>' +
      '<div id="rambu-webrtc-status" class="rambu-webrtc-status">Connecting to host...</div>';
    var video = document.getElementById('live-video');

    if (!window.RAMBU_WEBRTC || typeof window.RAMBU_WEBRTC.joinLive !== 'function') {
      showViewerStatusFallback(videoBox, stream, 'Sign in and refresh to connect to this live stream.', false);
      return;
    }

    window.RAMBU_WEBRTC
      .joinLive({
        liveId: stream.id,
        videoEl: video,
        onState: function (st) {
          setWebRtcStatus(videoBox, st);
        },
        onAutoplayBlocked: function () {
          var prevUnmute = document.getElementById('rambu-unmute-overlay');
          if (prevUnmute) prevUnmute.remove();
          if (typeof document.createElement !== 'function' || typeof videoBox.appendChild !== 'function') return;
          var btn = document.createElement('button');
          btn.id = 'rambu-unmute-overlay';
          btn.type = 'button';
          btn.className = 'rambu-unmute-btn';
          btn.textContent = 'Tap to Unmute / Play';
          btn.onclick = function () {
            if (video) {
              video.muted = false;
              if (typeof video.play === 'function') video.play().catch(function () {});
            }
            if (typeof btn.remove === 'function') btn.remove();
          };
          videoBox.appendChild(btn);
        },
        onEnded: function () {
          showViewerStatusFallback(videoBox, stream, 'This live stream has ended.', true);
        }
      })
      .catch(function (err) {
        var msg = (err && err.message) ? err.message : 'Could not join live stream.';
        showViewerStatusFallback(videoBox, stream, msg, false);
      });
  }

  function showViewerStatusFallback(videoBox, stream, reason, isEnded) {
    videoBox.innerHTML =
      (isEnded ? '' : createLiveBadgeHtml('LIVE')) +
      '<div class="rambu-cam-fallback">' +
        '<strong>' + (isEnded ? 'Stream ended' : 'Connecting to live stream') + '</strong>' +
        '<p>' + escHtml(reason) + '</p>' +
        '<div class="rambu-cam-actions">' +
          (isEnded
            ? '<button type="button" class="btn" id="rambu-back-feed">Back to Feed</button>'
            : '<button type="button" class="btn" id="rambu-reconnect-live">Reconnect</button>') +
        '</div>' +
      '</div>';
    var recBtn = document.getElementById('rambu-reconnect-live');
    if (recBtn) {
      recBtn.onclick = function () { mountViewerWebRtc(videoBox, stream); };
    }
    var backBtn = document.getElementById('rambu-back-feed');
    if (backBtn) {
      backBtn.onclick = function () { window.switchView('feed'); };
    }
  }

  function showCameraFallback(videoBox, stream, reason) {
    videoBox.innerHTML =
      createLiveBadgeHtml('LIVE') +
      '<div class="rambu-cam-fallback">' +
        '<strong>Camera unavailable</strong>' +
        '<p>' + escHtml(reason) + '</p>' +
        '<div class="rambu-cam-actions">' +
          '<button type="button" class="btn" id="rambu-retry-cam">Retry Camera</button>' +
        '</div>' +
      '</div>';
    var retryBtn = document.getElementById('rambu-retry-cam');
    if (retryBtn) {
      retryBtn.onclick = function () { mountHostCamera(videoBox, stream); };
    }
  }

  function renderWatchActions(stream, isHost) {
    var followBtn = document.querySelector('#view-watch button[onclick*="followStreamer"]');
    var actionsHost = document.getElementById('rambu-watch-actions');
    if (!actionsHost && followBtn && followBtn.parentElement) {
      actionsHost = document.createElement('div');
      actionsHost.id = 'rambu-watch-actions';
      actionsHost.className = 'rambu-watch-actions';
      followBtn.parentElement.appendChild(actionsHost);
      actionsHost.appendChild(followBtn);
    }
    if (!actionsHost) return;
    ['rambu-end-live-btn', 'rambu-mute-btn', 'rambu-cam-btn', 'rambu-reconnect-btn'].forEach(function (cid) {
      var prev = document.getElementById(cid);
      if (prev) prev.remove();
    });

    if (isHost) {
      var muteBtn = document.createElement('button');
      muteBtn.id = 'rambu-mute-btn';
      muteBtn.type = 'button';
      muteBtn.className = 'rambu-ctrl-btn';
      muteBtn.textContent = 'Mute';
      muteBtn.onclick = function () {
        var muted = false;
        if (window.RAMBU_WEBRTC && typeof window.RAMBU_WEBRTC.toggleMute === 'function') {
          muted = window.RAMBU_WEBRTC.toggleMute();
        } else if (activeMediaStream) {
          var aTracks = activeMediaStream.getAudioTracks();
          if (aTracks.length) {
            muted = aTracks[0].enabled;
            aTracks.forEach(function (t) { t.enabled = !muted; });
          }
        }
        muteBtn.textContent = muted ? 'Unmute' : 'Mute';
        if (muted) muteBtn.classList.add('active');
        else muteBtn.classList.remove('active');
      };
      actionsHost.appendChild(muteBtn);

      var camBtn = document.createElement('button');
      camBtn.id = 'rambu-cam-btn';
      camBtn.type = 'button';
      camBtn.className = 'rambu-ctrl-btn';
      camBtn.textContent = 'Camera Off';
      camBtn.onclick = function () {
        var off = false;
        if (window.RAMBU_WEBRTC && typeof window.RAMBU_WEBRTC.toggleCamera === 'function') {
          off = window.RAMBU_WEBRTC.toggleCamera();
        } else if (activeMediaStream) {
          var vTracks = activeMediaStream.getVideoTracks();
          if (vTracks.length) {
            off = vTracks[0].enabled;
            vTracks.forEach(function (t) { t.enabled = !off; });
          }
        }
        camBtn.textContent = off ? 'Camera On' : 'Camera Off';
        if (off) camBtn.classList.add('active');
        else camBtn.classList.remove('active');
      };
      actionsHost.appendChild(camBtn);

      var endBtn = document.createElement('button');
      endBtn.id = 'rambu-end-live-btn';
      endBtn.type = 'button';
      endBtn.className = 'rambu-end-live-btn';
      endBtn.textContent = 'End Live';
      endBtn.onclick = function () {
        window.endLiveStream(stream.id);
      };
      actionsHost.appendChild(endBtn);
    } else if (!stream.mediaUrl) {
      var recBtn = document.createElement('button');
      recBtn.id = 'rambu-reconnect-btn';
      recBtn.type = 'button';
      recBtn.className = 'rambu-ctrl-btn';
      recBtn.textContent = 'Reconnect';
      recBtn.onclick = function () {
        var videoBox = document.getElementById('watch-video-box');
        if (videoBox) mountViewerWebRtc(videoBox, stream);
      };
      actionsHost.appendChild(recBtn);
    }
  }

  // Stop host camera / WebRTC peers when navigating away from Watch room
  var origSwitchView = window.switchView;
  window.switchView = function (viewName) {
    if (viewName !== 'watch') {
      stopActivePlayback();
    }
    if (typeof origSwitchView === 'function') {
      origSwitchView(viewName);
    }
  };

  window.endLiveStream = async function (id) {
    stopActivePlayback();
    var targetId = String(id || (typeof state !== 'undefined' && state.activeStream ? state.activeStream.id : ''));
    try {
      if (targetId && window.RAMBU_FIREBASE && typeof window.RAMBU_FIREBASE.deleteItem === 'function') {
        await window.RAMBU_FIREBASE.deleteItem(targetId);
      }
      if (typeof state !== 'undefined') {
        state.streams = Array.isArray(state.streams)
          ? state.streams.filter(function (s) { return s && s.id !== targetId; })
          : [];
        state.activeStream = null;
      }
      window.renderFeed();
      safeNotify('Live stream ended.');
      window.switchView('feed');
    } catch (err) {
      safeNotify('Failed to end live stream: ' + (err && err.message ? err.message : 'Error'));
    }
  };

  window.renderFeed = function () {
    var grid = document.getElementById('streams-grid');
    if (!grid || typeof state === 'undefined') return;
    var list = Array.isArray(state.streams) ? state.streams.map(normalizeStream) : [];
    state.streams = list;
    if (list.length === 0) {
      grid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: var(--text-muted); padding: 3rem;">No live streams right now. Be the first to go live!</div>';
      return;
    }
    var user = getSafeUser(state.currentUser);
    grid.innerHTML = list.map(function (stream) {
      var isOwner = Boolean(user && user.uid && stream.authorId === user.uid);
      var initials = (stream.streamer || stream.title || 'U').substring(0, 2).toUpperCase();
      var avatarInner = stream.photoURL
        ? '<img src="' + escHtml(stream.photoURL) + '" alt="' + escHtml(stream.streamer) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />'
        : escHtml(initials);
      var safeId = escHtml(stream.id);
      return (
        '<div class="stream-card">' +
          '<div class="stream-thumb" onclick="openStream(\\'' + safeId + '\\')">' +
            '<div class="live-tag">LIVE</div>' +
            '<div class="viewer-count">' + stream.viewers + '</div>' +
            '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="1.5"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>' +
          '</div>' +
          (isOwner ? '<button class="delete-stream-btn" onclick="endLiveStream(\\'' + safeId + '\\')" title="End Live">✕</button>' : '') +
          '<div class="stream-info" onclick="openStream(\\'' + safeId + '\\')">' +
            '<div class="avatar">' + avatarInner + '</div>' +
            '<div class="stream-details">' +
              '<h4>' + escHtml(stream.title) + '</h4>' +
              '<p>' + escHtml(stream.streamer) + '</p>' +
              '<p style="color: var(--primary); font-size: 0.75rem; margin-top: 2px;">' + escHtml(stream.category) + '</p>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  };

  window.openStream = function (id) {
    if (typeof state === 'undefined') return;
    stopActivePlayback();
    var list = Array.isArray(state.streams) ? state.streams.map(normalizeStream) : [];
    state.streams = list;
    var stream = list.find(function (s) { return s.id === String(id); }) || (state.activeStream && state.activeStream.id === String(id) ? normalizeStream(state.activeStream) : null);
    if (!stream) return;
    state.activeStream = stream;

    var user = getSafeUser(state.currentUser);
    var isHost = Boolean(user && user.uid && stream.authorId === user.uid);

    var watchTitle = document.getElementById('watch-title');
    var watchStreamer = document.getElementById('watch-streamer');
    var watchAvatar = document.getElementById('watch-avatar');
    if (watchTitle) watchTitle.innerText = stream.title;
    if (watchStreamer) watchStreamer.innerText = stream.streamer || 'Creator';
    if (watchAvatar) {
      if (stream.photoURL) {
        watchAvatar.innerHTML = '<img src="' + escHtml(stream.photoURL) + '" alt="' + escHtml(stream.streamer) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />';
      } else {
        watchAvatar.innerText = (stream.streamer || 'SP').substring(0, 2).toUpperCase();
      }
    }

    renderWatchActions(stream, isHost);

    // Switch to watch view BEFORE mounting video/camera so dimensions are live
    window.switchView('watch');

    var videoBox = document.getElementById('watch-video-box');
    if (videoBox) {
      var customUrl = safeHttpsUrl(stream.mediaUrl || stream.media_url);
      if (customUrl) {
        mountVideoUrl(videoBox, customUrl, 'LIVE');
      } else if (isHost) {
        mountHostCamera(videoBox, stream);
      } else {
        mountViewerWebRtc(videoBox, stream);
      }
    }

    if (typeof window.loadChatMessages === 'function') window.loadChatMessages(stream.id);
  };

  window.sendChatMessage = function () {
    var input = document.getElementById('chat-input');
    if (!input || typeof state === 'undefined') return;
    var text = String(input.value || '').trim();
    if (!text) return;
    var user = getSafeUser(state.currentUser);
    state.chatMessages.push({
      user: user ? user.displayName : 'Guest',
      text: text,
      time: Date.now()
    });
    input.value = '';
    if (typeof window.renderChatMessages === 'function') window.renderChatMessages();
  };

  window.renderProfile = function () {
    var container = document.getElementById('profile-content');
    if (!container || typeof state === 'undefined') return;
    var user = getSafeUser(state.currentUser);
    state.currentUser = user;
    if (!user) {
      container.innerHTML =
        '<div class="profile-avatar">?</div>' +
        '<h2>Guest User</h2>' +
        '<p style="color: var(--text-muted); margin-top: 0.25rem;">Sign in to access creator features and live streaming.</p>' +
        '<button class="btn" style="margin-top: 1.5rem;" onclick="openAuthModal()">Sign In / Sign Up</button>';
      return;
    }
    var avatarHtml = user.photoURL
      ? '<div class="profile-avatar"><img src="' + escHtml(user.photoURL) + '" alt="' + escHtml(user.displayName) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" /></div>'
      : '<div class="profile-avatar">' + escHtml((user.displayName || 'M').substring(0, 2).toUpperCase()) + '</div>';
    container.innerHTML =
      avatarHtml +
      '<h2>' + escHtml(user.displayName) + '</h2>' +
      '<p style="color: var(--text-muted); margin-top: 0.25rem;">' + escHtml(user.email || 'Signed in with Firebase') + '</p>' +
      '<div style="margin-top: 1.5rem; display: flex; justify-content: center; gap: 2rem;">' +
        '<div><h4 style="font-size: 1.25rem;">0</h4><p style="color: var(--text-muted); font-size: 0.8rem;">Followers</p></div>' +
        '<div><h4 style="font-size: 1.25rem;">0</h4><p style="color: var(--text-muted); font-size: 0.8rem;">Following</p></div>' +
      '</div>' +
      '<button class="btn btn-secondary" style="margin-top: 2rem;" onclick="window.RAMBU_FIREBASE && window.RAMBU_FIREBASE.signOut()">Sign Out</button>';
  };

  window.openGoLiveModal = function () {
    var user = getSafeUser(typeof state !== 'undefined' ? state.currentUser : null);
    if (!user) {
      if (typeof window.openAuthModal === 'function') window.openAuthModal();
      safeNotify('Please sign in to go live.');
      return;
    }
    if (typeof state !== 'undefined') state.currentUser = user;
    var modal = document.getElementById('modal-golive');
    if (modal) modal.classList.remove('hidden');
  };

  window.submitGoLive = async function () {
    if (typeof state === 'undefined') return;
    var user = getSafeUser(state.currentUser);
    if (!user) {
      safeNotify('Please sign in first to go live.');
      if (typeof window.openAuthModal === 'function') window.openAuthModal();
      return;
    }
    state.currentUser = user;

    var titleEl = document.getElementById('golive-title');
    var catEl = document.getElementById('golive-category');
    var mediaEl = document.getElementById('golive-media');

    var title = String((titleEl && titleEl.value) || '').trim();
    var category = String((catEl && catEl.value) || '').trim() || 'General';
    var rawMedia = safeHttpsUrl((mediaEl && mediaEl.value) || '');

    if (!title) {
      safeNotify('Please enter a stream title.');
      return;
    }

    var streamer = user.displayName || 'Creator';
    var payload = {
      title: title,
      body: category,
      mediaUrl: rawMedia,
      meta: {
        category: category,
        streamer: streamer,
        authorId: user.uid,
        photoURL: user.photoURL,
        viewers: 1
      }
    };

    try {
      var createdId = 'live_' + Date.now();
      if (window.RAMBU_FIREBASE && typeof window.RAMBU_FIREBASE.createItem === 'function') {
        var docRef = await window.RAMBU_FIREBASE.createItem(payload);
        if (docRef && docRef.id) {
          createdId = String(docRef.id);
        }
      }

      var createdStream = normalizeStream({
        id: createdId,
        title: title,
        category: category,
        body: category,
        mediaUrl: rawMedia,
        streamer: streamer,
        authorId: user.uid,
        photoURL: user.photoURL,
        viewers: 1
      });

      var currentList = Array.isArray(state.streams) ? state.streams.filter(function (s) { return s && s.id !== createdStream.id; }) : [];
      currentList.unshift(createdStream);
      state.streams = currentList;
      state.activeStream = createdStream;

      if (titleEl) titleEl.value = '';
      if (catEl) catEl.value = '';
      if (mediaEl) mediaEl.value = '';

      if (typeof window.closeGoLiveModal === 'function') window.closeGoLiveModal();
      window.renderFeed();
      safeNotify('You are now live!');
      window.openStream(createdStream.id);
    } catch (err) {
      var msg = err && err.message ? err.message : 'Unable to start live stream.';
      safeNotify('Failed to start stream: ' + msg);
    }
  };

  window.addEventListener('rambu:auth', function (e) {
    if (typeof state === 'undefined') return;
    var user = getSafeUser(e && e.detail);
    state.currentUser = user;
    syncHeader(user);
    if (state.currentView === 'profile') window.renderProfile();
    if (state.currentView === 'watch' && state.activeStream) {
      var isHost = Boolean(user && user.uid && state.activeStream.authorId === user.uid);
      renderWatchActions(state.activeStream, isHost);
    }
    window.renderFeed();
  });

  window.addEventListener('rambu:items', function (e) {
    if (typeof state === 'undefined') return;
    var rawList = e && e.detail && Array.isArray(e.detail.items)
      ? e.detail.items
      : (e && Array.isArray(e.detail) ? e.detail : []);
    state.streams = rawList.map(normalizeStream);
    window.renderFeed();
  });

  window.addEventListener('beforeunload', stopActivePlayback);

  function hydrateFromRuntime() {
    if (typeof state === 'undefined' || !window.RAMBU_FIREBASE) return;
    var u = getSafeUser(window.RAMBU_FIREBASE.getUser ? window.RAMBU_FIREBASE.getUser() : null);
    if (u) {
      state.currentUser = u;
      syncHeader(u);
    }
    var its = window.RAMBU_FIREBASE.getItems ? window.RAMBU_FIREBASE.getItems() : null;
    if (Array.isArray(its)) {
      state.streams = its.map(normalizeStream);
      window.renderFeed();
    }
    var gBtn = document.querySelector('#modal-auth button[onclick*="signInWithGoogle"]');
    if (gBtn && !gBtn.dataset.rambuBound) {
      gBtn.dataset.rambuBound = '1';
      gBtn.removeAttribute('onclick');
      gBtn.addEventListener('click', async function () {
        try {
          await window.RAMBU_FIREBASE.signInWithGoogle();
          if (typeof window.closeAuthModal === 'function') window.closeAuthModal();
          safeNotify('Signed in with Google!');
        } catch (err) {
          safeNotify('Google sign-in error: ' + (err && err.message ? err.message : 'Failed'));
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hydrateFromRuntime);
  } else {
    hydrateFromRuntime();
  }
  setTimeout(hydrateFromRuntime, 250);
  setTimeout(hydrateFromRuntime, 900);
})();
</script>`;
}

export interface PreparePublishedOptions {
  slug?: string;
  appName?: string;
  origin?: string;
  description?: string;
}

function readTitleFallback(html: string, slug?: string): string {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (m && m[1] && m[1].trim()) {
    return m[1].trim().slice(0, 60);
  }
  if (slug) {
    return slug
      .split('-')
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ');
  }
  return 'App';
}

/**
 * Ensures a published standalone HTML document served over HTTP/HTTPS never
 * triggers false opaque-origin sandbox checks and fixes known generated-app
 * event-shape / unguarded .split() / Live Room player bugs without adding wrappers or iframes.
 */
export function prepareStandalonePublishedHtml(
  rawHtml: string,
  options?: PreparePublishedOptions
): string {
  let html = String(rawHtml ?? '').trim();
  if (!html) return '';

  // Never trigger false sandbox detection or legacy dev/admin overlays on standalone pages
  html = html.replace(
    /const\s+IS_OPAQUE_ORIGIN\s*=\s*[^;]+;/g,
    'const IS_OPAQUE_ORIGIN = false;'
  );
  html = html.replace(
    /Google Sign-In is blocked inside this preview frame\.[^'"]*/g,
    'Optional sign-in is unavailable here. You can keep using the app as a guest.'
  );
  html = html.replace(
    /Email Sign-(?:Up|In) is blocked inside this preview frame\.[^'"]*/g,
    'Optional sign-in is unavailable here. You can keep using the app as a guest.'
  );
  html = html.replace(
    /Preview frame is isolated\.[^'"]*/g,
    ''
  );
  if (!html.includes('data-rambu-hide-dev="true"')) {
    const hideDevStyle = '<style data-rambu-hide-dev="true">.rfb-fab,.rfb-tabs,.rfb-note,.rpwa-bar,.rpwa-chip,.rtrk-fab{display:none!important;}#modal-golive,#modal-auth,.modal,[role="dialog"],.rfb-backdrop,.rpwa-modal-bg,.rtrk-bg,#social-profile-modal{z-index:100000!important;}</style>';
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${hideDevStyle}\n</head>`);
    } else {
      html = `${hideDevStyle}\n${html}`;
    }
  }

  // Guard any unguarded .email.split(...) occurrences across generated scripts
  html = html.replace(
    /state\.currentUser\.email\.split\(([^)]+)\)/g,
    "((state.currentUser && state.currentUser.email ? String(state.currentUser.email) : '').split($1))"
  );

  // Fix exact event payload shapes in older generated apps
  html = html.replace(
    /state\.currentUser\s*=\s*e\.detail\s*;/g,
    "state.currentUser = (e && e.detail && 'user' in e.detail) ? e.detail.user : (e && e.detail ? e.detail : null);"
  );
  html = html.replace(
    /state\.streams\s*=\s*e\.detail\s*\|\|\s*\[\s*\]\s*;/g,
    'state.streams = Array.isArray(e && e.detail && e.detail.items) ? e.detail.items : (Array.isArray(e && e.detail) ? e.detail : []);'
  );

  // Apply safe StreamPulse Live Room & Go Live runtime patch when live-stream markup is present
  const isLiveStreamApp =
    html.includes('function submitGoLive(') &&
    html.includes('streams-grid') &&
    !html.includes('data-rambu-livefix="true"');

  if (isLiveStreamApp) {
    const stylePatch = buildLiveStreamStylePatch();
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${stylePatch}\n</head>`);
    } else {
      html = `${stylePatch}\n${html}`;
    }
    const patch = buildLiveStreamRuntimePatch();
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${patch}\n</body>`);
    } else {
      html = `${html}\n${patch}`;
    }
  }

  const slug = options?.slug ? String(options.slug).trim() : '';
  if (slug) {
    const appName = (options?.appName || '').trim() || readTitleFallback(html, slug);
    const origin = (options?.origin || '').replace(/\/+$/, '');
    const safeSlug = encodeURIComponent(slug);
    const canonicalUrl = origin ? `${origin}/p/${safeSlug}` : undefined;
    const imageUrl = origin ? `${origin}/p/${safeSlug}/feature-graphic.png` : undefined;
    html = injectPwaAndGpsRuntime(html, { slug, appName });

    // Strip any prior injected SEO block so output stays idempotent
    html = html
      .replace(/<meta\s+data-rambu-seo="true"[^>]*>\s*/gi, '')
      .replace(/<link\s+data-rambu-seo="true"[^>]*>\s*/gi, '')
      .replace(/<script\s+data-rambu-seo="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
    const seoBlock = buildSeoAndJsonLdTags({
      appName,
      description: options?.description,
      canonicalUrl,
      imageUrl,
    });
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `  ${seoBlock}\n</head>`);
    } else {
      html = `${seoBlock}\n${html}`;
    }
  }

  return html;
}

export function buildPublishedNotFoundHtml(message: string): string {
  const safeMsg = escapePublishedText(
    message || 'This link may have been unpublished or removed by its creator.'
  );
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>App not available</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #09090d;
      color: #f4f3f8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
      gap: 16px;
    }
    h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; }
    p { max-width: 420px; font-size: 14px; color: #a6a3b8; line-height: 1.5; }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 20px;
      border-radius: 12px;
      background: #facc15;
      color: #09090d;
      font-size: 14px;
      font-weight: 700;
      text-decoration: none;
    }
    a:hover { background: #fde047; }
  </style>
</head>
<body>
  <h1>App not available</h1>
  <p>${safeMsg}</p>
  <a href="/">Back to RAMBU PRO</a>
</body>
</html>`;
}
