import JSZip from 'jszip';
import type { ProjectRecord } from '../types';
import type { FirebaseClientConfigSummary } from './projectStatus';
import { generateSlug } from './slug';
import {
  extractAppInitials,
  injectPwaAndGpsRuntime,
  pickAppAccentColor,
} from './appPwaRuntime';
import {
  buildAppRobotsTxt,
  buildAppSitemapXml,
  buildAssetLinksJson,
  buildPlayStoreListingMd,
  buildPlayStoreReadme,
  buildPrivacyPolicyHtml,
  buildSeoAndJsonLdTags,
  buildSignedAabPowerShellScript,
  buildSignedAabShellScript,
  buildTwaManifest,
  LATEST_ANDROID_API,
  MIN_ANDROID_API,
  toAndroidPackageId,
} from './appPlayStore';

export function buildShortName(name: string): string {
  const clean = (name || 'RambuApp').replace(/\s+/g, ' ').trim();
  if (clean.length <= 12) return clean || 'RambuApp';
  const words = clean.split(' ');
  if (words[0] && words[0].length <= 12 && words[0].length >= 3) {
    return words[0];
  }
  return clean.slice(0, 12).trim();
}

export function toAppId(slug: string): string {
  const normalized = slug.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'rambuapp';
  return `com.rambupro.${normalized}`;
}

