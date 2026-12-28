import { buildAppShortName, extractAppInitials, pickAppAccentColor } from './appPwaRuntime.ts';

export const LATEST_ANDROID_API = 35; // Android 15 (Google Play target API)
export const MIN_ANDROID_API = 24;

export interface GeofenceRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  lastState?: 'inside' | 'outside';
}

export interface TrackerLocationPoint {
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number | null;
  heading?: number | null;
  battery?: number | null;
  name?: string;
  timestamp: number;
  source: string;
}

export function toAndroidPackageId(slugOrName: string): string {
  const cleaned = String(slugOrName || 'rambuapp')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 40);
  const safe = cleaned && /^[a-z]/.test(cleaned) ? cleaned : `app${cleaned || 'rambu'}`;
  return `com.rambupro.${safe}`;
}

export function isValidDeviceId(deviceId: string): boolean {
  return /^[A-Za-z0-9_-]{2,64}$/.test(String(deviceId ?? '').trim());
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function evaluateGeofenceTransition(
  geofence: GeofenceRecord,
  lat: number,
  lng: number
): { state: 'inside' | 'outside'; distanceMeters: number; event: 'enter' | 'exit' | null } {
  const distanceMeters = haversineMeters(geofence.lat, geofence.lng, lat, lng);
  const state: 'inside' | 'outside' = distanceMeters <= geofence.radiusMeters ? 'inside' : 'outside';
  let event: 'enter' | 'exit' | null = null;
  if (geofence.lastState === 'outside' && state === 'inside') {
    event = 'enter';
  } else if (geofence.lastState === 'inside' && state === 'outside') {
    event = 'exit';
  }
  return { state, distanceMeters, event };
}

export function parseTrackerPayload(
  raw: unknown,
  fallbackSource = 'device'
): TrackerLocationPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nested =
    obj.location && typeof obj.location === 'object'
      ? (obj.location as Record<string, unknown>)
      : obj.coords && typeof obj.coords === 'object'
        ? (obj.coords as Record<string, unknown>)
        : obj;

  const lat = Number(nested.lat ?? nested.latitude ?? obj.lat ?? obj.latitude);
  const lng = Number(nested.lng ?? nested.lon ?? nested.longitude ?? obj.lng ?? obj.lon ?? obj.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }

  const rawAcc = Number(nested.accuracy ?? obj.accuracy);
  const rawSpeed = Number(nested.speed ?? obj.speed);
  const rawHeading = Number(nested.heading ?? obj.heading);
  const rawBattery = Number(nested.battery ?? obj.battery);
  const rawTs = Number(nested.timestamp ?? obj.timestamp);

  return {
    lat,
    lng,
    accuracy: Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc) : undefined,
    speed: Number.isFinite(rawSpeed) && rawSpeed >= 0 ? Math.round(rawSpeed * 10) / 10 : null,
    heading: Number.isFinite(rawHeading) && rawHeading >= 0 && rawHeading <= 360 ? Math.round(rawHeading) : null,
    battery: Number.isFinite(rawBattery) && rawBattery >= 0 && rawBattery <= 100 ? Math.round(rawBattery) : null,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : undefined,
    timestamp: Number.isFinite(rawTs) && rawTs > 1_000_000_000_000 ? rawTs : Date.now(),
    source: fallbackSource,
  };
}

