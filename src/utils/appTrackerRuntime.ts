export interface InjectTrackerOptions {
  appName: string;
  slug?: string;
  accentColor: string;
  accentBtnText: string;
  showQuickButton: boolean;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function stripExistingTrackerBlock(html: string): string {
  return html
    .replace(/<style\s+data-rambu-tracker="true"[^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<script\s+data-rambu-tracker="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

/**
 * Injects an on-demand interactive satellite GPS tracker (Leaflet + Esri World Imagery /
 * OpenStreetMap), live phone GPS tracking, Device ID API connection, location history trails,
 * and circular geofence enter/exit alerts. Never asks for GPS permission on page load.
 */
export function injectSatelliteTrackerRuntime(
  rawHtml: string,
  options: InjectTrackerOptions
): string {
  const cleaned = stripExistingTrackerBlock(String(rawHtml ?? '').trim());
  if (!cleaned) return cleaned;

  const appKey = (options.slug || options.appName || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 48) || 'app';

  const styleBlock = `<style data-rambu-tracker="true">
  .rtrk-fab {
    position: fixed;
    left: 12px;
    bottom: calc(78px + env(safe-area-inset-bottom, 0px));
    z-index: 99979;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 13px;
    border-radius: 999px;
    background: rgba(17, 17, 24, 0.94);
    border: 1px solid ${options.accentColor};
    color: #F4F3F8;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 13px;
    font-weight: 700;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    cursor: pointer;
  }
  .rtrk-bg {
    position: fixed;
    inset: 0;
    z-index: 99992;
    background: rgba(4, 4, 9, 0.78);
    display: none;
    align-items: flex-end;
    justify-content: center;
    padding: 10px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .rtrk-bg.open { display: flex; }
  @media (min-width: 680px) { .rtrk-bg { align-items: center; padding: 20px; } }
  .rtrk-sheet {
    width: 100%;
    max-width: 680px;
    max-height: 92vh;
    background: #0F0F16;
    border: 1px solid #262634;
    border-radius: 20px;
    color: #F4F3F8;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.7);
  }
  .rtrk-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px;
    border-bottom: 1px solid #222230;
  }
  .rtrk-title { font-size: 16px; font-weight: 800; }
  .rtrk-sub { font-size: 12px; color: #A6A3B8; }
  .rtrk-close {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 1px solid #2E2E40;
    background: #1A1A26;
    color: #F4F3F8;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
  }
  .rtrk-tabs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    padding: 8px 12px;
    background: #12121B;
    border-bottom: 1px solid #222230;
  }
  .rtrk-tab {
    min-height: 34px;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
    color: #A6A3B8;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  .rtrk-tab.active {
    background: #1D1D2C;
    border-color: ${options.accentColor};
    color: #F4F3F8;
  }
  .rtrk-body {
    padding: 12px 14px 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .rtrk-map-wrap {
    position: relative;
    width: 100%;
    height: 260px;
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid #262634;
    background: #09090D;
  }
  .rtrk-map { width: 100%; height: 100%; }
  .rtrk-map-fallback {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 18px;
    font-size: 13px;
    color: #A6A3B8;
    background: #11111A;
  }
  .rtrk-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .rtrk-btn {
    min-height: 38px;
    padding: 0 13px;
    border-radius: 10px;
    border: 1px solid #2E2E40;
    background: #1A1A26;
    color: #F4F3F8;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
  }
  .rtrk-btn-pri {
    background: ${options.accentColor};
    border-color: ${options.accentColor};
    color: ${options.accentBtnText};
  }
  .rtrk-btn-danger {
    background: rgba(244, 63, 94, 0.16);
    border-color: rgba(244, 63, 94, 0.45);
    color: #FDA4AF;
  }
  .rtrk-bg, .rtrk-bg *, .rtrk-fab {
    box-sizing: border-box;
  }
  .rtrk-input {
    width: 100%;
    min-width: 0;
    min-height: 38px;
    padding: 0 11px;
    border-radius: 10px;
    border: 1px solid #2E2E40;
    background: #171722;
    color: #F4F3F8;
    font-size: 13px;
  }
  .rtrk-grid2 {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
  }
  .rtrk-card {
    background: #161621;
    border: 1px solid #262634;
    border-radius: 12px;
    padding: 10px 12px;
    font-size: 12.5px;
    line-height: 1.45;
  }
  .rtrk-warn {
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.42);
    color: #FCD34D;
    border-radius: 12px;
    padding: 9px 12px;
    font-size: 12.5px;
  }
  .rtrk-ok {
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(16, 185, 129, 0.42);
    color: #6EE7B7;
    border-radius: 12px;
    padding: 9px 12px;
    font-size: 12.5px;
  }
  .rtrk-toast {
    position: fixed;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 99999;
    max-width: 92vw;
    padding: 10px 14px;
    border-radius: 12px;
    background: #14141F;
    border: 1px solid ${options.accentColor};
    color: #F4F3F8;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 13px;
    font-weight: 700;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6);
  }
</style>`;

  const scriptBlock = `<script data-rambu-tracker="true">
(function () {
  var APP_KEY = ${safeJson(appKey)};
  var SHOW_QUICK = ${options.showQuickButton ? 'true' : 'false'};
  var HIST_KEY = 'rambu_trk_hist_' + APP_KEY;
  var DEV_KEY = 'rambu_trk_devs_' + APP_KEY;
  var GF_KEY = 'rambu_trk_gf_' + APP_KEY;
  var ALERT_KEY = 'rambu_trk_alerts_' + APP_KEY;
  var PHONE_ID_KEY = 'rambu_trk_phoneid_' + APP_KEY;

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_) {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function makePhoneId() {
    var existing = loadJson(PHONE_ID_KEY, '');
    if (existing && typeof existing === 'string') return existing;
    var gen = 'PHN-' + Math.random().toString(36).slice(2, 7).toUpperCase();
    saveJson(PHONE_ID_KEY, gen);
    return gen;
  }

  function haversineM(lat1, lng1, lat2, lng2) {
    var R = 6371000;
    var r = Math.PI / 180;
    var dLat = (lat2 - lat1) * r;
    var dLng = (lng2 - lng1) * r;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  }

  function emit(name, detail) {
    try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (_) {}
  }

  function showToast(msg) {
    if (!document.body) return;
    var el = document.createElement('div');
    el.className = 'rtrk-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () { try { el.remove(); } catch (_) {} }, 3800);
  }

  var state = {
    tab: 'map',
    layer: 'satellite',
    trackingPhone: false,
    sharePhone: false,
    phoneId: makePhoneId(),
    phoneWatchId: null,
    phoneLoc: null,
    statusMsg: '',
    statusKind: '',
    history: loadJson(HIST_KEY, []),
    devices: loadJson(DEV_KEY, []),
    devicePositions: {},
    geofences: loadJson(GF_KEY, []),
    alerts: loadJson(ALERT_KEY, []),
    pollTimer: null
  };

  var leafletReady = null;
  var mapInstance = null;
  var satLayer = null;
  var streetLayer = null;
  var markers = {};
  var trailLine = null;
  var fenceCircles = {};
  var modal = null;
  var bodyEl = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletReady) return leafletReady;
    leafletReady = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-rambu-leaflet]')) {
        var link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        link.setAttribute('data-rambu-leaflet', 'true');
        document.head.appendChild(link);
      }
      var s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.async = true;
      s.onload = function () { resolve(window.L); };
      s.onerror = function () { reject(new Error('Map library unavailable offline.')); };
      document.head.appendChild(s);
    });
    return leafletReady;
  }

  function recordPoint(pt) {
    state.history.unshift(pt);
    if (state.history.length > 250) state.history.length = 250;
    saveJson(HIST_KEY, state.history);
    checkGeofences(pt);
    emit('rambu:tracker:update', pt);
    syncMapObjects();
  }

  function checkGeofences(pt) {
    var changed = false;
    state.geofences.forEach(function (gf) {
      var dist = haversineM(gf.lat, gf.lng, pt.lat, pt.lng);
      var nextState = dist <= gf.radiusMeters ? 'inside' : 'outside';
      if (gf.lastState && gf.lastState !== nextState) {
        var ev = nextState === 'inside' ? 'ENTER' : 'EXIT';
        var alert = {
          id: 'al_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          geofence: gf.name,
          source: pt.label || pt.source,
          event: ev,
          distanceMeters: dist,
          timestamp: Date.now()
        };
        state.alerts.unshift(alert);
        if (state.alerts.length > 100) state.alerts.length = 100;
        saveJson(ALERT_KEY, state.alerts);
        showToast(alert.source + ' ' + (ev === 'ENTER' ? 'entered' : 'exited') + ' "' + gf.name + '"');
        emit('rambu:geofence', alert);
        try {
          if (window.Notification && Notification.permission === 'granted') {
            new Notification(gf.name, { body: alert.source + ' ' + ev.toLowerCase() + 'ed zone (' + dist + 'm)' });
          }
        } catch (_) {}
      }
      if (gf.lastState !== nextState) {
        gf.lastState = nextState;
        changed = true;
      }
    });
    if (changed) saveJson(GF_KEY, state.geofences);
  }

  function syncMapObjects() {
    if (!mapInstance || !window.L) return;
    var L = window.L;
    var activePoints = [];

    if (state.phoneLoc) {
      var pl = [state.phoneLoc.lat, state.phoneLoc.lng];
      activePoints.push(pl);
      if (!markers.phone) {
        markers.phone = L.circleMarker(pl, {
          radius: 8,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#10B981',
          fillOpacity: 1
        }).addTo(mapInstance);
      } else {
        markers.phone.setLatLng(pl);
      }
      markers.phone.bindPopup('My Phone (' + state.phoneId + ')');
    }

    Object.keys(state.devicePositions).forEach(function (id) {
      var dp = state.devicePositions[id];
      if (!dp) return;
      var ll = [dp.lat, dp.lng];
      activePoints.push(ll);
      if (!markers[id]) {
        markers[id] = L.circleMarker(ll, {
          radius: 8,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#F59E0B',
          fillOpacity: 1
        }).addTo(mapInstance);
      } else {
        markers[id].setLatLng(ll);
      }
      markers[id].bindPopup((dp.label || id) + (dp.battery != null ? ' · ' + dp.battery + '%' : ''));
    });

    var trailCoords = state.history.slice(0, 120).map(function (h) { return [h.lat, h.lng]; }).reverse();
    if (trailCoords.length >= 2) {
      if (!trailLine) {
        trailLine = L.polyline(trailCoords, { color: '#38BDF8', weight: 3, opacity: 0.85 }).addTo(mapInstance);
      } else {
        trailLine.setLatLngs(trailCoords);
      }
    } else if (trailLine) {
      trailLine.setLatLngs([]);
    }

    Object.keys(fenceCircles).forEach(function (fid) {
      if (!state.geofences.some(function (g) { return g.id === fid; })) {
        try { mapInstance.removeLayer(fenceCircles[fid]); } catch (_) {}
        delete fenceCircles[fid];
      }
    });
    state.geofences.forEach(function (gf) {
      var ll = [gf.lat, gf.lng];
      if (!fenceCircles[gf.id]) {
        fenceCircles[gf.id] = L.circle(ll, {
          radius: gf.radiusMeters,
          color: gf.lastState === 'inside' ? '#10B981' : '#F43F5E',
          fillOpacity: 0.14,
          dashArray: '6 4',
          weight: 2
        }).addTo(mapInstance).bindPopup(gf.name + ' (' + gf.radiusMeters + 'm)');
      } else {
        fenceCircles[gf.id].setLatLng(ll).setRadius(gf.radiusMeters).setStyle({
          color: gf.lastState === 'inside' ? '#10B981' : '#F43F5E'
        });
      }
    });

    if (activePoints.length > 0 && !mapInstance._rambuFocusedOnce) {
      mapInstance.setView(activePoints[0], 14);
      mapInstance._rambuFocusedOnce = true;
    }
  }

  function applyMapLayer() {
    if (!mapInstance || !satLayer || !streetLayer) return;
    if (state.layer === 'satellite') {
      if (mapInstance.hasLayer(streetLayer)) mapInstance.removeLayer(streetLayer);
      if (!mapInstance.hasLayer(satLayer)) satLayer.addTo(mapInstance);
    } else {
      if (mapInstance.hasLayer(satLayer)) mapInstance.removeLayer(satLayer);
      if (!mapInstance.hasLayer(streetLayer)) streetLayer.addTo(mapInstance);
    }
  }

  function pushPhonePosition(pt) {
    if (!state.sharePhone) return;
    fetch('/api/tracker/devices/' + encodeURIComponent(state.phoneId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lat: pt.lat,
        lng: pt.lng,
        accuracy: pt.accuracy,
        speed: pt.speed,
        heading: pt.heading,
        name: 'Phone ' + state.phoneId
      })
    }).catch(function () {});
  }

  function startPhoneTracking() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      state.statusKind = 'warn';
      state.statusMsg = 'GPS is not supported on this device. You can still track devices by Device ID.';
      render();
      return { ok: false, denied: false };
    }
    stopPhoneTracking(true);
    state.statusKind = 'ok';
    state.statusMsg = 'Requesting phone GPS permission...';
    render();
    state.phoneWatchId = navigator.geolocation.watchPosition(
      function (pos) {
        state.trackingPhone = true;
        var pt = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          speed: pos.coords.speed != null && pos.coords.speed >= 0 ? Math.round(pos.coords.speed * 36) / 10 : null,
          heading: pos.coords.heading != null && pos.coords.heading >= 0 ? Math.round(pos.coords.heading) : null,
          timestamp: pos.timestamp || Date.now(),
          source: state.phoneId,
          label: 'My Phone'
        };
        state.phoneLoc = pt;
        state.statusKind = 'ok';
        state.statusMsg = 'Live GPS active: ' + pt.lat.toFixed(5) + ', ' + pt.lng.toFixed(5) + (pt.accuracy ? ' (±' + pt.accuracy + 'm)' : '');
        recordPoint(pt);
        pushPhonePosition(pt);
        if (state.tab === 'map') updateStatusOnly();
      },
      function (err) {
        state.trackingPhone = false;
        state.statusKind = 'warn';
        state.statusMsg = (err && err.code === 1)
          ? 'Location permission denied. App keeps working — you can still track external Device IDs below.'
          : 'Could not read phone GPS right now. You can retry or track external Device IDs.';
        updateStatusOnly();
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
    return { ok: true };
  }

  function stopPhoneTracking(silent) {
    if (state.phoneWatchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(state.phoneWatchId); } catch (_) {}
      state.phoneWatchId = null;
    }
    state.trackingPhone = false;
    if (!silent) {
      state.statusKind = '';
      state.statusMsg = 'Phone GPS tracking stopped.';
      render();
    }
  }

  function normalizePoint(data, dev) {
    if (!data || typeof data !== 'object') return null;
    var src = data.location || data.latest || data.coords || data;
    var lat = Number(src.lat != null ? src.lat : src.latitude);
    var lng = Number(src.lng != null ? src.lng : (src.lon != null ? src.lon : src.longitude));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return null;
    }
    return {
      lat: lat,
      lng: lng,
      accuracy: Number.isFinite(Number(src.accuracy)) ? Math.round(Number(src.accuracy)) : undefined,
      speed: Number.isFinite(Number(src.speed)) ? Math.round(Number(src.speed) * 10) / 10 : null,
      battery: Number.isFinite(Number(src.battery)) ? Math.round(Number(src.battery)) : null,
      timestamp: Number(src.timestamp) > 1000000000000 ? Number(src.timestamp) : Date.now(),
      source: dev.id,
      label: dev.label || src.name || dev.id
    };
  }

  async function pollDevice(dev) {
    var baseUrl = dev.apiUrl
      ? dev.apiUrl.replace(/\\{id\\}/g, encodeURIComponent(dev.id))
      : '/api/tracker/devices/' + encodeURIComponent(dev.id);
    if (dev.apiUrl && !/^https:\\/\\//i.test(baseUrl) && baseUrl.indexOf('/api/') !== 0) {
      return { ok: false, error: 'Custom API URL must use HTTPS.' };
    }
    var headers = { Accept: 'application/json' };
    if (dev.apiKey) headers.Authorization = 'Bearer ' + dev.apiKey;
    try {
      var res = await fetch(baseUrl, { headers: headers });
      if (!res.ok) return { ok: false, error: 'HTTP ' + res.status };
      var json = await res.json();
      var pt = normalizePoint(json, dev);
      if (!pt) return { ok: false, error: 'No GPS coordinates yet for ' + dev.id };
      var prev = state.devicePositions[dev.id];
      state.devicePositions[dev.id] = pt;
      if (!prev || prev.lat !== pt.lat || prev.lng !== pt.lng || prev.timestamp !== pt.timestamp) {
        recordPoint(pt);
      } else {
        syncMapObjects();
      }
      return { ok: true, point: pt };
    } catch (_) {
      return { ok: false, error: 'Could not reach tracker API.' };
    }
  }

  async function pollAllDevices() {
    var results = await Promise.all(state.devices.map(pollDevice));
    if (modal && modal.classList.contains('open') && state.tab === 'devices') render();
    return results;
  }

  function ensurePollLoop() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.devices.length > 0) {
      state.pollTimer = setInterval(pollAllDevices, 10000);
    } else {
      state.pollTimer = null;
    }
  }

  function connectDevice(cfg) {
    var id = String((cfg && cfg.id) || '').trim();
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(id)) {
      return { ok: false, error: 'Device ID must be 2–64 letters, numbers, - or _.' };
    }
    var dev = {
      id: id,
      label: String((cfg && cfg.label) || id).trim().slice(0, 40),
      apiUrl: String((cfg && cfg.apiUrl) || '').trim(),
      apiKey: String((cfg && cfg.apiKey) || '').trim()
    };
    state.devices = state.devices.filter(function (d) { return d.id !== id; });
    state.devices.push(dev);
    saveJson(DEV_KEY, state.devices);
    ensurePollLoop();
    pollDevice(dev).then(function (r) {
      if (r.ok) showToast('Connected to ' + dev.label);
      if (modal && modal.classList.contains('open')) render();
    });
    return { ok: true, device: dev };
  }

  function removeDevice(id) {
    state.devices = state.devices.filter(function (d) { return d.id !== id; });
    delete state.devicePositions[id];
    if (markers[id] && mapInstance) {
      try { mapInstance.removeLayer(markers[id]); } catch (_) {}
      delete markers[id];
    }
    saveJson(DEV_KEY, state.devices);
    ensurePollLoop();
    render();
  }

  function addGeofence(gf) {
    var lat = Number(gf && gf.lat);
    var lng = Number(gf && gf.lng);
    var rad = Math.max(25, Math.min(50000, Number((gf && gf.radiusMeters) || 300)));
    var name = String((gf && gf.name) || 'Safe Zone').trim().slice(0, 40);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { ok: false, error: 'Enter valid latitude (-90..90) and longitude (-180..180).' };
    }
    var rec = { id: 'gf_' + Date.now(), name: name, lat: lat, lng: lng, radiusMeters: Math.round(rad), lastState: undefined };
    state.geofences.push(rec);
    saveJson(GF_KEY, state.geofences);
    if (state.phoneLoc) checkGeofences(state.phoneLoc);
    syncMapObjects();
    render();
    return { ok: true, geofence: rec };
  }

  function removeGeofence(id) {
    state.geofences = state.geofences.filter(function (g) { return g.id !== id; });
    saveJson(GF_KEY, state.geofences);
    syncMapObjects();
    render();
  }

  function clearHistory() {
    state.history = [];
    saveJson(HIST_KEY, state.history);
    syncMapObjects();
    render();
  }

  function updateStatusOnly() {
    if (!bodyEl) return;
    var box = bodyEl.querySelector('.rtrk-status-slot');
    if (!box) return;
    box.textContent = '';
    if (state.statusMsg) {
      var d = document.createElement('div');
      d.className = state.statusKind === 'warn' ? 'rtrk-warn' : (state.statusKind === 'ok' ? 'rtrk-ok' : 'rtrk-card');
      d.textContent = state.statusMsg;
      box.appendChild(d);
    }
  }

  function destroyMap() {
    if (mapInstance) {
      try { mapInstance.remove(); } catch (_) {}
      mapInstance = null;
      satLayer = null;
      streetLayer = null;
      markers = {};
      trailLine = null;
      fenceCircles = {};
    }
  }

  function mountMap(container, fallbackEl) {
    destroyMap();
    loadLeaflet().then(function (L) {
      if (!container.isConnected) return;
      if (fallbackEl) fallbackEl.style.display = 'none';
      var center = state.phoneLoc
        ? [state.phoneLoc.lat, state.phoneLoc.lng]
        : (state.history[0] ? [state.history[0].lat, state.history[0].lng] : [4.8594, 31.5713]);
      mapInstance = L.map(container, { zoomControl: true }).setView(center, state.phoneLoc || state.history[0] ? 14 : 6);
      satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Esri Satellite'
      });
      streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: 'OpenStreetMap'
      });
      applyMapLayer();
      syncMapObjects();
      setTimeout(function () { if (mapInstance) mapInstance.invalidateSize(); }, 180);
    }).catch(function () {
      if (fallbackEl) {
        fallbackEl.style.display = 'flex';
        fallbackEl.textContent = 'Satellite map tiles need internet access. GPS coordinates, history, and geofences still work offline.';
      }
    });
  }

  function makeBtn(text, cls, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'rtrk-btn' + (cls ? ' ' + cls : '');
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  }

  function render() {
    if (!modal || !bodyEl) return;
    var tabs = modal.querySelectorAll('.rtrk-tab');
    tabs.forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === state.tab);
    });
    if (state.tab !== 'map') destroyMap();
    bodyEl.textContent = '';

    if (state.tab === 'map') {
      var wrap = document.createElement('div');
      wrap.className = 'rtrk-map-wrap';
      var mapDiv = document.createElement('div');
      mapDiv.className = 'rtrk-map';
      var fb = document.createElement('div');
      fb.className = 'rtrk-map-fallback';
      fb.textContent = 'Loading satellite map...';
      wrap.appendChild(mapDiv);
      wrap.appendChild(fb);
      bodyEl.appendChild(wrap);

      var controls = document.createElement('div');
      controls.className = 'rtrk-row';
      controls.appendChild(makeBtn(
        state.trackingPhone ? 'Stop Live GPS' : 'Start Live GPS',
        state.trackingPhone ? 'rtrk-btn-danger' : 'rtrk-btn-pri',
        function () {
          if (state.trackingPhone) stopPhoneTracking(false);
          else startPhoneTracking();
        }
      ));
      controls.appendChild(makeBtn(
        state.layer === 'satellite' ? 'Street View' : 'Satellite View',
        '',
        function () {
          state.layer = state.layer === 'satellite' ? 'street' : 'satellite';
          applyMapLayer();
          render();
        }
      ));
      controls.appendChild(makeBtn(
        state.sharePhone ? 'Sharing ID: ON' : 'Share Phone ID',
        state.sharePhone ? 'rtrk-btn-pri' : '',
        function () {
          state.sharePhone = !state.sharePhone;
          if (state.sharePhone && state.phoneLoc) pushPhonePosition(state.phoneLoc);
          showToast(state.sharePhone ? 'Phone ID: ' + state.phoneId : 'Stopped sharing Phone ID');
          render();
        }
      ));
      bodyEl.appendChild(controls);

      var shareCard = document.createElement('div');
      shareCard.className = 'rtrk-card';
      shareCard.textContent = 'Your Phone Device ID: ' + state.phoneId + ' · Active devices: ' + state.devices.length + ' · Geofences: ' + state.geofences.length;
      bodyEl.appendChild(shareCard);

      var statusSlot = document.createElement('div');
      statusSlot.className = 'rtrk-status-slot';
      bodyEl.appendChild(statusSlot);
      updateStatusOnly();
      mountMap(mapDiv, fb);
      return;
    }

    if (state.tab === 'devices') {
      var form = document.createElement('div');
      form.className = 'rtrk-card';
      form.style.display = 'flex';
      form.style.flexDirection = 'column';
      form.style.gap = '8px';

      var fTitle = document.createElement('div');
      fTitle.style.fontWeight = '700';
      fTitle.textContent = 'Connect Tracking Device or Phone by ID';
      form.appendChild(fTitle);

      var g1 = document.createElement('div');
      g1.className = 'rtrk-grid2';
      var idIn = document.createElement('input');
      idIn.className = 'rtrk-input';
      idIn.placeholder = 'Device ID (e.g. TRK-001)';
      var lblIn = document.createElement('input');
      lblIn.className = 'rtrk-input';
      lblIn.placeholder = 'Label (optional)';
      g1.appendChild(idIn);
      g1.appendChild(lblIn);
      form.appendChild(g1);

      var urlIn = document.createElement('input');
      urlIn.className = 'rtrk-input';
      urlIn.placeholder = 'Custom HTTPS API URL (optional, supports {id})';
      form.appendChild(urlIn);

      var keyIn = document.createElement('input');
      keyIn.className = 'rtrk-input';
      keyIn.type = 'password';
      keyIn.placeholder = 'API Bearer Token (optional, kept on device)';
      form.appendChild(keyIn);

      var msgSlot = document.createElement('div');
      form.appendChild(msgSlot);

      var btnRow = document.createElement('div');
      btnRow.className = 'rtrk-row';
      btnRow.appendChild(makeBtn('Connect Device', 'rtrk-btn-pri', function () {
        var r = connectDevice({ id: idIn.value, label: lblIn.value, apiUrl: urlIn.value, apiKey: keyIn.value });
        if (!r.ok) {
          msgSlot.className = 'rtrk-warn';
          msgSlot.textContent = r.error;
        } else {
          idIn.value = '';
          lblIn.value = '';
          urlIn.value = '';
          keyIn.value = '';
          msgSlot.className = 'rtrk-ok';
          msgSlot.textContent = 'Device saved! Polling every 10s.';
          render();
        }
      }));
      btnRow.appendChild(makeBtn('Refresh All', '', pollAllDevices));
      form.appendChild(btnRow);
      bodyEl.appendChild(form);

      if (state.devices.length === 0) {
        var emptyDev = document.createElement('div');
        emptyDev.className = 'rtrk-card';
        emptyDev.textContent = 'No connected tracking devices yet. Enter a Device ID or Phone ID above (default endpoint: /api/tracker/devices/{id}).';
        bodyEl.appendChild(emptyDev);
      } else {
        state.devices.forEach(function (d) {
          var card = document.createElement('div');
          card.className = 'rtrk-card';
          var p = state.devicePositions[d.id];
          var txt = document.createElement('div');
          txt.style.marginBottom = '8px';
          txt.textContent = d.label + ' (' + d.id + ') — ' + (p
            ? p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) + (p.battery != null ? ' · Battery ' + p.battery + '%' : '')
            : 'Waiting for GPS signal...');
          card.appendChild(txt);
          card.appendChild(makeBtn('Disconnect', 'rtrk-btn-danger', function () { removeDevice(d.id); }));
          bodyEl.appendChild(card);
        });
      }
      return;
    }

    if (state.tab === 'geofence') {
      var gfCard = document.createElement('div');
      gfCard.className = 'rtrk-card';
      gfCard.style.display = 'flex';
      gfCard.style.flexDirection = 'column';
      gfCard.style.gap = '8px';

      var gfTitle = document.createElement('div');
      gfTitle.style.fontWeight = '700';
      gfTitle.textContent = 'Add Circular Geofence Alert';
      gfCard.appendChild(gfTitle);

      var nameIn = document.createElement('input');
      nameIn.className = 'rtrk-input';
      nameIn.placeholder = 'Zone name (e.g. Warehouse, Home)';
      gfCard.appendChild(nameIn);

      var llRow = document.createElement('div');
      llRow.className = 'rtrk-grid2';
      var latIn = document.createElement('input');
      latIn.className = 'rtrk-input';
      latIn.placeholder = 'Latitude';
      var lngIn = document.createElement('input');
      lngIn.className = 'rtrk-input';
      lngIn.placeholder = 'Longitude';
      var seed = state.phoneLoc || state.history[0];
      if (seed) {
        latIn.value = seed.lat.toFixed(5);
        lngIn.value = seed.lng.toFixed(5);
      }
      llRow.appendChild(latIn);
      llRow.appendChild(lngIn);
      gfCard.appendChild(llRow);

      var radIn = document.createElement('input');
      radIn.className = 'rtrk-input';
      radIn.type = 'number';
      radIn.value = '300';
      radIn.placeholder = 'Radius in meters (e.g. 300)';
      gfCard.appendChild(radIn);

      var gfErr = document.createElement('div');
      gfCard.appendChild(gfErr);

      gfCard.appendChild(makeBtn('Save Geofence', 'rtrk-btn-pri', function () {
        var r = addGeofence({ name: nameIn.value, lat: latIn.value, lng: lngIn.value, radiusMeters: radIn.value });
        if (!r.ok) {
          gfErr.className = 'rtrk-warn';
          gfErr.textContent = r.error;
        }
      }));
      bodyEl.appendChild(gfCard);

      state.geofences.forEach(function (g) {
        var c = document.createElement('div');
        c.className = 'rtrk-card';
        var t = document.createElement('div');
        t.style.marginBottom = '6px';
        t.textContent = g.name + ' · ' + g.radiusMeters + 'm · ' + g.lat.toFixed(4) + ', ' + g.lng.toFixed(4) + (g.lastState ? ' · ' + g.lastState.toUpperCase() : '');
        c.appendChild(t);
        c.appendChild(makeBtn('Delete', 'rtrk-btn-danger', function () { removeGeofence(g.id); }));
        bodyEl.appendChild(c);
      });

      if (state.alerts.length > 0) {
        var alHead = document.createElement('div');
        alHead.style.fontWeight = '700';
        alHead.textContent = 'Recent Geofence Alerts';
        bodyEl.appendChild(alHead);
        state.alerts.slice(0, 8).forEach(function (a) {
          var ac = document.createElement('div');
          ac.className = 'rtrk-card';
          ac.textContent = a.event + ' · ' + a.geofence + ' · ' + a.source + ' · ' + new Date(a.timestamp).toLocaleTimeString();
          bodyEl.appendChild(ac);
        });
      }
      return;
    }

    var hBar = document.createElement('div');
    hBar.className = 'rtrk-row';
    var hInfo = document.createElement('div');
    hInfo.style.fontSize = '13px';
    hInfo.style.color = '#A6A3B8';
    hInfo.textContent = state.history.length + ' saved location points';
    hBar.appendChild(hInfo);
    if (state.history.length > 0) {
      hBar.appendChild(makeBtn('Clear History', 'rtrk-btn-danger', clearHistory));
    }
    bodyEl.appendChild(hBar);

    if (state.history.length === 0) {
      var eh = document.createElement('div');
      eh.className = 'rtrk-card';
      eh.textContent = 'No location history yet. Start Live GPS or connect a Device ID to record trails.';
      bodyEl.appendChild(eh);
    } else {
      state.history.slice(0, 30).forEach(function (h) {
        var hc = document.createElement('div');
        hc.className = 'rtrk-card';
        hc.textContent = (h.label || h.source) + ' · ' + h.lat.toFixed(5) + ', ' + h.lng.toFixed(5) + ' · ' + new Date(h.timestamp).toLocaleString();
        bodyEl.appendChild(hc);
      });
    }
  }

  function ensureModal() {
    if (modal) return;
    modal = document.createElement('div');
    modal.className = 'rtrk-bg';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Live Satellite GPS Tracker');

    var sheet = document.createElement('div');
    sheet.className = 'rtrk-sheet';

    var head = document.createElement('div');
    head.className = 'rtrk-head';
    var left = document.createElement('div');
    var ttl = document.createElement('div');
    ttl.className = 'rtrk-title';
    ttl.textContent = 'Satellite GPS Tracker';
    var sub = document.createElement('div');
    sub.className = 'rtrk-sub';
    sub.textContent = 'Live map, phone/device ID tracking, history & geofences';
    left.appendChild(ttl);
    left.appendChild(sub);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rtrk-close';
    closeBtn.setAttribute('aria-label', 'Close tracker');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', close);
    head.appendChild(left);
    head.appendChild(closeBtn);

    var tabBar = document.createElement('div');
    tabBar.className = 'rtrk-tabs';
    [['map', 'Map'], ['devices', 'Devices'], ['geofence', 'Geofence'], ['history', 'History']].forEach(function (pair) {
      var tb = document.createElement('button');
      tb.type = 'button';
      tb.className = 'rtrk-tab';
      tb.setAttribute('data-tab', pair[0]);
      tb.textContent = pair[1];
      tb.addEventListener('click', function () {
        state.tab = pair[0];
        render();
      });
      tabBar.appendChild(tb);
    });

    bodyEl = document.createElement('div');
    bodyEl.className = 'rtrk-body';

    sheet.appendChild(head);
    sheet.appendChild(tabBar);
    sheet.appendChild(bodyEl);
    modal.appendChild(sheet);
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    document.body.appendChild(modal);
  }

  function open(tab) {
    ensureModal();
    if (tab && ['map', 'devices', 'geofence', 'history'].indexOf(tab) !== -1) {
      state.tab = tab;
    }
    modal.classList.add('open');
    render();
    ensurePollLoop();
  }

  function close() {
    if (modal) modal.classList.remove('open');
    destroyMap();
  }

  function mountQuickButton() {
    if (!SHOW_QUICK || !document.body || document.querySelector('.rtrk-fab')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rtrk-fab';
    btn.setAttribute('aria-label', 'Open live satellite GPS map');
    btn.textContent = 'Live Map';
    btn.addEventListener('click', function () { open('map'); });
    document.body.appendChild(btn);
    setInterval(function(){
      try {
        var modalsOpen = document.querySelector('.rpwa-modal-bg.open, .rtrk-bg.open, .rfb-backdrop.open, #social-profile-modal[style*="display: flex"], #social-profile-modal[style*="display:flex"], [role="dialog"][style*="display: flex"], [role="dialog"][style*="display:flex"]');
        if (btn) {
          btn.style.display = modalsOpen ? 'none' : 'flex';
        }
      } catch(_){}
    }, 200);
  }

  window.RAMBU_TRACKER = {
    ready: true,
    open: open,
    close: close,
    startPhoneTracking: startPhoneTracking,
    stopPhoneTracking: function () { stopPhoneTracking(false); },
    connectDevice: connectDevice,
    removeDevice: removeDevice,
    pollDevices: pollAllDevices,
    addGeofence: addGeofence,
    removeGeofence: removeGeofence,
    clearHistory: clearHistory,
    getPhoneId: function () { return state.phoneId; },
    getDevices: function () { return state.devices.slice(); },
    getGeofences: function () { return state.geofences.slice(); },
    getAlerts: function () { return state.alerts.slice(); },
    getHistory: function () { return state.history.slice(); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountQuickButton, { once: true });
  } else {
    mountQuickButton();
  }
  if (state.devices.length > 0) ensurePollLoop();
})();
</script>`;

  let html = cleaned;
  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${styleBlock}\n</head>`);
  } else {
    html = `${styleBlock}\n${html}`;
  }
  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scriptBlock}\n</body>`);
  } else {
    html = `${html}\n${scriptBlock}`;
  }
  return html;
}