export function buildPwaManifest(projectName: string, slug: string): Record<string, unknown> {
  const cleanName = (projectName || 'RAMBU App').trim().slice(0, 60);
  const shortName = buildShortName(cleanName);
  return {
    id: `./?app=${slug}`,
    name: cleanName,
    short_name: shortName,
    description: `${cleanName} — installable mobile-first web app built with RAMBU PRO.`,
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: '#09090D',
    background_color: '#09090D',
    icons: [
      {
        src: './icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: './icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: './icon-maskable-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: './icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

export function buildServiceWorker(slug: string): string {
  const cacheName = `rambu-pwa-${slug}-v1`;
  return `const CACHE_NAME = '${cacheName}';
const APP_SHELL = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './splash.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isExternalApi =
    url.origin !== self.location.origin ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('espn.com');

  if (isExternalApi) {
    event.respondWith(
      fetch(req).catch(() => caches.match(req))
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone));
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./offline.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      }).catch(() => caches.match('./offline.html'));
    })
  );
});
`;
}

export function buildOfflineHtml(projectName: string): string {
  const safeName = projectName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#09090D" />
  <title>${safeName} — Offline</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #09090D;
      color: #F4F3F8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
    }
    .card {
      max-width: 380px;
      width: 100%;
      background: #111118;
      border: 1px solid #262634;
      border-radius: 18px;
      padding: 28px 22px;
    }
    h1 { font-size: 20px; margin-bottom: 10px; }
    p { font-size: 14px; color: #A6A3B8; line-height: 1.5; margin-bottom: 20px; }
    button {
      min-height: 44px;
      padding: 0 22px;
      border-radius: 12px;
      border: none;
      background: #FACC15;
      color: #09090D;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>You are offline</h1>
    <p>${safeName} needs an internet connection to sync live data. Reconnect and try again.</p>
    <button type="button" onclick="window.location.reload()">Retry</button>
  </div>
</body>
</html>`;
}

export function buildSplashSvg(projectName: string): string {
  const safeName = projectName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const initials = (projectName || 'RP')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'RP';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920">
  <defs>
    <radialGradient id="g" cx="50%" cy="42%" r="55%">
      <stop offset="0%" stop-color="#7C3AED" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#09090D" stop-opacity="1"/>
    </radialGradient>
  </defs>
  <rect width="1080" height="1920" fill="#09090D"/>
  <rect width="1080" height="1920" fill="url(#g)"/>
  <rect x="420" y="760" width="240" height="240" rx="56" fill="#181228" stroke="#7C3AED" stroke-width="6"/>
  <text x="540" y="910" fill="#FACC15" font-family="sans-serif" font-size="96" font-weight="800" text-anchor="middle">${initials}</text>
  <text x="540" y="1095" fill="#F4F3F8" font-family="sans-serif" font-size="52" font-weight="700" text-anchor="middle">${safeName}</text>
</svg>`;
}

export function buildCapacitorConfig(projectName: string, slug: string): Record<string, unknown> {
  return {
    appId: toAppId(slug),
    appName: (projectName || 'RAMBU App').trim().slice(0, 60),
    webDir: 'www',
    bundledWebRuntime: false,
    android: {
      minSdkVersion: MIN_ANDROID_API,
      targetSdkVersion: LATEST_ANDROID_API,
      compileSdkVersion: LATEST_ANDROID_API,
    },
    server: {
      androidScheme: 'https',
    },
    plugins: {
      SplashScreen: {
        launchShowDuration: 1500,
        backgroundColor: '#09090D',
        showSpinner: false,
      },
    },
  };
}

export function buildGeneratedFirestoreRules(): string {
  return `rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isSignedIn() && request.auth.uid == userId;
    }

    match /users/{userId} {
      allow get: if isOwner(userId);
      allow list: if false;
      allow create: if isOwner(userId) && request.resource.data.userId == request.auth.uid;
      allow update: if isOwner(userId) && request.resource.data.userId == resource.data.userId;
      allow delete: if false;
    }

    match /posts/{postId} {
      allow read: if isSignedIn();
      allow create: if isSignedIn() && request.resource.data.authorId == request.auth.uid;
      allow update: if isSignedIn() && resource.data.authorId == request.auth.uid && request.resource.data.authorId == resource.data.authorId;
      allow delete: if isSignedIn() && resource.data.authorId == request.auth.uid;
    }

    match /items/{itemId} {
      allow get, list: if isSignedIn() && resource.data.ownerId == request.auth.uid;
      allow create: if isSignedIn() && request.resource.data.ownerId == request.auth.uid;
      allow update: if isSignedIn() && resource.data.ownerId == request.auth.uid && request.resource.data.ownerId == resource.data.ownerId;
      allow delete: if isSignedIn() && resource.data.ownerId == request.auth.uid;
    }
  }
}
`;
}

export function buildGeneratedStorageRules(): string {
  return `rules_version = '2';

service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if false;
    }

    match /users/{userId}/{allPaths=**} {
      allow read: if request.auth != null;
      allow write: if request.auth != null &&
        request.auth.uid == userId &&
        request.resource.size < 10 * 1024 * 1024;
    }
  }
}
`;
}

export function buildFirebaseJson(): Record<string, unknown> {
  return {
    firestore: {
      rules: 'firestore.rules',
    },
    storage: {
      rules: 'storage.rules',
    },
    hosting: {
      public: 'www',
      ignore: ['firebase.json', '**/.*', '**/node_modules/**'],
      rewrites: [
        {
          source: '**',
          destination: '/index.html',
        },
      ],
    },
  };
}

export function buildApkReadme(
  projectName: string,
  slug: string,
  firebaseConfig: FirebaseClientConfigSummary
): string {
  return `# ${projectName} — APK-Ready PWA & Firebase Package

Generated by RAMBU PRO.

## Included Files
- \`index.html\` — Your app with PWA manifest, theme color, icons, splash metadata, and service worker registration injected.
- \`manifest.json\` — Android / Chrome installable Web App Manifest (\`standalone\`, separate \`any\` and \`maskable\` icons).
- \`sw.js\` — Offline service worker (caches app shell; keeps live APIs & Firebase network-first).
- \`offline.html\` — Branded offline fallback screen with Retry button.
- \`icon-180.png\`, \`icon-192.png\`, \`icon-512.png\`, \`icon-maskable-512.png\` — App launcher icons.
- \`splash.svg\` — Launch splash artwork.
- \`capacitor.config.json\` — Ready for Android APK / AAB conversion with Capacitor.
- \`firestore.rules\`, \`storage.rules\`, \`firebase.json\` — Security rules and Firebase Hosting configuration.

## 1. Host Online (Firebase Hosting)
1. Place \`index.html\`, \`manifest.json\`, \`sw.js\`, \`offline.html\`, \`splash.svg\`, and all PNG icons inside a \`www/\` folder.
2. Run \`npm install -g firebase-tools && firebase login\`.
3. Select your Firebase project (currently linked to \`${firebaseConfig.projectId || 'YOUR_PROJECT_ID'}\`).
4. Review and tighten \`firestore.rules\` and \`storage.rules\` before public launch.
5. Run \`firebase deploy --only hosting,firestore:rules,storage\`.

## 2. Enable Optional Firebase Providers
- **Google Sign-In**: Enabled automatically in AI Studio Firebase setup.
- **Email/Password Auth**: Enable in Firebase Console > Authentication > Sign-in method.
- **Firebase Storage**: Enable in Firebase Console > Storage for photo and file uploads.

## 3. Convert to Android APK / AAB with Capacitor
\`\`\`bash
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android
mkdir -p www
cp index.html manifest.json sw.js offline.html splash.svg icon-*.png www/
npx cap add android
npx cap sync android
npx cap open android
\`\`\`
In Android Studio: **Build > Build Bundle(s) / APK(s) > Build APK(s)** (or **Generate Signed Bundle / APK** for Play Store AAB).

Package ID: \`${toAppId(slug)}\`
`;
}

/**
 * Injects Web App Manifest, icons, theme-color, splash meta, and safe service worker
 * registration into a standalone HTML document. Idempotent if already present.
 */
export function enhanceHtmlForPwa(rawHtml: string, projectName: string): string {
  return injectPwaAndGpsRuntime(rawHtml, { appName: projectName });
}

async function renderPngIcon(
  projectName: string,
  size: number,
  maskable: boolean
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not generate app icon.');
  }

  const palette = pickAppAccentColor(projectName);

  // Deep matte black background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, size, size);

  // Deterministic per-app accent glow
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.4,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.58
  );
  grad.addColorStop(0, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, 0.5)`);
  grad.addColorStop(1, 'rgba(9, 9, 13, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Safe zone margin: maskable icons keep badge inside inner safe circle
  const badgeRatio = maskable ? 0.58 : 0.74;
  const badgeSize = size * badgeRatio;
  const offset = (size - badgeSize) / 2;
  const radius = badgeSize * 0.24;

  ctx.fillStyle = palette.surface;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(2, size * 0.018);
  ctx.beginPath();
  ctx.moveTo(offset + radius, offset);
  ctx.lineTo(offset + badgeSize - radius, offset);
  ctx.quadraticCurveTo(offset + badgeSize, offset, offset + badgeSize, offset + radius);
  ctx.lineTo(offset + badgeSize, offset + badgeSize - radius);
  ctx.quadraticCurveTo(
    offset + badgeSize,
    offset + badgeSize,
    offset + badgeSize - radius,
    offset + badgeSize
  );
  ctx.lineTo(offset + radius, offset + badgeSize);
  ctx.quadraticCurveTo(offset, offset + badgeSize, offset, offset + badgeSize - radius);
  ctx.lineTo(offset, offset + radius);
  ctx.quadraticCurveTo(offset, offset, offset + radius, offset);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const initials = extractAppInitials(projectName);

  ctx.fillStyle = palette.text;
  ctx.font = `800 ${Math.round(badgeSize * 0.42)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, size / 2, size / 2 + size * 0.012);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode icon PNG.'));
    }, 'image/png');
  });
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