function escapeHtmlAttr(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonLd(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
}

export function buildAppSeoTitle(appName: string): string {
  const clean = (appName || 'Mobile App').replace(/\s+/g, ' ').trim();
  const candidate = `${clean} – Installable Web App & Live Tracking`;
  if (candidate.length <= 60) return candidate;
  const shorter = `${clean} – Mobile Web App`;
  if (shorter.length <= 60) return shorter;
  return clean.slice(0, 60).trim();
}

export function buildAppSeoDescription(appName: string, prompt?: string): string {
  const clean = (appName || 'This app').replace(/\s+/g, ' ').trim();
  const hint = (prompt || '').replace(/\s+/g, ' ').trim().slice(0, 68);
  const base = hint && hint.toLowerCase() !== clean.toLowerCase()
    ? `${clean}: ${hint}. Install directly on your phone with live satellite GPS tracking and offline support.`
    : `Use ${clean} right in your browser or install it on your phone home screen with live satellite GPS tracking, geofence alerts, and offline mode.`;
  if (base.length <= 160) return base;
  return `${base.slice(0, 157).trim()}...`;
}

export interface SeoTagOptions {
  appName: string;
  description?: string;
  canonicalUrl?: string;
  imageUrl?: string;
  category?: string;
}

export function buildSeoAndJsonLdTags(options: SeoTagOptions): string {
  const appName = (options.appName || 'Mobile App').trim().slice(0, 60);
  const seoTitle = buildAppSeoTitle(appName);
  const seoDesc = buildAppSeoDescription(appName, options.description);
  const safeTitle = escapeHtmlAttr(seoTitle);
  const safeDesc = escapeHtmlAttr(seoDesc);
  const safeName = escapeHtmlAttr(appName);
  const canonical = options.canonicalUrl ? escapeHtmlAttr(options.canonicalUrl) : '';
  const image = options.imageUrl ? escapeHtmlAttr(options.imageUrl) : '';

  const lines = [
    `<meta data-rambu-seo="true" name="description" content="${safeDesc}" />`,
    `<meta data-rambu-seo="true" name="robots" content="index, follow" />`,
    `<meta data-rambu-seo="true" property="og:type" content="website" />`,
    `<meta data-rambu-seo="true" property="og:site_name" content="${safeName}" />`,
    `<meta data-rambu-seo="true" property="og:title" content="${safeTitle}" />`,
    `<meta data-rambu-seo="true" property="og:description" content="${safeDesc}" />`,
    `<meta data-rambu-seo="true" name="twitter:card" content="summary_large_image" />`,
    `<meta data-rambu-seo="true" name="twitter:title" content="${safeTitle}" />`,
    `<meta data-rambu-seo="true" name="twitter:description" content="${safeDesc}" />`,
  ];

  if (canonical) {
    lines.push(`<link data-rambu-seo="true" rel="canonical" href="${canonical}" />`);
    lines.push(`<meta data-rambu-seo="true" property="og:url" content="${canonical}" />`);
  }
  if (image) {
    lines.push(`<meta data-rambu-seo="true" property="og:image" content="${image}" />`);
    lines.push(`<meta data-rambu-seo="true" property="og:image:width" content="1024" />`);
    lines.push(`<meta data-rambu-seo="true" property="og:image:height" content="500" />`);
    lines.push(`<meta data-rambu-seo="true" name="twitter:image" content="${image}" />`);
  }

  const ldJson: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: appName,
    applicationCategory: options.category || 'UtilitiesApplication',
    operatingSystem: 'All',
    description: seoDesc,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };
  if (options.canonicalUrl) ldJson.url = options.canonicalUrl;
  if (options.imageUrl) ldJson.image = options.imageUrl;

  lines.push(
    `<script data-rambu-seo="true" type="application/ld+json">\n${escapeJsonLd(ldJson)}\n</script>`
  );
  return lines.join('\n  ');
}

export function buildAppRobotsTxt(origin: string, slug: string): string {
  const safeBase = `${origin.replace(/\/+$/, '')}/p/${encodeURIComponent(slug)}`;
  return `User-agent: *\nAllow: /p/${encodeURIComponent(slug)}\nAllow: /p/${encodeURIComponent(slug)}/privacy\nSitemap: ${safeBase}/sitemap.xml\n`;
}

