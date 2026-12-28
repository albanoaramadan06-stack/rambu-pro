import { injectSatelliteTrackerRuntime } from './appTrackerRuntime.ts';
import { injectIntlSecurityRuntime } from './appIntlRuntime.ts';

export interface AppAccentPalette {
  bg: string;
  surface: string;
  accent: string;
  accentSoft: string;
  text: string;
  btnText: string;
  rgb: [number, number, number];
}

const ACCENT_PALETTES: AppAccentPalette[] = [
  { bg: '#09090D', surface: '#171226', accent: '#7C3AED', accentSoft: '#A78BFA', text: '#FACC15', btnText: '#FFFFFF', rgb: [124, 58, 237] },
  { bg: '#09090D', surface: '#101B29', accent: '#0EA5E9', accentSoft: '#7DD3FC', text: '#F8FAFC', btnText: '#061520', rgb: [14, 165, 233] },
  { bg: '#09090D', surface: '#0E201B', accent: '#10B981', accentSoft: '#6EE7B7', text: '#ECFDF5', btnText: '#051A13', rgb: [16, 185, 129] },
  { bg: '#09090D', surface: '#26141B', accent: '#F43F5E', accentSoft: '#FDA4AF', text: '#FFF1F2', btnText: '#FFFFFF', rgb: [244, 63, 94] },
  { bg: '#09090D', surface: '#241B0E', accent: '#F59E0B', accentSoft: '#FCD34D', text: '#FFFBEB', btnText: '#1A1104', rgb: [245, 158, 11] },
  { bg: '#09090D', surface: '#14152B', accent: '#6366F1', accentSoft: '#A5B4FC', text: '#FACC15', btnText: '#FFFFFF', rgb: [99, 102, 241] },
  { bg: '#09090D', surface: '#1F1229', accent: '#C026D3', accentSoft: '#F0ABFC', text: '#FDF4FF', btnText: '#FFFFFF', rgb: [192, 38, 211] },
  { bg: '#09090D', surface: '#0D2024', accent: '#14B8A6', accentSoft: '#5EEAD4', text: '#F0FDFA', btnText: '#051B18', rgb: [20, 184, 166] },
];