async function renderFeatureGraphicCanvas(projectName: string): Promise<Uint8Array> {
  const w = 1024;
  const h = 500;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not generate feature graphic.');
  const palette = pickAppAccentColor(projectName);
  const initials = extractAppInitials(projectName);

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(260, 250, 20, 260, 250, 560);
  grad.addColorStop(0, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, 0.45)`);
  grad.addColorStop(1, 'rgba(9, 9, 13, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // App icon badge
  ctx.fillStyle = palette.surface;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(84, 130, 240, 240, 52);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.text;
  ctx.font = '800 100px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, 204, 254);

  // Title & subtitle
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F4F3F8';
  ctx.font = '800 54px system-ui, -apple-system, sans-serif';
  ctx.fillText((projectName || 'Mobile App').trim().slice(0, 22), 372, 205);

  ctx.fillStyle = '#A6A3B8';
  ctx.font = '500 25px system-ui, -apple-system, sans-serif';
  ctx.fillText('Live Satellite GPS · Geofences · Offline PWA', 372, 260);

  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.roundRect(372, 305, 290, 54, 14);
  ctx.fill();
  ctx.fillStyle = palette.btnText;
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Install App · Android API ${LATEST_ANDROID_API}`, 517, 333);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Feature graphic export failed.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderScreenshotCanvas(
  projectName: string,
  headline: string,
  subtitle: string,
  bullets: string[]
): Promise<Uint8Array> {
  const w = 1080;
  const h = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not generate screenshot.');
  const palette = pickAppAccentColor(projectName);
  const initials = extractAppInitials(projectName);

  ctx.fillStyle = '#09090D';
  ctx.fillRect(0, 0, w, h);
  const grad = ctx.createRadialGradient(w / 2, 340, 40, w / 2, 340, 760);
  grad.addColorStop(0, `rgba(${palette.rgb[0]}, ${palette.rgb[1]}, ${palette.rgb[2]}, 0.36)`);
  grad.addColorStop(1, 'rgba(9, 9, 13, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Header badge
  ctx.fillStyle = palette.surface;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(w / 2 - 96, 150, 192, 192, 46);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.text;
  ctx.font = '800 84px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, w / 2, 248);

  ctx.fillStyle = '#F4F3F8';
  ctx.font = '800 66px system-ui, -apple-system, sans-serif';
  ctx.fillText(headline, w / 2, 460);

  ctx.fillStyle = '#A6A3B8';
  ctx.font = '500 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, w / 2, 530);

  // Stylized phone mockup frame
  ctx.fillStyle = '#11111A';
  ctx.strokeStyle = '#2B2B3F';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(120, 640, 840, 1080, 64);
  ctx.fill();
  ctx.stroke();

  // Feature cards inside phone frame
  bullets.forEach((line, idx) => {
    const y = 760 + idx * 210;
    ctx.fillStyle = '#181826';
    ctx.strokeStyle = idx === 0 ? palette.accent : '#2A2A3D';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(180, y, 720, 156, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(248, y + 78, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F4F3F8';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(line.slice(0, 32), 300, y + 80);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#A6A3B8';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${(projectName || 'App').slice(0, 30)} · Android API ${LATEST_ANDROID_API}`, w / 2, 1800);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Screenshot export failed.'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function downloadApkReadyPwaZip(
  project: Pick<ProjectRecord, 'name' | 'code_html'>,
  firebaseConfig: FirebaseClientConfigSummary
): Promise<string> {
  const slug = generateSlug(project.name, '') || 'rambu-app';
  const packageId = toAndroidPackageId(slug);
  const host =
    typeof window !== 'undefined' && window.location?.host
      ? window.location.host
      : 'YOUR_DOMAIN.COM';
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : `https://${host}`;
  const fileName = `${slug}-playstore-pwa-twa.zip`;

  const enhancedHtml = enhanceHtmlForPwa(project.code_html, project.name);
  const seoTags = buildSeoAndJsonLdTags({
    appName: project.name,
    canonicalUrl: `${origin}/p/${encodeURIComponent(slug)}`,
    imageUrl: `${origin}/p/${encodeURIComponent(slug)}/feature-graphic.png`,
  });
  const finalHtml = /<\/head>/i.test(enhancedHtml)
    ? enhancedHtml.replace(/<\/head>/i, `  ${seoTags}\n</head>`)
    : `${seoTags}\n${enhancedHtml}`;

  const zip = new JSZip();
  zip.file('index.html', finalHtml);
  zip.file('manifest.json', JSON.stringify(buildPwaManifest(project.name, slug), null, 2));
  zip.file('sw.js', buildServiceWorker(slug));
  zip.file('offline.html', buildOfflineHtml(project.name));
  zip.file('splash.svg', buildSplashSvg(project.name));
  zip.file('privacy.html', buildPrivacyPolicyHtml(project.name, packageId, './index.html'));
  zip.file('robots.txt', buildAppRobotsTxt(origin, slug));
  zip.file('sitemap.xml', buildAppSitemapXml(origin, slug));
  zip.file('.well-known/assetlinks.json', JSON.stringify(buildAssetLinksJson(packageId), null, 2));
  zip.file('twa-manifest.json', JSON.stringify(buildTwaManifest({ appName: project.name, slug, host }), null, 2));
  zip.file('capacitor.config.json', JSON.stringify(buildCapacitorConfig(project.name, slug), null, 2));
  zip.file('firestore.rules', buildGeneratedFirestoreRules());
  zip.file('storage.rules', buildGeneratedStorageRules());
  zip.file('firebase.json', JSON.stringify(buildFirebaseJson(), null, 2));
  zip.file('README-APK.md', buildApkReadme(project.name, slug, firebaseConfig));
  zip.file('play-store/build-signed-aab.sh', buildSignedAabShellScript(packageId, host));
  zip.file('play-store/build-signed-aab.ps1', buildSignedAabPowerShellScript(packageId, host));
  zip.file('play-store/PLAY-STORE-LISTING.md', buildPlayStoreListingMd(project.name, slug, packageId));
  zip.file('play-store/README-PLAY-STORE.md', buildPlayStoreReadme(project.name, slug, packageId, host));

  const [
    icon180,
    icon192,
    icon512,
    maskable192,
    maskable512,
    featureGraphic,
    shot1,
    shot2,
    shot3,
  ] = await Promise.all([
    renderPngIcon(project.name, 180, false),
    renderPngIcon(project.name, 192, false),
    renderPngIcon(project.name, 512, false),
    renderPngIcon(project.name, 192, true),
    renderPngIcon(project.name, 512, true),
    renderFeatureGraphicCanvas(project.name),
    renderScreenshotCanvas(project.name, 'Fast Mobile App', 'Guest-first with optional sync', [
      'Instant Home Screen Install',
      'Works Offline with Caching',
      'Guest Mode + Optional Sign-In',
    ]),
    renderScreenshotCanvas(project.name, 'Satellite GPS Map', 'Live phones & tracking devices', [
      'Satellite & Street Map Layers',
      'Device ID Connection by API',
      'Location History & Geofences',
    ]),
    renderScreenshotCanvas(project.name, 'Google Play Ready', `Signed TWA AAB · API ${LATEST_ANDROID_API}`, [
      'Privacy Policy Included',
      'Digital Asset Links Ready',
      'SEO & Google Search Cards',
    ]),
  ]);

  zip.file('icon-180.png', icon180);
  zip.file('icon-192.png', icon192);
  zip.file('icon-512.png', icon512);
  zip.file('icon-maskable-192.png', maskable192);
  zip.file('icon-maskable-512.png', maskable512);
  zip.file('play-store/feature-graphic-1024x500.png', featureGraphic);
  zip.file('play-store/screenshot-1-home.png', shot1);
  zip.file('play-store/screenshot-2-tracking.png', shot2);
  zip.file('play-store/screenshot-3-install.png', shot3);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