export function buildAppSitemapXml(origin: string, slug: string): string {
  const safeBase = `${origin.replace(/\/+$/, '')}/p/${encodeURIComponent(slug)}`;
  const lastmod = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtmlAttr(safeBase)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${escapeHtmlAttr(`${safeBase}/privacy`)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>`;
}

export function buildAssetLinksJson(
  packageName: string,
  sha256Fingerprints?: string[]
): Array<Record<string, unknown>> {
  const fingerprints = (sha256Fingerprints ?? [])
    .map((f) => f.trim().toUpperCase())
    .filter(Boolean);
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: packageName,
        sha256_cert_fingerprints:
          fingerprints.length > 0
            ? fingerprints
            : ['REPLACE_WITH_YOUR_RELEASE_KEYSTORE_SHA256_FINGERPRINT'],
      },
    },
  ];
}

export function buildPrivacyPolicyHtml(appName: string, packageName: string, contactUrl?: string): string {
  const safeName = escapeHtmlAttr((appName || 'App').trim());
  const safePkg = escapeHtmlAttr(packageName);
  const updated = new Date().toISOString().slice(0, 10);
  const safeBack = contactUrl ? escapeHtmlAttr(contactUrl) : './index.html';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#09090D" />
  <meta name="robots" content="index, follow" />
  <title>Privacy Policy – ${safeName}</title>
  <meta name="description" content="Privacy policy for ${safeName} explaining optional sign-in, local guest data, optional GPS location tracking, and user controls." />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #09090D; color: #F4F3F8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.65; padding: 24px 16px 56px; }
    main { max-width: 760px; margin: 0 auto; background: #111118; border: 1px solid #262634; border-radius: 18px; padding: 28px 22px; }
    h1 { font-size: 26px; margin-bottom: 6px; letter-spacing: -0.02em; }
    .meta { font-size: 13px; color: #A6A3B8; margin-bottom: 22px; }
    h2 { font-size: 17px; margin: 22px 0 8px; color: #F4F3F8; }
    p, li { font-size: 14px; color: #D4D4E0; margin-bottom: 10px; }
    ul { padding-left: 20px; }
    a { color: #A78BFA; }
    .back { display: inline-flex; align-items: center; min-height: 40px; padding: 0 16px; border-radius: 10px; background: #1E1E2B; color: #F4F3F8; text-decoration: none; font-size: 13px; font-weight: 700; margin-top: 18px; border: 1px solid #2E2E40; }
  </style>
</head>
<body>
  <main>
    <h1>Privacy Policy</h1>
    <p class="meta"><strong>${safeName}</strong> · Package: ${safePkg} · Last updated: ${updated}</p>

    <h2>1. Guest-First Access &amp; Optional Accounts</h2>
    <p>${safeName} works without requiring an account. Guest items and preferences are stored locally in your device browser. If you voluntarily sign in, your account information is used solely to sync your content securely.</p>

    <h2>2. Optional GPS Location &amp; Satellite Tracking</h2>
    <ul>
      <li>Location permission is requested <strong>only when you actively tap</strong> a location or live tracking control.</li>
      <li>You can deny location access at any time — ${safeName} continues working without location.</li>
      <li>Location history and geofence definitions created in the app are stored locally on your device unless you explicitly choose to share a Device ID.</li>
      <li>If you connect an external GPS tracking device by Device ID / API URL, credentials entered in the app stay inside your browser storage.</li>
    </ul>

    <h2>3. Optional Verification, Payments &amp; Data Safety (Google Play)</h2>
    <ul>
      <li><strong>SIM Phone OTP (Optional):</strong> Only requested when a user initiates phone verification. Sent through a verified SMS provider; OTP codes are never logged.</li>
      <li><strong>Card Payments (Optional):</strong> Processed strictly via Stripe or Flutterwave hosted checkout pages. This app never collects, sees, or stores card numbers or CVVs.</li>
      <li><strong>ID / Passport OCR &amp; Face Check (Optional):</strong> Processed locally in device memory only after tapping Start. Images and camera frames are immediately cleared and never uploaded or stored.</li>
      <li><strong>Aggregate Analytics:</strong> Privacy-safe session counts (country, city, coarse device type, OS, browser) without raw IP storage or advertising trackers.</li>
    </ul>

    <h2>4. Data Sharing &amp; Third-Party Services</h2>
    <p>When using the interactive map, map tiles may be loaded from public mapping providers (OpenStreetMap and Esri World Imagery). All data is encrypted in transit via HTTPS. We never sell your personal data, card details, ID documents, or location history.</p>

    <h2>5. Data Retention &amp; Deletion</h2>
    <p>You can clear location history, delete geofences, and remove saved device connections at any time directly inside the app, or by clearing your browser/app storage. You may also request account deletion by contacting the app publisher.</p>

    <h2>6. Children&apos;s Privacy</h2>
    <p>${safeName} is not directed toward children under 13 and does not knowingly collect personal information from children.</p>

    <h2>7. Changes to This Policy</h2>
    <p>We may update this policy as new features are introduced. Updates will be posted directly on this page with an updated date.</p>

    <a class="back" href="${safeBack}">← Back to ${safeName}</a>
  </main>
</body>
</html>`;
}

export function buildTwaManifest(options: {
  appName: string;
  slug: string;
  host?: string;
}): Record<string, unknown> {
  const cleanName = (options.appName || 'RAMBU App').replace(/\s+/g, ' ').trim().slice(0, 60);
  const shortName = buildAppShortName(cleanName);
  const packageId = toAndroidPackageId(options.slug || cleanName);
  const host = (options.host || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim() || 'YOUR_DOMAIN.COM';
  const startPath = options.slug ? `/p/${encodeURIComponent(options.slug)}` : '/';

  return {
    packageId,
    host,
    name: cleanName,
    launcherName: shortName,
    display: 'standalone',
    themeColor: '#09090D',
    themeColorDark: '#09090D',
    navigationColor: '#09090D',
    navigationColorDark: '#09090D',
    navigationDividerColor: '#09090D',
    navigationDividerColorDark: '#09090D',
    backgroundColor: '#09090D',
    enableNotifications: true,
    startUrl: startPath,
    iconUrl: `https://${host}${startPath === '/' ? '' : startPath}/icon-512.png`,
    maskableIconUrl: `https://${host}${startPath === '/' ? '' : startPath}/icon-maskable-512.png`,
    splashScreenFadeOutDuration: 300,
    signingKey: {
      path: './android.keystore',
      alias: 'rambu-release',
    },
    appVersionName: '1.0.0',
    appVersionCode: 1,
    shortcuts: [],
    generatorApp: 'RAMBU PRO TWA Exporter',
    webManifestUrl: `https://${host}${startPath === '/' ? '' : startPath}/manifest.json`,
    fallbackType: 'customtabs',
    features: {
      locationDelegation: {
        enabled: true,
      },
    },
    alphaDependencies: {
      enabled: false,
    },
    enableSiteSettingsShortcut: true,
    isChromeOSOnly: false,
    isMetaQuest: false,
    minSdkVersion: MIN_ANDROID_API,
    targetSdkVersion: LATEST_ANDROID_API,
    compileSdkVersion: LATEST_ANDROID_API,
    orientation: 'portrait',
    fingerprints: [],
  };
}

export function buildSignedAabShellScript(packageId: string, host: string): string {
  return `#!/usr/bin/env bash
set -euo pipefail

# RAMBU PRO — Signed Android AAB Builder (Google Play TWA / API ${LATEST_ANDROID_API})
# Requirements: Node.js 18+, JDK 17+, Android SDK (or let Bubblewrap install it)

PACKAGE_ID="${packageId}"
HOST="${host}"
KEYSTORE="./android.keystore"
KEY_ALIAS="rambu-release"

echo "1) Installing Bubblewrap CLI if missing..."
if ! command -v bubblewrap >/dev/null 2>&1; then
  npm install -g @bubblewrap/cli
fi

echo "2) Creating release signing keystore if missing..."
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \\
    -keystore "$KEYSTORE" \\
    -alias "$KEY_ALIAS" \\
    -keyalg RSA -keysize 2048 -validity 10000
fi

echo "3) Updating TWA project from twa-manifest.json (targetSdkVersion=${LATEST_ANDROID_API})..."
bubblewrap update --manifest=./twa-manifest.json

echo "4) Building signed Android App Bundle (.aab)..."
bubblewrap build --skipPwaValidation=false

echo "5) Printing SHA-256 fingerprint for .well-known/assetlinks.json..."
keytool -list -v -keystore "$KEYSTORE" -alias "$KEY_ALIAS" | grep -i "SHA256:"

echo "Done! Upload ./app-release-bundle.aab to Google Play Console."
echo "Also update .well-known/assetlinks.json on https://$HOST/.well-known/assetlinks.json"
echo "with the SHA-256 fingerprint shown above (and the Play App Signing fingerprint from Play Console)."
`;
}

export function buildSignedAabPowerShellScript(packageId: string, host: string): string {
  return `# RAMBU PRO — Signed Android AAB Builder (PowerShell / Windows / API ${LATEST_ANDROID_API})
$ErrorActionPreference = "Stop"

$PackageId = "${packageId}"
$HostName = "${host}"
$Keystore = "./android.keystore"
$KeyAlias = "rambu-release"

if (-not (Get-Command bubblewrap -ErrorAction SilentlyContinue)) {
  npm install -g @bubblewrap/cli
}

if (-not (Test-Path $Keystore)) {
  keytool -genkeypair -v -keystore $Keystore -alias $KeyAlias -keyalg RSA -keysize 2048 -validity 10000
}

bubblewrap update --manifest=./twa-manifest.json
bubblewrap build

Write-Host "SHA-256 fingerprint for .well-known/assetlinks.json:"
keytool -list -v -keystore $Keystore -alias $KeyAlias | Select-String "SHA256"
Write-Host "Upload app-release-bundle.aab to Google Play Console for $PackageId ($HostName)."
`;
}

export function buildPlayStoreListingMd(appName: string, slug: string, packageId: string): string {
  const shortName = buildAppShortName(appName);
  return `# Google Play Store Listing — ${appName}

- **App name**: ${appName}
- **Short launcher name**: ${shortName}
- **Package ID**: \`${packageId}\`
- **Target Android API**: ${LATEST_ANDROID_API} (Android 15)
- **Min Android API**: ${MIN_ANDROID_API}

## Short Description (<= 80 chars)
${buildAppSeoDescription(appName).slice(0, 80)}

## Full Description
${appName} is a fast, mobile-first installable app built to work offline and online.

Key highlights:
- Instant guest-first access (optional account sign-in)
- Live interactive satellite GPS map (requested only when you tap it)
- Live tracking for phones and external GPS devices by Device ID / API
- Location history trails and custom circular geofence enter/exit alerts
- Offline service worker caching and home-screen install support

## Required Assets Included in This Package
- App Icon: \`icon-512.png\` (512x512 PNG)
- Feature Graphic: \`play-store/feature-graphic-1024x500.png\` (1024x500 PNG)
- Screenshots: \`play-store/screenshot-1-home.png\`, \`play-store/screenshot-2-tracking.png\`, \`play-store/screenshot-3-install.png\` (1080x1920 PNG)
- Privacy Policy: \`privacy.html\` (host at \`/p/${slug}/privacy\`)
- Digital Asset Links: \`.well-known/assetlinks.json\`

## Google Play Data Safety Suggestions
- **Approximate / Precise Location**: Optional, collected only when user starts tracking or taps My Location.
- **Account Info**: Optional (guest-first).
- **Data Encrypted in Transit**: Yes (HTTPS).
- **User Can Request Deletion**: Yes (clear history/storage in app, or contact publisher).
`;
}

export function buildPlayStoreReadme(
  appName: string,
  slug: string,
  packageId: string,
  host: string
): string {
  return `# ${appName} — Google Play Store TWA Package (API ${LATEST_ANDROID_API})

Generated by RAMBU PRO.

## 1. Host Your Website & Verification Files (HTTPS Required)
- Live app URL: \`https://${host}/p/${slug}\`
- Manifest: \`https://${host}/p/${slug}/manifest.json\`
- Service Worker: \`https://${host}/p/${slug}/sw.js\`
- Privacy Policy: \`https://${host}/p/${slug}/privacy\`
- SEO Sitemap: \`https://${host}/p/${slug}/sitemap.xml\`
- Robots: \`https://${host}/p/${slug}/robots.txt\`
- Digital Asset Links: \`https://${host}/.well-known/assetlinks.json\`

## 2. Build & Sign Your Android App Bundle (.aab)
Run on macOS/Linux:
\`\`\`bash
chmod +x play-store/build-signed-aab.sh
./play-store/build-signed-aab.sh
\`\`\`
Or on Windows PowerShell:
\`\`\`powershell
./play-store/build-signed-aab.ps1
\`\`\`

> Keep \`android.keystore\` and its password private and backed up — Google Play requires the same signing key (or Play App Signing) for all future updates.

## 3. Remove Browser Address Bar (Digital Asset Links)
1. Copy the SHA-256 fingerprint from your keystore (and from **Play Console > Setup > App integrity > Play App Signing**).
2. Put both fingerprints inside \`.well-known/assetlinks.json\` (or set \`ANDROID_ASSETLINKS_SHA256\` and \`ANDROID_PACKAGE_NAME=${packageId}\` in your server environment).
3. Verify \`https://${host}/.well-known/assetlinks.json\` returns HTTP 200 JSON.

## 4. Upload to Google Play Console
1. Create a new app in Google Play Console with package name \`${packageId}\`.
2. Upload \`app-release-bundle.aab\` (targets Android API ${LATEST_ANDROID_API}).
3. Paste text from \`play-store/PLAY-STORE-LISTING.md\`.
4. Upload \`icon-512.png\`, \`play-store/feature-graphic-1024x500.png\`, and the 3 screenshots from \`play-store/\`.
5. Set Privacy Policy URL to \`https://${host}/p/${slug}/privacy\`.
`;
}

export function buildFeatureGraphicSvg(appName: string): string {
  const palette = pickAppAccentColor(appName);
  const initials = extractAppInitials(appName);
  const safeName = escapeHtmlAttr((appName || 'Mobile App').trim().slice(0, 34));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
  <defs>
    <radialGradient id="fg" cx="25%" cy="50%" r="65%">
      <stop offset="0%" stop-color="${palette.accent}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#09090D" stop-opacity="1"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="500" fill="#09090D"/>
  <rect width="1024" height="500" fill="url(#fg)"/>
  <rect x="84" y="130" width="240" height="240" rx="54" fill="${palette.surface}" stroke="${palette.accent}" stroke-width="6"/>
  <text x="204" y="286" fill="${palette.text}" font-family="system-ui,sans-serif" font-size="108" font-weight="800" text-anchor="middle">${escapeHtmlAttr(initials)}</text>
  <text x="380" y="220" fill="#F4F3F8" font-family="system-ui,sans-serif" font-size="60" font-weight="800">${safeName}</text>
  <text x="380" y="278" fill="#A6A3B8" font-family="system-ui,sans-serif" font-size="26" font-weight="500">Live Satellite GPS · Geofences · Offline PWA</text>
  <rect x="380" y="318" width="260" height="52" rx="14" fill="${palette.accent}"/>
  <text x="510" y="352" fill="${palette.btnText}" font-family="system-ui,sans-serif" font-size="22" font-weight="700" text-anchor="middle">Install App · API ${LATEST_ANDROID_API}</text>
</svg>`;
}