export function hashAppName(name: string): number {
  const s = (name || 'RAMBU App').trim().toLowerCase();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickAppAccentColor(appName: string): AppAccentPalette {
  const idx = hashAppName(appName) % ACCENT_PALETTES.length;
  return ACCENT_PALETTES[idx];
}

export function buildAppShortName(name: string): string {
  const clean = (name || 'RambuApp').replace(/\s+/g, ' ').trim();
  if (clean.length <= 12) return clean || 'RambuApp';
  const words = clean.split(' ');
  if (words[0] && words[0].length <= 12 && words[0].length >= 3) {
    return words[0];
  }
  return clean.slice(0, 12).trim();
}

export function extractAppInitials(appName: string): string {
  const words = (appName || 'RA')
    .replace(/[^A-Za-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'RA';
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return ((words[0][0] || '') + (words[1][0] || '')).toUpperCase() || 'RA';
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function generateAppIconSvg(
  appName: string,
  options?: { size?: number; maskable?: boolean }
): string {
  const size = options?.size ?? 512;
  const maskable = Boolean(options?.maskable);
  const palette = pickAppAccentColor(appName);
  const initials = escapeXml(extractAppInitials(appName));
  const title = escapeXml((appName || 'App').trim());

  const badgeRatio = maskable ? 0.58 : 0.74;
  const badgeSize = Math.round(size * badgeRatio);
  const offset = Math.round((size - badgeSize) / 2);
  const radius = Math.round(badgeSize * 0.24);
  const strokeWidth = Math.max(2, Math.round(size * 0.018));
  const fontSize = Math.round(badgeSize * (initials.length > 1 ? 0.44 : 0.5));
  const textY = Math.round(size / 2 + fontSize * 0.35);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${title}">
  <defs>
    <radialGradient id="g" cx="50%" cy="38%" r="60%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="${palette.bg}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="b" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.surface}"/>
      <stop offset="100%" stop-color="#0E0E15"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" fill="${palette.bg}"/>
  <rect width="${size}" height="${size}" fill="url(#g)"/>
  <rect x="${offset}" y="${offset}" width="${badgeSize}" height="${badgeSize}" rx="${radius}" fill="url(#b)" stroke="${palette.accent}" stroke-width="${strokeWidth}"/>
  <text x="${Math.round(size / 2)}" y="${textY}" fill="${palette.text}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif" font-size="${fontSize}" font-weight="800" text-anchor="middle">${initials}</text>
</svg>`;
}

export function generateAppIconDataUrl(appName: string): string {
  const svg = generateAppIconSvg(appName, { size: 96, maskable: false });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildPublishedAppManifest(
  appName: string,
  slug: string
): Record<string, unknown> {
  const cleanName = (appName || 'RAMBU App').replace(/\s+/g, ' ').trim().slice(0, 60) || 'RAMBU App';
  const shortName = buildAppShortName(cleanName);
  const safeSlug = encodeURIComponent(slug);
  const basePath = `/p/${safeSlug}`;

  return {
    id: basePath,
    name: cleanName,
    short_name: shortName,
    description: `${cleanName} — installable mobile web app.`,
    start_url: basePath,
    scope: basePath,
    display: 'standalone',
    orientation: 'portrait',
    prefer_related_applications: false,
    theme_color: '#09090D',
    background_color: '#09090D',
    icons: [
      {
        src: `${basePath}/icon-192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${basePath}/icon-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${basePath}/icon-maskable-192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: `${basePath}/icon-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function buildPublishedAppServiceWorker(slug: string, appName: string): string {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'app';
  const basePath = `/p/${safeSlug}`;
  const cacheName = `rambu-app-${safeSlug}-v1`;
  const safeTitle = escapeXml((appName || 'App').trim().slice(0, 60));

  return `const CACHE_NAME = '${cacheName}';
const APP_START = '${basePath}';
const APP_SHELL = [
  '${basePath}/manifest.json',
  '${basePath}/icon-192.png',
  '${basePath}/icon-512.png',
  '${basePath}/icon-maskable-192.png',
  '${basePath}/icon-maskable-512.png'
];

const OFFLINE_HTML = ${JSON.stringify(
    `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="theme-color" content="#09090D"><title>${safeTitle} — Offline</title><style>*{box-sizing:border-box;margin:0;padding:0}body{min-height:100vh;background:#09090D;color:#F4F3F8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center}.card{max-width:360px;width:100%;background:#111118;border:1px solid #262634;border-radius:18px;padding:26px 22px}h1{font-size:20px;margin-bottom:8px}p{font-size:14px;color:#A6A3B8;line-height:1.5;margin-bottom:18px}button{min-height:44px;padding:0 22px;border-radius:12px;border:none;background:#7C3AED;color:#fff;font-size:14px;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h1>You are offline</h1><p>${safeTitle} will reconnect automatically once your internet is back.</p><button type="button" onclick="location.reload()">Try Again</button></div></body></html>`
  )};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rambu-app-${safeSlug}-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(APP_START, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(APP_START).then((hit) =>
            hit || new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } })
          )
        )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached || Response.error());
    })
  );
});
`;
}

export function isLocationRelevantApp(appName: string, promptOrHtml?: string): boolean {
  const text = `${appName || ''} ${(promptOrHtml || '').slice(0, 6000)}`.toLowerCase();
  return /\b(gps|location|geolocation|satellite|tracker|tracking|track|geofence|fleet|nearby|near me|delivery|driver|rider|taxi|cab|ride|map|maps|weather|forecast|clinic|hospital|pharmacy|restaurant|store locator|local|travel|tour|distance|directions|route|address|find me|where am i)\b/.test(
    text
  );
}

export interface InjectPwaAndGpsOptions {
  appName: string;
  slug?: string;
  prompt?: string;
}

function stripExistingPwaGpsBlock(html: string): string {
  return html
    .replace(/<style\s+data-rambu-pwa-gps="true"[^>]*>[\s\S]*?<\/style>\s*/gi, '')
    .replace(/<script\s+data-rambu-pwa-gps="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

function upsertHeadTag(
  html: string,
  pattern: RegExp,
  replacement: string
): string {
  if (pattern.test(html)) {
    return html.replace(pattern, replacement);
  }
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `  ${replacement}\n</head>`);
  }
  return html;
}

function ensureHeadPwaTags(
  rawHtml: string,
  appName: string,
  opts: {
    manifestHref: string;
    iconHref: string;
    appleIconHref: string;
    forceOverwrite: boolean;
  }
): string {
  let html = rawHtml;
  const safeName = escapeXml((appName || 'App').trim().slice(0, 60));

  const tags: Array<{ match: RegExp; tag: string; alwaysReplace?: boolean }> = [
    {
      match: /<meta[^>]*name=["']viewport["'][^>]*>/i,
      tag: '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    },
    {
      match: /<meta[^>]*name=["']theme-color["'][^>]*>/i,
      tag: '<meta name="theme-color" content="#09090D" />',
    },
    {
      match: /<link[^>]*rel=["']manifest["'][^>]*>/i,
      tag: `<link rel="manifest" href="${opts.manifestHref}" />`,
      alwaysReplace: opts.forceOverwrite,
    },
    {
      match: /<meta[^>]*name=["']mobile-web-app-capable["'][^>]*>/i,
      tag: '<meta name="mobile-web-app-capable" content="yes" />',
    },
    {
      match: /<meta[^>]*name=["']apple-mobile-web-app-capable["'][^>]*>/i,
      tag: '<meta name="apple-mobile-web-app-capable" content="yes" />',
    },
    {
      match: /<meta[^>]*name=["']apple-mobile-web-app-status-bar-style["'][^>]*>/i,
      tag: '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
    },
    {
      match: /<meta[^>]*name=["']apple-mobile-web-app-title["'][^>]*>/i,
      tag: `<meta name="apple-mobile-web-app-title" content="${safeName}" />`,
      alwaysReplace: opts.forceOverwrite,
    },
    {
      match: /<link[^>]*rel=["']icon["'][^>]*>/i,
      tag: `<link rel="icon" type="image/png" sizes="192x192" href="${opts.iconHref}" />`,
      alwaysReplace: opts.forceOverwrite,
    },
    {
      match: /<link[^>]*rel=["']apple-touch-icon["'][^>]*>/i,
      tag: `<link rel="apple-touch-icon" sizes="180x180" href="${opts.appleIconHref}" />`,
      alwaysReplace: opts.forceOverwrite,
    },
  ];

  for (const item of tags) {
    if (item.alwaysReplace || !item.match.test(html)) {
      html = upsertHeadTag(html, item.match, item.tag);
    }
  }
  return html;
}

/**
 * Injects consumer-safe PWA installability (Install App button + iOS/browser guide +
 * service worker registration) and on-demand GPS location support (window.RAMBU_GPS)
 * into every generated and published HTML app. Strictly idempotent and zero dev panels.
 */
export function injectPwaAndGpsRuntime(
  rawHtml: string,
  options: InjectPwaAndGpsOptions
): string {
  const cleaned = stripExistingPwaGpsBlock(String(rawHtml ?? '').trim());
  if (!cleaned) return cleaned;

  const appName = (options.appName || 'App').trim().slice(0, 60) || 'App';
  const slug = (options.slug || '').trim();
  const basePath = slug ? `/p/${encodeURIComponent(slug)}` : '';
  const manifestHref = slug ? `${basePath}/manifest.json` : './manifest.json';
  const swHref = slug ? `${basePath}/sw.js` : './sw.js';
  const swScope = slug ? basePath : './';
  const iconHref = slug ? `${basePath}/icon-192.png` : './icon-192.png';
  const appleIconHref = slug ? `${basePath}/icon-180.png` : './icon-180.png';
  const iconPreviewUrl = slug ? `${basePath}/icon-192.png` : generateAppIconDataUrl(appName);
  const palette = pickAppAccentColor(appName);
  const showQuickGps = isLocationRelevantApp(appName, options.prompt || cleaned);

  let html = ensureHeadPwaTags(cleaned, appName, {
    manifestHref,
    iconHref,
    appleIconHref,
    forceOverwrite: Boolean(slug),
  });

  const styleBlock = `<style data-rambu-pwa-gps="true">
  .rpwa-bar {
    position: fixed;
    right: 12px;
    bottom: calc(78px + env(safe-area-inset-bottom, 0px));
    z-index: 99980;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    pointer-events: none;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .rpwa-chip {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 40px;
    padding: 5px 10px 5px 6px;
    border-radius: 999px;
    background: rgba(17, 17, 24, 0.94);
    border: 1px solid ${palette.accent};
    color: #F4F3F8;
    font-size: 13px;
    font-weight: 700;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    cursor: pointer;
  }
  .rpwa-chip-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    padding: 0;
  }
  .rpwa-chip-icon {
    width: 26px;
    height: 26px;
    border-radius: 8px;
    object-fit: cover;
    display: block;
    flex-shrink: 0;
  }
  .rpwa-chip-close {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    border: none;
    background: rgba(255, 255, 255, 0.08);
    color: #A6A3B8;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .rpwa-gps-btn {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 12px;
    border-radius: 999px;
    background: rgba(17, 17, 24, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #F4F3F8;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
    backdrop-filter: blur(10px);
    cursor: pointer;
  }
  .rpwa-modal-bg {
    position: fixed;
    inset: 0;
    z-index: 99990;
    background: rgba(5, 5, 10, 0.72);
    display: none;
    align-items: flex-end;
    justify-content: center;
    padding: 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .rpwa-modal-bg.open { display: flex; }
  @media (min-width: 640px) {
    .rpwa-modal-bg { align-items: center; }
  }
  .rpwa-modal {
    width: 100%;
    max-width: 390px;
    background: #111118;
    border: 1px solid #262634;
    border-radius: 20px;
    padding: 20px;
    color: #F4F3F8;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
  }
  .rpwa-modal-head {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }
  .rpwa-modal-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    flex-shrink: 0;
  }
  .rpwa-modal-title {
    font-size: 17px;
    font-weight: 800;
    line-height: 1.25;
  }
  .rpwa-modal-sub {
    font-size: 13px;
    color: #A6A3B8;
    line-height: 1.45;
  }
  .rpwa-steps {
    background: #181822;
    border: 1px solid #262634;
    border-radius: 14px;
    padding: 12px 14px;
    font-size: 13px;
    color: #E4E4EE;
    line-height: 1.6;
    margin: 12px 0 16px;
  }
  .rpwa-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .rpwa-btn {
    flex: 1;
    min-height: 42px;
    padding: 0 14px;
    border-radius: 12px;
    border: 1px solid #2E2E40;
    background: #1A1A26;
    color: #F4F3F8;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }
  .rpwa-btn-primary {
    border-color: ${palette.accent};
    background: ${palette.accent};
    color: ${palette.btnText};
  }
  .rpwa-gps-coords {
    margin: 12px 0 14px;
    padding: 12px 14px;
    border-radius: 14px;
    background: #181822;
    border: 1px solid #262634;
    font-size: 13px;
    color: #E4E4EE;
    line-height: 1.5;
  }
  .rpwa-gps-err {
    margin: 12px 0 14px;
    padding: 10px 12px;
    border-radius: 12px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.4);
    color: #FCD34D;
    font-size: 13px;
    line-height: 1.45;
  }
</style>`;

  const scriptBlock = `<script data-rambu-pwa-gps="true">
(function () {
  var APP_NAME = ${safeJsonForInlineScript(appName)};
  var APP_ICON = ${safeJsonForInlineScript(iconPreviewUrl)};
  var SW_URL = ${safeJsonForInlineScript(swHref)};
  var SW_SCOPE = ${safeJsonForInlineScript(swScope)};
  var SHOW_QUICK_GPS = ${showQuickGps ? 'true' : 'false'};
  var DISMISS_KEY = 'rambu_pwa_hide_' + ${safeJsonForInlineScript(slug || appName)};

  var deferredPrompt = null;
  var isInstalled = false;
  var isIOS = false;
  var dismissed = false;
  var lastLocation = null;
  var watchId = null;

  try {
    isInstalled = Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  } catch (_) {}

  try {
    var ua = (navigator.userAgent || '').toLowerCase();
    isIOS = /iphone|ipad|ipod/.test(ua);
  } catch (_) {}

  try {
    dismissed = sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch (_) {}

  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1')
  ) {
    var registerSw = function () {
      try {
        navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }).catch(function () {});
      } catch (_) {}
    };
    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }

  function dispatch(name, detail) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (_) {}
  }

  function emitPwaState() {
    dispatch('rambu:pwa', {
      canInstall: Boolean(deferredPrompt),
      isInstalled: isInstalled,
      isIOS: isIOS
    });
  }

  var bar = null;
  var installChip = null;
  var installModal = null;
  var gpsModal = null;
  var gpsBtnLabel = null;

  function ensureUI() {
    if (bar || !document.body) return;
    bar = document.createElement('div');
    bar.className = 'rpwa-bar';
    bar.setAttribute('data-rambu-ui', 'pwa-gps');

    setInterval(function(){
      try {
        var modalsOpen = document.querySelector('.rpwa-modal-bg.open, .rtrk-bg.open, .rfb-backdrop.open, #social-profile-modal[style*="display: flex"], #social-profile-modal[style*="display:flex"], [role="dialog"][style*="display: flex"], [role="dialog"][style*="display:flex"]');
        if (bar) {
          bar.style.display = modalsOpen ? 'none' : 'flex';
        }
      } catch(_){}
    }, 200);

    if (SHOW_QUICK_GPS) {
      var gpsBtn = document.createElement('button');
      gpsBtn.type = 'button';
      gpsBtn.className = 'rpwa-gps-btn';
      gpsBtn.setAttribute('aria-label', 'Show current GPS location');
      gpsBtn.textContent = 'My Location';
      gpsBtnLabel = gpsBtn;
      gpsBtn.addEventListener('click', function () {
        openLocationModal(true);
      });
      bar.appendChild(gpsBtn);
    }

    if (!isInstalled && !dismissed) {
      installChip = document.createElement('div');
      installChip.className = 'rpwa-chip';

      var mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'rpwa-chip-btn';
      mainBtn.setAttribute('aria-label', 'Install ' + APP_NAME);

      var iconImg = document.createElement('img');
      iconImg.className = 'rpwa-chip-icon';
      iconImg.src = APP_ICON;
      iconImg.alt = APP_NAME;
      mainBtn.appendChild(iconImg);

      var label = document.createElement('span');
      label.textContent = 'Install App';
      mainBtn.appendChild(label);

      mainBtn.addEventListener('click', function () {
        promptInstall();
      });

      var closeX = document.createElement('button');
      closeX.type = 'button';
      closeX.className = 'rpwa-chip-close';
      closeX.setAttribute('aria-label', 'Dismiss install button');
      closeX.textContent = '×';
      closeX.addEventListener('click', function () {
        dismissed = true;
        try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (_) {}
        if (installChip) installChip.remove();
      });

      installChip.appendChild(mainBtn);
      installChip.appendChild(closeX);
      bar.appendChild(installChip);
    }

    document.body.appendChild(bar);
  }

  function showInstallGuide() {
    if (!document.body) return;
    if (!installModal) {
      installModal = document.createElement('div');
      installModal.className = 'rpwa-modal-bg';
      installModal.setAttribute('role', 'dialog');
      installModal.setAttribute('aria-modal', 'true');
      installModal.setAttribute('aria-label', 'Install ' + APP_NAME);

      var card = document.createElement('div');
      card.className = 'rpwa-modal';

      var head = document.createElement('div');
      head.className = 'rpwa-modal-head';

      var img = document.createElement('img');
      img.className = 'rpwa-modal-icon';
      img.src = APP_ICON;
      img.alt = APP_NAME;

      var info = document.createElement('div');
      var title = document.createElement('div');
      title.className = 'rpwa-modal-title';
      title.textContent = 'Install ' + APP_NAME;
      var sub = document.createElement('div');
      sub.className = 'rpwa-modal-sub';
      sub.textContent = 'Add the app icon to your home screen for quick full-screen access.';
      info.appendChild(title);
      info.appendChild(sub);

      head.appendChild(img);
      head.appendChild(info);

      var steps = document.createElement('div');
      steps.className = 'rpwa-steps';
      steps.textContent = '';

      var p1 = document.createElement('div');
      var p2 = document.createElement('div');
      if (isIOS) {
        p1.textContent = '1. Tap the Share button in Safari.';
        p2.textContent = '2. Scroll down and tap "Add to Home Screen".';
      } else {
        p1.textContent = '1. Open your browser menu (⋮ or Share).';
        p2.textContent = '2. Tap "Install app" or "Add to Home screen".';
      }
      steps.appendChild(p1);
      steps.appendChild(p2);

      var actions = document.createElement('div');
      actions.className = 'rpwa-actions';
      var doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'rpwa-btn rpwa-btn-primary';
      doneBtn.textContent = 'Got it';
      doneBtn.addEventListener('click', function () {
        installModal.classList.remove('open');
      });
      actions.appendChild(doneBtn);

      card.appendChild(head);
      card.appendChild(steps);
      card.appendChild(actions);
      installModal.appendChild(card);
      installModal.addEventListener('click', function (e) {
        if (e.target === installModal) installModal.classList.remove('open');
      });
      document.body.appendChild(installModal);
    }
    installModal.classList.add('open');
  }

  async function promptInstall() {
    if (isInstalled) return { ok: true, outcome: 'already_installed' };
    if (deferredPrompt && typeof deferredPrompt.prompt === 'function') {
      try {
        await deferredPrompt.prompt();
        var choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          isInstalled = true;
          deferredPrompt = null;
          if (installChip) installChip.remove();
          emitPwaState();
          return { ok: true, outcome: 'accepted' };
        }
        return { ok: false, outcome: (choice && choice.outcome) || 'dismissed' };
      } catch (_) {
        showInstallGuide();
        return { ok: false, outcome: 'guide_shown' };
      }
    }
    showInstallGuide();
    return { ok: false, outcome: 'guide_shown' };
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    emitPwaState();
    ensureUI();
  });

  window.addEventListener('appinstalled', function () {
    isInstalled = true;
    deferredPrompt = null;
    if (installChip) installChip.remove();
    emitPwaState();
  });

  function formatCoords(loc) {
    if (!loc || typeof loc.latitude !== 'number' || typeof loc.longitude !== 'number') return '';
    return loc.latitude.toFixed(5) + ', ' + loc.longitude.toFixed(5);
  }

  async function reverseGeocode(lat, lng) {
    try {
      var res = await fetch(
        'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' +
          encodeURIComponent(lat) +
          '&longitude=' +
          encodeURIComponent(lng) +
          '&localityLanguage=en'
      );
      if (!res.ok) return '';
      var data = await res.json();
      var parts = [data.locality || data.city || '', data.principalSubdivision || '', data.countryName || ''].filter(Boolean);
      return parts.join(', ');
    } catch (_) {
      return '';
    }
  }

  function requestLocation(options) {
    return new Promise(function (resolve) {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        var unsupported = {
          ok: false,
          denied: false,
          error: 'Location is not supported on this device. You can keep using the app.',
          location: null
        };
        dispatch('rambu:location', unsupported);
        resolve(unsupported);
        return;
      }

      var geoOpts = {
        enableHighAccuracy: Boolean(!options || options.enableHighAccuracy !== false),
        timeout: (options && options.timeout) || 12000,
        maximumAge: (options && options.maximumAge) || 30000
      };

      navigator.geolocation.getCurrentPosition(
        async function (pos) {
          var loc = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 0),
            timestamp: pos.timestamp || Date.now(),
            place: ''
          };
          lastLocation = loc;
          if (!options || options.reverseGeocode !== false) {
            loc.place = await reverseGeocode(loc.latitude, loc.longitude);
          }
          if (gpsBtnLabel) {
            gpsBtnLabel.textContent = loc.place ? loc.place.split(',')[0] : formatCoords(loc);
          }
          var result = { ok: true, denied: false, error: '', location: loc };
          dispatch('rambu:location', result);
          resolve(result);
        },
        function (err) {
          var denied = Boolean(err && err.code === 1);
          var msg = denied
            ? 'Location permission was denied. You can continue using the app without location.'
            : (err && err.code === 3)
              ? 'Location request timed out. You can continue using the app or try again.'
              : 'Could not read your current location right now. You can continue using the app.';
          var result = { ok: false, denied: denied, error: msg, location: null };
          dispatch('rambu:location', result);
          resolve(result);
        },
        geoOpts
      );
    });
  }

  function watchLocation(callback, options) {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (typeof callback === 'function') {
        callback({ ok: false, denied: false, error: 'Location is not supported.', location: null });
      }
      return null;
    }
    stopWatch();
    watchId = navigator.geolocation.watchPosition(
      function (pos) {
        var loc = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          timestamp: pos.timestamp || Date.now(),
          place: ''
        };
        lastLocation = loc;
        var res = { ok: true, denied: false, error: '', location: loc };
        dispatch('rambu:location', res);
        if (typeof callback === 'function') callback(res);
      },
      function (err) {
        var denied = Boolean(err && err.code === 1);
        var res = {
          ok: false,
          denied: denied,
          error: denied
            ? 'Location permission was denied. The app continues working without location.'
            : 'Location update unavailable right now.',
          location: null
        };
        dispatch('rambu:location', res);
        if (typeof callback === 'function') callback(res);
      },
      {
        enableHighAccuracy: Boolean(!options || options.enableHighAccuracy !== false),
        timeout: (options && options.timeout) || 15000,
        maximumAge: (options && options.maximumAge) || 10000
      }
    );
    return watchId;
  }

  function stopWatch() {
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(watchId); } catch (_) {}
      watchId = null;
    }
  }

  function renderGpsModalBody(bodyEl, status) {
    bodyEl.textContent = '';
    if (status === 'loading') {
      var loadDiv = document.createElement('div');
      loadDiv.className = 'rpwa-gps-coords';
      loadDiv.textContent = 'Finding your current location...';
      bodyEl.appendChild(loadDiv);
      return;
    }
    if (status && status.ok && status.location) {
      var box = document.createElement('div');
      box.className = 'rpwa-gps-coords';
      if (status.location.place) {
        var placeLine = document.createElement('div');
        placeLine.style.fontWeight = '700';
        placeLine.style.marginBottom = '4px';
        placeLine.textContent = status.location.place;
        box.appendChild(placeLine);
      }
      var coordLine = document.createElement('div');
      coordLine.textContent = 'Coordinates: ' + formatCoords(status.location);
      box.appendChild(coordLine);
      if (status.location.accuracy) {
        var accLine = document.createElement('div');
        accLine.style.color = '#A6A3B8';
        accLine.style.fontSize = '12px';
        accLine.style.marginTop = '4px';
        accLine.textContent = 'Accuracy: ~' + status.location.accuracy + ' m';
        box.appendChild(accLine);
      }
      bodyEl.appendChild(box);
      return;
    }
    if (status && !status.ok) {
      var errDiv = document.createElement('div');
      errDiv.className = 'rpwa-gps-err';
      errDiv.textContent = status.error || 'Location unavailable. You can continue using the app.';
      bodyEl.appendChild(errDiv);
      return;
    }
    var idleDiv = document.createElement('div');
    idleDiv.className = 'rpwa-gps-coords';
    idleDiv.textContent = 'Tap "Allow Location" to view your current GPS location. If you decline, this app still works normally.';
    bodyEl.appendChild(idleDiv);
  }

  async function openLocationModal(autoRequest) {
    if (!document.body) return;
    if (!gpsModal) {
      gpsModal = document.createElement('div');
      gpsModal.className = 'rpwa-modal-bg';
      gpsModal.setAttribute('role', 'dialog');
      gpsModal.setAttribute('aria-modal', 'true');
      gpsModal.setAttribute('aria-label', 'Current location');

      var card = document.createElement('div');
      card.className = 'rpwa-modal';

      var title = document.createElement('div');
      title.className = 'rpwa-modal-title';
      title.textContent = 'Your Location';
      title.style.marginBottom = '4px';

      var sub = document.createElement('div');
      sub.className = 'rpwa-modal-sub';
      sub.textContent = 'Used only when you ask. Optional — the app keeps working if denied.';

      var content = document.createElement('div');
      content.className = 'rpwa-gps-content';

      var actions = document.createElement('div');
      actions.className = 'rpwa-actions';

      var reqBtn = document.createElement('button');
      reqBtn.type = 'button';
      reqBtn.className = 'rpwa-btn rpwa-btn-primary';
      reqBtn.textContent = 'Refresh Location';
      reqBtn.addEventListener('click', async function () {
        renderGpsModalBody(content, 'loading');
        var res = await requestLocation();
        renderGpsModalBody(content, res);
      });

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'rpwa-btn';
      closeBtn.textContent = 'Continue';
      closeBtn.addEventListener('click', function () {
        gpsModal.classList.remove('open');
      });

      actions.appendChild(reqBtn);
      actions.appendChild(closeBtn);

      card.appendChild(title);
      card.appendChild(sub);
      card.appendChild(content);
      card.appendChild(actions);
      gpsModal.appendChild(card);
      gpsModal.addEventListener('click', function (e) {
        if (e.target === gpsModal) gpsModal.classList.remove('open');
      });
      document.body.appendChild(gpsModal);
    }

    var bodyEl = gpsModal.querySelector('.rpwa-gps-content');
    gpsModal.classList.add('open');

    if (autoRequest) {
      renderGpsModalBody(bodyEl, 'loading');
      var res = await requestLocation();
      renderGpsModalBody(bodyEl, res);
    } else if (lastLocation) {
      renderGpsModalBody(bodyEl, { ok: true, denied: false, error: '', location: lastLocation });
    } else {
      renderGpsModalBody(bodyEl, null);
    }
  }

  window.RAMBU_PWA = {
    ready: true,
    canInstall: function () { return Boolean(deferredPrompt); },
    isInstalled: function () { return isInstalled; },
    isIOS: function () { return isIOS; },
    promptInstall: promptInstall,
    showGuide: showInstallGuide
  };

  window.RAMBU_GPS = {
    ready: true,
    isSupported: function () { return typeof navigator !== 'undefined' && Boolean(navigator.geolocation); },
    requestLocation: requestLocation,
    getCurrentLocation: requestLocation,
    watchLocation: watchLocation,
    stopWatch: stopWatch,
    getLastLocation: function () { return lastLocation; },
    openLocationModal: openLocationModal,
    showLocationCard: function () { return openLocationModal(true); },
    formatCoords: formatCoords
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureUI, { once: true });
  } else {
    ensureUI();
  }
  emitPwaState();
})();
</script>`;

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

  const withTracker = injectSatelliteTrackerRuntime(html, {
    appName,
    slug,
    accentColor: palette.accent,
    accentBtnText: palette.btnText,
    showQuickButton: showQuickGps,
  });

  return injectIntlSecurityRuntime(withTracker, {
    appName,
    slug,
    accentColor: palette.accent,
    accentBtnText: palette.btnText,
  });
}
