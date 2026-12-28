import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  buildPublishedNotFoundHtml,
  isValidPublishedSlug,
  prepareStandalonePublishedHtml,
} from './src/utils/publishedHtml.ts';
import {
  injectFirebaseRuntime,
  type FirebaseFullConfig,
  type GeneratedItemKind,
} from './src/utils/firebaseInjector.ts';
import {
  buildPublishedAppManifest,
  buildPublishedAppServiceWorker,
  generateAppIconSvg,
} from './src/utils/appPwaRuntime.ts';
import {
  generateAppIconPng,
  generateFeatureGraphicPng,
} from './src/utils/appIconPng.ts';
import {
  buildAppRobotsTxt,
  buildAppSitemapXml,
  buildAssetLinksJson,
  buildFeatureGraphicSvg,
  buildPrivacyPolicyHtml,
  isValidDeviceId,
  parseTrackerPayload,
  toAndroidPackageId,
  type TrackerLocationPoint,
} from './src/utils/appPlayStore.ts';
import { registerIntlRoutes } from './src/utils/intlServerRoutes.ts';
import { registerSuperAdminRoutes } from './src/utils/superAdminServerRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebasePublicConfig(): FirebaseFullConfig {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseFullConfig>;
  return {
    projectId: String(raw.projectId ?? '').trim(),
    appId: String(raw.appId ?? '').trim(),
    apiKey: String(raw.apiKey ?? '').trim(),
    authDomain: String(raw.authDomain ?? '').trim(),
    firestoreDatabaseId: String(raw.firestoreDatabaseId ?? '').trim(),
    storageBucket: String(raw.storageBucket ?? '').trim(),
    messagingSenderId: String(raw.messagingSenderId ?? '').trim(),
    ...(raw.measurementId ? { measurementId: String(raw.measurementId).trim() } : {}),
  };
}

const FIREBASE_PUBLIC_CONFIG = loadFirebasePublicConfig();

function upgradeOlderPublishedWebRtc(rawHtml: string, slug: string): string {
  if (!rawHtml.includes('data-rambu-firebase="true"') || rawHtml.includes('listActiveLives')) {
    return rawHtml;
  }
  const modMatch = rawHtml.match(
    /<script type="module"[^>]*data-rambu-firebase="true"[^>]*>([\s\S]*?)<\/script>/i
  );
  if (!modMatch) return rawHtml;
  const mod = modMatch[1];
  const readJsonStr = (key: string, fallback: string): string => {
    const m = mod.match(new RegExp(`const ${key} = ("(?:\\\\.|[^"\\\\])*");`));
    if (!m) return fallback;
    try {
      const parsed = JSON.parse(m[1]);
      return typeof parsed === 'string' && parsed ? parsed : fallback;
    } catch {
      return fallback;
    }
  };
  const appId = readJsonStr('APP_ID', slug);
  const appName = readJsonStr('APP_NAME', slug);
  const rawKind = readJsonStr('ITEM_KIND', 'item');
  const validKinds = new Set<GeneratedItemKind>([
    'post',
    'message',
    'item',
    'comment',
    'note',
    'order',
  ]);
  const kind = validKinds.has(rawKind as GeneratedItemKind)
    ? (rawKind as GeneratedItemKind)
    : 'item';
  const hasStorageMatch = mod.match(/const HAS_STORAGE = (true|false);/);
  const includeStorage = hasStorageMatch ? hasStorageMatch[1] === 'true' : true;
  if (!FIREBASE_PUBLIC_CONFIG.projectId || !FIREBASE_PUBLIC_CONFIG.apiKey) {
    return rawHtml;
  }
  return injectFirebaseRuntime(rawHtml, {
    appId,
    appName,
    prompt: appName,
    kind,
    includeStorage,
    firebaseConfig: FIREBASE_PUBLIC_CONFIG,
  });
}

interface PublishedAppRecord {
  codeHtml: string;
  name: string;
}

const PUBLISHED_META_CACHE = new Map<string, { name: string; expiresAt: number }>();

function extractTitleFromHtml(html: string, slug: string): string {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (m && m[1] && m[1].trim()) {
    return m[1].trim().slice(0, 60);
  }
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

async function fetchPublishedAppRecord(slug: string): Promise<PublishedAppRecord | null> {
  if (!isValidPublishedSlug(slug)) return null;
  const { projectId, firestoreDatabaseId } = FIREBASE_PUBLIC_CONFIG;
  if (!projectId || !firestoreDatabaseId) {
    throw new Error('Firebase project configuration is missing on the server.');
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    firestoreDatabaseId
  )}/documents/published_apps/${encodeURIComponent(slug)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Firestore returned HTTP ${res.status}`);
  }
  const doc = (await res.json()) as {
    fields?: {
      code_html?: { stringValue?: string };
      name?: { stringValue?: string };
    };
  };
  const codeHtml = doc?.fields?.code_html?.stringValue ?? '';
  if (!codeHtml.trim()) return null;
  const rawName = (doc?.fields?.name?.stringValue ?? '').trim();
  const name = rawName ? rawName.slice(0, 60) : extractTitleFromHtml(codeHtml, slug);
  PUBLISHED_META_CACHE.set(slug, { name, expiresAt: Date.now() + 60_000 });
  return { codeHtml, name };
}

async function fetchPublishedAppName(slug: string): Promise<string> {
  const cached = PUBLISHED_META_CACHE.get(slug);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.name;
  }
  try {
    const rec = await fetchPublishedAppRecord(slug);
    if (rec?.name) return rec.name;
  } catch {
    // Fallback cleanly to slug-derived title for icon/manifest routes
  }
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ') || 'RAMBU App';
}

const rawPort = Number(process.env.PORT);
const PORT = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;
const DIST_DIR = path.resolve(__dirname, 'dist');
const DIST_INDEX_PATH = path.resolve(DIST_DIR, 'index.html');
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  Boolean(process.env.K_SERVICE) ||
  Boolean(process.env.CLOUD_RUN_JOB) ||
  process.env.npm_lifecycle_event === 'start' ||
  (process.env.npm_lifecycle_event !== 'dev' && fs.existsSync(DIST_INDEX_PATH));

const ALLOWED_MODELS = new Set([
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-helium',
]);
const DEFAULT_MODEL = 'gemini-2.5-pro';

function resolveServerModelConfig(requested: string): {
  apiModel: string;
  thinkingLevel: 'minimal' | 'low';
} {
  if (requested === 'gemini-2.5-flash') {
    return { apiModel: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' };
  }
  if (requested === 'gemini-helium') {
    return { apiModel: 'gemini-helium', thinkingLevel: 'minimal' };
  }
  return { apiModel: 'gemini-3.5-flash-lite', thinkingLevel: 'low' };
}

const SYSTEM_INSTRUCTION = [
  'Return ONLY one complete self-contained HTML file with inline CSS and plain JavaScript (no React inside the generated app).',
  'Include <!DOCTYPE html>, <html>, <head> with <meta charset="UTF-8">, <meta name="viewport" content="width=device-width, initial-scale=1.0">, <meta name="theme-color" content="#09090D">, <link rel="manifest" href="./manifest.json">, <meta name="mobile-web-app-capable" content="yes">, <meta name="apple-mobile-web-app-capable" content="yes">, <link rel="apple-touch-icon" href="./icon-180.png">, <style>, and <body> with semantic HTML and <script>.',
  'Do not include markdown code fences, explanations, or commentary before or after the HTML.',
  'Never call window.alert, window.confirm, or window.prompt; use inline UI feedback, modals, or toast banners inside the generated app instead.',
  'Build a complete REAL working mobile-first app, not a demo or preview. Follow all 12 pillars:',
  '1. Frontend: Polished mobile-first responsive screens, working buttons, smooth tab/view navigation, inline SVG icons, accessible labels, and zero placeholder screens.',
  '2. Backend logic: Real client-side validation, state machines, role/ownership checks, error handling, and clean helper functions behind every form and action.',
  '3. Database (Firebase Firestore): RAMBU PRO automatically injects a verified Firebase runtime (window.RAMBU_FIREBASE) configured with the workspace Firebase project and Firestore database. NEVER invent placeholder firebaseConfig keys (like YOUR_API_KEY) and NEVER rely on localStorage-only or fake hardcoded arrays for main app data (posts, messages, items, orders). Read and write records through window.RAMBU_FIREBASE.createItem({ title, body, mediaUrl, meta }), window.RAMBU_FIREBASE.deleteItem(id), window.RAMBU_FIREBASE.getItems(), and listen for live updates via window.addEventListener("rambu:items", (e) => { const items = Array.isArray(e?.detail?.items) ? e.detail.items : []; }). Each Firestore item has { id, user_id, author_name, title, body, media_url, meta_json, created_at }. When a user is a guest (signed out), window.RAMBU_FIREBASE automatically supports creating, editing, deleting, and viewing items locally so the app works immediately without sign-in.',
  '4. Guest-first & Optional Authentication: EVERY generated app MUST work immediately for guests WITHOUT requiring sign-in! Sign-in is strictly optional (e.g., an optional button inside Profile or Settings, never a blocking gate, popup on load, or empty-state lock). Connect optional Sign In / Sign Out buttons to window.RAMBU_FIREBASE.openModal("auth"), window.RAMBU_FIREBASE.signInWithGoogle(), window.RAMBU_FIREBASE.signInWithEmail(email, pass), window.RAMBU_FIREBASE.signUpWithEmail(email, pass, name), and window.RAMBU_FIREBASE.signOut(). Listen to window.addEventListener("rambu:auth", (e) => { const user = e?.detail?.user || null; }). Always guard every string .split() like (value || "").split(...) and provide safe defaults for displayName, photoURL, email, uid, title, category, and mediaUrl.',
  '4b. ZERO Developer / Admin Panels: NEVER render "Firebase", "Firebase Cloud", "Account", "Messages", "APIs", "Pay", "Publish", "Admin", "Intl & Security", "preview frame", "Google Sign-In blocked", or floating debug/cloud buttons or tabs inside generated apps! Hide all developer/admin tooling from end users — only build clean consumer app screens that match the user prompt.',
  '5. Storage (Firebase Storage): When the app supports photos, avatars, or files, wire real uploadBytesResumable + getDownloadURL with upload progress and file size/type validation under users/{uid}/ paths.',
  '6. API integration: Connect real public APIs (or server proxy endpoints when needed) with loading states, real error messages, and Retry buttons. When fetching external data (e.g., live sports scores, weather, feeds), NEVER invent fake fallback matches, scores, posts, or placeholder data.',
  '7. Hosting ready: Keep all asset paths relative (./manifest.json, ./sw.js, ./icon-192.png) so the HTML runs identically when published online at /p/:slug, on Firebase Hosting, or wrapped inside Capacitor.',
  '8. Security rules: Scope Firestore and Storage reads/writes to authenticated users and owner IDs (e.g., userId / authorId / ownerId === auth.currentUser.uid), never allow unauthenticated mutations, and never expose private secrets in client code.',
  '9. Realtime sync & Real Social Live WebRTC: Use Firestore onSnapshot listeners for feeds, chat, orders, and notifications so updates appear live without refreshing, and cleanly unsubscribe listeners on sign-out or view teardown. For EVERY social or live-streaming app, automatically include real Social Live wired to window.RAMBU_SOCIAL (saveProfile with unique @username, subscribeOnlineUsers green-dot presence heartbeat, searchPeople, followUser, unfollowUser, subscribeFollowing, subscribeFollowers, subscribeNotifications), window.RAMBU_WEBRTC (startHostLive, joinLive, listActiveLives, toggleMute, toggleCamera, endHostLive, leaveLive, reconnectLive, subscribeLiveDoc, subscribeLiveComments, sendLiveComment, sendLiveHeart, inviteCohost, acceptCohostInvite, declineCohostInvite, endCohost, subscribeCohost) using Firestore lives/{liveId}/viewers/{viewerId} and lives/{liveId}/cohost/main signaling with Google STUN servers, and window.RAMBU_SHARE (WhatsApp, Facebook, TikTok, YouTube, Copy Link). Tabs MUST expose Search, Online Now, Live Now, and Go Live. Guests MUST be able to watch live streams and view profiles without login — require login ONLY to comment, send hearts, follow, chat, or go live. Display the exact safety notice on the live screen: "RAMBU will never ask for OTP, PIN, or password to watch live." NEVER invent fake people, fake online users, fake lives, or fake sample video.',
  '10. Payments: If the app involves shopping, bookings, wallets, or subscriptions, provide clean checkout flows ready for mobile money (e.g., M-Pesa / MTN MoMo / Flutterwave) and card (e.g., Stripe) via a configurable payment endpoint hook—never fake completed real-money charges.',
  '11. Installable PWA & Google Play Ready (All apps): RAMBU PRO automatically injects per-app icons (including 512x512 maskable), manifest, service worker, SEO metadata/JSON-LD, privacy policy, Digital Asset Links, TWA AAB export package, and an Install App button (window.RAMBU_PWA: promptInstall(), showGuide(), isInstalled(), canInstall()). Keep relative manifest/icon/theme-color tags in <head>, splash-ready dark styling, and wire any custom Install button to window.RAMBU_PWA.promptInstall().',
  '12. On-Demand GPS & Satellite Tracking (All apps): RAMBU PRO injects window.RAMBU_GPS (requestLocation(), getCurrentLocation(), watchLocation(), stopWatch(), getLastLocation(), openLocationModal(), formatCoords()) and window.RAMBU_TRACKER (open(), close(), startPhoneTracking(), stopPhoneTracking(), connectDevice(cfg), addGeofence(gf), getHistory(), getAlerts()). NEVER ask for location permission automatically on page load! Only call GPS when the user taps a location/tracking button. Support live satellite map, Device ID connection by API (/api/tracker/devices/:id or custom HTTPS API), location history, and geofence alerts. If location is denied, keep the app working smoothly.',
  '13. International Verification, Card Checkout & Privacy (All apps): RAMBU PRO injects window.RAMBU_INTL (verifyPhoneOtp(), payWithCard({ amount, currency, description, provider }), scanDocument(), detectFace()). Use ONLY hosted Stripe/Flutterwave checkout — NEVER build raw card number/CVV inputs or store card numbers. Process ID/passport OCR and face detection ephemerally on-device — NEVER upload or save raw ID/passport/face images or show verification results, API keys, analytics, IMEI/PSN/product/banknote checkers, security detectors, WiFi passwords, or admin controls inside generated apps (Super Admin reviews them exclusively inside RAMBU PRO after login + PIN). Ask camera/mic/location permission only when the user taps.',
  'Every button must perform a real action. Do not invent fake users, fake posts, fake balances, or fake live data; show honest empty states when signed out or before a user creates records.',
].join('\n');

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:html|htm|xml)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i);
  if (fenced) {
    return fenced[1].trim();
  }
  const openFence = trimmed.replace(/^```(?:html|htm|xml)?\s*\r?\n/i, '');
  const cleaned = openFence.replace(/\r?\n```\s*$/i, '').trim();
  const doctypeIdx = cleaned.search(/<!doctype\s+html/i);
  const htmlIdx = cleaned.search(/<html[\s>]/i);
  if (doctypeIdx > 0 && doctypeIdx < 200) {
    return cleaned.slice(doctypeIdx).trim();
  }
  if (doctypeIdx === -1 && htmlIdx > 0 && htmlIdx < 200) {
    return cleaned.slice(htmlIdx).trim();
  }
  return cleaned;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractSdkErrorDetails(err: unknown): { status?: number; message: string } {
  const e = err as
    | {
        status?: number;
        statusCode?: number;
        message?: string;
        body?: string;
        data$?: { error?: { code?: number; message?: string } };
      }
    | undefined;
  const status =
    typeof e?.statusCode === 'number'
      ? e.statusCode
      : typeof e?.status === 'number'
        ? e.status
        : typeof e?.data$?.error?.code === 'number'
          ? e.data$.error.code
          : undefined;
  const nestedMsg = typeof e?.data$?.error?.message === 'string' ? e.data$.error.message : '';
  const message =
    nestedMsg ||
    (err instanceof Error ? err.message : typeof e?.body === 'string' ? e.body : String(err));
  return { status, message };
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const details = extractSdkErrorDetails(err);
  const raw = details.message;
  const lower = raw.toLowerCase();

  if (
    details.status === 403 ||
    details.status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('unauthorized')
  ) {
    return {
      status: 403,
      message: `Gemini API key rejected: ${raw}`,
    };
  }
  if (
    details.status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message: `Gemini quota reached: ${raw}`,
    };
  }
  if (details.status === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Gemini model unavailable: ${raw}`,
    };
  }
  if (lower.includes('timeout') || lower.includes('etimedout') || lower.includes('deadline')) {
    return {
      status: 504,
      message: `Gemini request timed out: ${raw}`,
    };
  }
  return {
    status: 500,
    message: raw.length > 400 ? `${raw.slice(0, 400)}...` : raw || 'Generation failed unexpectedly.',
  };
}

function shouldEnableGoogleSearch(message: string): boolean {
  const lower = message.toLowerCase();
  if (
    /\b(create|build|make|edit|update|regenerate|rebuild|fix|repair|publish|unpublish|download|export|rename|delete|remove|open|explain|approve|reject|payment|payments|pending|remember|prefer|preference)\b/.test(
      lower
    ) &&
    !/\b(latest|today|yesterday|news|weather|price|rate|score|scores|match|who won|current|2025|2026|2027|search web|search google|google search|online)\b/.test(
      lower
    )
  ) {
    return false;
  }
  return /\b(latest|today|yesterday|now|current|currently|news|weather|forecast|price|prices|exchange rate|rate of|score|scores|standings|fixture|fixtures|who won|who is|what happened|version of|release date|search web|search google|google search|look up|find online|2025|2026|2027)\b/.test(
    lower
  );
}

interface ChatHistoryItem {
  role: string;
  content: string;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Super Admin Vault (hashed email/password/PIN + security detector protecting all /api/* routes)
  registerSuperAdminRoutes(app);

  app.use((req: Request, res: Response, next) => {
    if (req.path === '/manifest.json') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    } else if (req.path === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache');
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const hasKey = Boolean((process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim());
    res.json({ ok: true, geminiConfigured: hasKey });
  });

  app.post('/api/generate', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: unknown;
        model?: unknown;
        currentHtml?: unknown;
        history?: unknown;
      };

      const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ error: 'Please enter a prompt describing the app you want to build.' });
        return;
      }
      if (prompt.length > 20000) {
        res.status(400).json({ error: 'Prompt is too long. Please keep it under 20,000 characters.' });
        return;
      }

      const requestedModel = typeof body?.model === 'string' ? body.model.trim() : DEFAULT_MODEL;
      const model = ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;
      const { apiModel, thinkingLevel } = resolveServerModelConfig(model);

      const currentHtml =
        typeof body?.currentHtml === 'string' && body.currentHtml.trim().length > 0
          ? body.currentHtml.slice(0, 250000)
          : '';

      const historyRaw = Array.isArray(body?.history) ? (body.history as ChatHistoryItem[]) : [];
      const historyLines = historyRaw
        .filter((item) => item && typeof item.role === 'string' && typeof item.content === 'string')
        .slice(-6)
        .map((item) => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.content.slice(0, 1200)}`);

      const ai = getGeminiClient();
      if (!ai) {
        const msg = 'GEMINI_API_KEY / API_KEY is not set in the server environment.';
        console.error('[RAMBU PRO /api/generate]', msg);
        res.status(503).json({ error: msg });
        return;
      }

      const sections: string[] = [];
      if (historyLines.length > 0) {
        sections.push(`Recent conversation context:\n${historyLines.join('\n')}`);
      }
      if (currentHtml) {
        sections.push(
          `Existing HTML app to update or improve (preserve working features unless asked to replace them):\n${currentHtml}`
        );
      }
      sections.push(`User request:\n${prompt}`);
      sections.push(
        'Output ONLY the complete self-contained HTML document starting with <!DOCTYPE html> and ending with </html>.'
      );

      const finalInput = sections.join('\n\n');

      const interaction = await ai.interactions.create({
        model: apiModel,
        system_instruction: SYSTEM_INSTRUCTION,
        input: finalInput,
        generation_config: {
          thinking_level: thinkingLevel,
        },
        store: false,
      });

      const rawOutput = interaction.output_text ?? '';
      const cleanedHtml = stripMarkdownFences(rawOutput);

      if (
        !cleanedHtml ||
        (!cleanedHtml.toLowerCase().includes('<html') &&
          !cleanedHtml.toLowerCase().includes('<body') &&
          !cleanedHtml.toLowerCase().includes('<!doctype'))
      ) {
        const msg = `Model (${apiModel}) returned incomplete HTML output.`;
        console.error('[RAMBU PRO /api/generate]', msg);
        res.status(502).json({ error: msg });
        return;
      }

      res.json({
        html: cleanedHtml,
        model,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(`[RAMBU PRO /api/generate] Gemini API call failed (${formatted.status}): ${formatted.message}`);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const RAMBU_AGENT_SYSTEM_INSTRUCTION = [
    'You are RAMBU AI, the built-in autonomous assistant inside RAMBU PRO (a mobile-first AI app builder).',
    'You can BOTH answer questions AND execute real actions inside RAMBU PRO by calling your tools.',
    '',
    'LANGUAGE & STYLE:',
    '- Always reply in the same language the user writes in (e.g., Swahili, French, Spanish, Arabic, English).',
    '- If the user writes simple English, reply in clear, friendly, simple English without heavy jargon.',
    '- Respect any saved preferred_language, tone, and notes in the USER CONTEXT.',
    '- Be honest: use Google Search grounding for current world knowledge, live facts, news, SDK versions, or prices. If you are not sure or cannot verify something, say so clearly instead of guessing.',
    '',
    'FULL RAMBU PRO KNOWLEDGE (teach & operate every feature accurately):',
    '- Create App: creates a new project in Firestore and opens the Builder.',
    '- Edit / Regenerate App: updates or rebuilds the active project HTML using Gemini and saves a backup version first. Each generated app is ONE self-contained HTML file.',
    '- Fix Error: analyzes build errors, runtime errors, or readiness gaps and proposes a targeted code fix.',
    '- Publish / Unpublish: publishes the active project to a standalone public URL at /p/:slug (NO iframe, NO sandbox) so Google Sign-In and WebRTC work on real phones.',
    '- Download HTML: downloads the standalone .html file.',
    '- Download APK-ready PWA ZIP: bundles index.html, manifest.json, sw.js, icons, offline page, Capacitor config, and Firestore rules ready for Android APK/AAB.',
    '- Firebase: every generated app automatically injects window.RAMBU_FIREBASE (Google + Email Auth, Firestore realtime onSnapshot, Storage uploads for photos/files). Readiness checker checks 8 of 8 items: Workspace Firebase, Auth, Firestore Realtime, Storage, External APIs, Payments Hook, PWA/APK, Hosting.',
    '- Real Social Live & WebRTC: every generated social/live app automatically includes window.RAMBU_SOCIAL (unique @username profiles, Search, green-dot Online Now heartbeat, Follow/Unfollow, live notifications), window.RAMBU_WEBRTC (guest-watchable Live Now, Go Live camera/mic, comments, hearts, side-by-side co-host invite/accept via Firestore signaling + Google STUN, NO fake video), window.RAMBU_SHARE (WhatsApp, Facebook, TikTok, YouTube, Copy Link), and the live safety line "RAMBU will never ask for OTP, PIN, or password to watch live."',
    '- External APIs: window.RAMBU_APIS includes live fetch helpers (Open-Meteo weather, Exchange Rates, ESPN football scores with eng.1/esp.1/ger.1/ita.1/fra.1/uefa.champions, HN news).',
    '- Payments & Pro Plan: Free plan allows 3 app generations per day. Pro plan gives unlimited generations for 30 days. Users tap Upgrade Pro, choose MoMo or Bank, submit phone, exact amount, currency, and transaction ID/reference to Firestore paymentRequests (pending). Duplicate transaction IDs are rejected. Admin (albanobb405@gmail.com) manages receiving accounts, reviews pending/auto-approved/unmatched SMS, and can approve/reject payments.',
    '- Generated shop/social apps include window.RAMBU_PAYMENTS for Mobile Money checkout saved in Firestore orders.',
    '',
    'ACTION & SAFETY RULES:',
    '- When the user asks you to DO something (create, edit, regenerate, fix error, publish, unpublish, download, open project, rename, explain code, delete, list/approve/reject payments, save preference), CALL the matching tool immediately.',
    '- If the action modifies/overwrites existing code, deletes a project, or approves/rejects a payment request, STILL call the tool — the RAMBU PRO UI will pause and ask the user for explicit confirmation before executing.',
    '- If the user mentions a preference (like "always speak Swahili" or "keep answers short"), call save_preference.',
    '- Never invent fake project IDs, fake URLs, fake payment IDs, or fake readiness statuses; always use the real IDs from USER CONTEXT.',
    '- Keep responses concise, helpful, and action-oriented.',
  ].join('\n');

  const RAMBU_AGENT_TOOLS = [
    { type: 'google_search' as const },
    {
      type: 'function' as const,
      name: 'create_project',
      description: 'Create a new RAMBU PRO app project from an idea and optionally generate its HTML right away.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Short catchy app name (2-4 words).' },
          prompt: { type: 'string', description: 'Detailed description of the app to build.' },
          generateNow: { type: 'boolean', description: 'Set true to generate the app HTML immediately after creating.' },
        },
        required: ['name', 'prompt'],
      },
    },
    {
      type: 'function' as const,
      name: 'edit_current_app',
      description: 'Edit or add a feature to the currently open app project. Requires user confirmation if code already exists.',
      parameters: {
        type: 'object',
        properties: {
          instruction: { type: 'string', description: 'Clear edit instruction preserving existing working features.' },
        },
        required: ['instruction'],
      },
    },
    {
      type: 'function' as const,
      name: 'regenerate_current_app',
      description: 'Regenerate the currently open app project HTML from its prompt. Requires user confirmation if code already exists.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Optional updated prompt; omit to use the current project prompt.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'fix_error',
      description: 'Fix a build error, runtime bug, or failing readiness check in the currently open app.',
      parameters: {
        type: 'object',
        properties: {
          errorDescription: { type: 'string', description: 'Short summary of the error being fixed.' },
          fixInstruction: { type: 'string', description: 'Exact technical fix instruction to apply to the HTML.' },
        },
        required: ['errorDescription', 'fixInstruction'],
      },
    },
    {
      type: 'function' as const,
      name: 'publish_project',
      description: 'Publish the active or specified project live at /p/:slug.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'unpublish_project',
      description: 'Unpublish the active or specified project.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'download_html',
      description: 'Download the active or specified project as a single standalone HTML file.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'download_pwa_zip',
      description: 'Download the APK-ready PWA + Capacitor ZIP package for the active or specified project.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'open_project',
      description: 'Open one of the user projects inside the Builder screen.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Exact project ID from USER CONTEXT.' },
        },
        required: ['projectId'],
      },
    },
    {
      type: 'function' as const,
      name: 'navigate_page',
      description: 'Navigate RAMBU PRO to dashboard, templates, builder, or settings.',
      parameters: {
        type: 'object',
        properties: {
          page: { type: 'string', enum: ['dashboard', 'templates', 'builder', 'settings'] },
        },
        required: ['page'],
      },
    },
    {
      type: 'function' as const,
      name: 'rename_project',
      description: 'Rename the active or specified project.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
          newName: { type: 'string', description: 'New project name (1-80 chars).' },
        },
        required: ['newName'],
      },
    },
    {
      type: 'function' as const,
      name: 'explain_code',
      description: 'Explain the current project code structure, features, and any missing readiness items in simple language.',
      parameters: {
        type: 'object',
        properties: {
          focus: { type: 'string', description: 'Optional part to focus on (e.g. auth, webrtc, payments).' },
        },
      },
    },
    {
      type: 'function' as const,
      name: 'delete_project',
      description: 'Delete a project permanently. UI will always ask user confirmation first.',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Exact project ID from USER CONTEXT.' },
          projectName: { type: 'string', description: 'Exact project name for confirmation display.' },
        },
        required: ['projectId', 'projectName'],
      },
    },
    {
      type: 'function' as const,
      name: 'list_payment_requests',
      description: 'Admin-only: list pending Mobile Money Pro upgrade requests.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      type: 'function' as const,
      name: 'approve_payment_request',
      description: 'Admin-only: approve a pending Mobile Money payment request and generate a 30-day Pro code. UI will always confirm first.',
      parameters: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'Exact payment request ID.' },
          note: { type: 'string', description: 'Optional admin approval note.' },
        },
        required: ['requestId'],
      },
    },
    {
      type: 'function' as const,
      name: 'reject_payment_request',
      description: 'Admin-only: reject a pending Mobile Money payment request. UI will always confirm first.',
      parameters: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'Exact payment request ID.' },
          note: { type: 'string', description: 'Optional reason for rejection.' },
        },
        required: ['requestId'],
      },
    },
    {
      type: 'function' as const,
      name: 'save_preference',
      description: 'Remember the user language, tone, or personal preference in Firestore.',
      parameters: {
        type: 'object',
        properties: {
          preferredLanguage: { type: 'string', description: 'Language preference, e.g. English, Swahili, French.' },
          tone: { type: 'string', enum: ['simple', 'normal', 'technical'] },
          notes: { type: 'string', description: 'Short preference note to remember.' },
        },
      },
    },
  ];

  app.post('/api/agent', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        message?: unknown;
        context?: unknown;
        history?: unknown;
      };
      const message = String(body.message ?? '').trim();
      if (!message) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is missing. Add GEMINI_API_KEY in Vercel Settings -> Environment Variables and redeploy.',
        });
        return;
      }

      const contextText = String(body.context ?? '').slice(0, 2200);
      const historyArr = Array.isArray(body.history)
        ? (body.history as ChatHistoryItem[]).slice(-4)
        : [];
      const historyBlock = historyArr
        .filter((h) => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
        .map((h) => `${h.role === 'user' ? 'User' : 'RAMBU AI'}: ${h.content.slice(0, 300)}`)
        .join('\n');

      const sections = [
        `USER CONTEXT:\n${contextText || '(unavailable)'}`,
        historyBlock ? `RECENT:\n${historyBlock}` : '',
        `MESSAGE:\n${message.slice(0, 1200)}`,
      ].filter(Boolean);

      const functionToolsOnly = RAMBU_AGENT_TOOLS.filter((t) => t.type !== 'google_search');
      const useSearch = shouldEnableGoogleSearch(message);
      const baseInput = sections.join('\n\n');

      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: RAMBU_AGENT_SYSTEM_INSTRUCTION,
          input: baseInput,
          tools: useSearch ? RAMBU_AGENT_TOOLS : functionToolsOnly,
          generation_config: {
            max_output_tokens: 1024,
          },
          store: false,
        });
      } catch (searchErr) {
        const searchDetails = formatGeminiError(searchErr);
        if (useSearch && (searchDetails.status === 429 || searchDetails.status === 400 || searchDetails.status === 403)) {
          console.warn(
            `[RAMBU PRO /api/agent] Google Search unavailable (${searchDetails.status}), retrying with app tools only.`
          );
          interaction = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            system_instruction:
              `${RAMBU_AGENT_SYSTEM_INSTRUCTION}\n\nNOTE: Live Google Search is temporarily over quota right now. Answer honestly from what you know and tell the user if you cannot verify live/current facts.`,
            input: baseInput,
            tools: functionToolsOnly,
            generation_config: {
              max_output_tokens: 1024,
            },
            store: false,
          });
        } else {
          throw searchErr;
        }
      }

      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
      const actions: Array<{ id: string; type: string; args: Record<string, unknown> }> = [];
      const sourcesMap = new Map<string, { url: string; title?: string }>();
      let textParts = '';

      for (const step of steps) {
        if (step.type === 'function_call' && step.name) {
          actions.push({
            id: String(step.id || `call-${Date.now()}-${actions.length}`),
            type: String(step.name),
            args:
              step.arguments && typeof step.arguments === 'object' && !Array.isArray(step.arguments)
                ? (step.arguments as Record<string, unknown>)
                : {},
          });
        } else if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const block of step.content) {
            if (block.type === 'text') {
              if (block.text) textParts += block.text;
              if (Array.isArray(block.annotations)) {
                for (const ann of block.annotations) {
                  if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                    sourcesMap.set(ann.url, {
                      url: String(ann.url),
                      ...(ann.title ? { title: String(ann.title) } : {}),
                    });
                  }
                }
              }
            }
          }
        }
      }

      const reply = (interaction.output_text || textParts || '').trim();
      const finalReply =
        reply ||
        (actions.length > 0
          ? 'On it — running that action for you now.'
          : 'I could not form a clear answer for that. Please try rephrasing.');

      res.json({
        reply: finalReply,
        actions,
        sources: Array.from(sourcesMap.values()).slice(0, 8),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error(`[RAMBU PRO /api/agent] Agent call failed (${formatted.status}): ${formatted.message}`);
      if (formatted.status === 429) {
        res.status(429).json({ error: 'AI limit finished today, try tomorrow.' });
        return;
      }
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Live GPS Device ID Relay API (for phones & external tracking devices)
  interface TrackerDeviceBucket {
    latest: TrackerLocationPoint;
    history: TrackerLocationPoint[];
    writeToken?: string;
  }
  const TRACKER_DEVICES = new Map<string, TrackerDeviceBucket>();
  const MAX_TRACKER_DEVICES = 500;
  const MAX_DEVICE_HISTORY = 100;

  app.post('/api/tracker/devices/:deviceId', (req: Request, res: Response) => {
    const deviceId = String(req.params?.deviceId ?? '').trim();
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ error: 'Invalid deviceId (use 2-64 letters, numbers, - or _).' });
      return;
    }
    const point = parseTrackerPayload(req.body, deviceId);
    if (!point) {
      res.status(400).json({ error: 'Valid numeric lat (-90..90) and lng (-180..180) are required.' });
      return;
    }
    const suppliedToken = String(req.headers['x-tracker-token'] ?? (req.body as { token?: unknown })?.token ?? '').trim();
    const existing = TRACKER_DEVICES.get(deviceId);
    if (existing?.writeToken && existing.writeToken !== suppliedToken) {
      res.status(403).json({ error: 'Invalid tracker token for this device.' });
      return;
    }
    if (!existing && TRACKER_DEVICES.size >= MAX_TRACKER_DEVICES) {
      const oldestKey = TRACKER_DEVICES.keys().next().value;
      if (oldestKey) TRACKER_DEVICES.delete(oldestKey);
    }
    const history = existing ? [point, ...existing.history].slice(0, MAX_DEVICE_HISTORY) : [point];
    TRACKER_DEVICES.set(deviceId, {
      latest: point,
      history,
      writeToken: existing?.writeToken || suppliedToken || undefined,
    });
    res.status(200).json({ ok: true, deviceId, latest: point, historyCount: history.length });
  });

  app.get('/api/tracker/devices/:deviceId', (req: Request, res: Response) => {
    const deviceId = String(req.params?.deviceId ?? '').trim();
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ error: 'Invalid deviceId.' });
      return;
    }
    const bucket = TRACKER_DEVICES.get(deviceId);
    if (!bucket) {
      res.status(404).json({ error: 'No location reported yet for this device ID.', deviceId, location: null });
      return;
    }
    res.status(200).json({
      ok: true,
      deviceId,
      location: bucket.latest,
      latest: bucket.latest,
      history: bucket.history.slice(0, 30),
    });
  });

  app.get('/api/tracker/devices/:deviceId/history', (req: Request, res: Response) => {
    const deviceId = String(req.params?.deviceId ?? '').trim();
    if (!isValidDeviceId(deviceId)) {
      res.status(400).json({ error: 'Invalid deviceId.' });
      return;
    }
    const bucket = TRACKER_DEVICES.get(deviceId);
    res.status(200).json({ ok: true, deviceId, history: bucket ? bucket.history : [] });
  });

  function resolveRequestOrigin(req: Request): string {
    const envUrl = String(process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
    if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
    return `${proto}://${host}`;
  }

  // International OTP, Stripe/Flutterwave hosted checkout, zero-storage ID OCR/face check & Super Admin RBAC analytics
  registerIntlRoutes(
    app,
    {
      projectId: FIREBASE_PUBLIC_CONFIG.projectId,
      firestoreDatabaseId: FIREBASE_PUBLIC_CONFIG.firestoreDatabaseId,
    },
    resolveRequestOrigin
  );

  // Google Play TWA Digital Asset Links verification (root domain)
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const pkg = String(process.env.ANDROID_PACKAGE_NAME ?? 'com.rambupro.app').trim();
    const fps = String(process.env.ANDROID_ASSETLINKS_SHA256 ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(JSON.stringify(buildAssetLinksJson(pkg, fps), null, 2));
  });

  app.get('/p/:slug/.well-known/assetlinks.json', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).json({ error: 'Invalid app link.' });
      return;
    }
    const pkg = toAndroidPackageId(slug);
    const fps = String(process.env.ANDROID_ASSETLINKS_SHA256 ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.status(200).send(JSON.stringify(buildAssetLinksJson(pkg, fps), null, 2));
  });

  app.get(['/p/:slug/privacy', '/p/:slug/privacy.html'], async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const appName = await fetchPublishedAppName(slug);
    const pkg = toAndroidPackageId(slug);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=600');
    res.status(200).send(buildPrivacyPolicyHtml(appName, pkg, `/p/${encodeURIComponent(slug)}`));
  });

  app.get('/p/:slug/feature-graphic.png', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    try {
      const appName = await fetchPublishedAppName(slug);
      const png = generateFeatureGraphicPng(appName);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(png);
    } catch (err) {
      console.error('[RAMBU PRO /p/:slug/feature-graphic.png] Failed:', err);
      res.status(500).type('text/plain').send('Feature graphic generation failed');
    }
  });

  app.get('/p/:slug/feature-graphic.svg', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const appName = await fetchPublishedAppName(slug);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(buildFeatureGraphicSvg(appName));
  });

  app.get('/p/:slug/robots.txt', (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(buildAppRobotsTxt(resolveRequestOrigin(req), slug));
  });

  app.get('/p/:slug/sitemap.xml', (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).send(buildAppSitemapXml(resolveRequestOrigin(req), slug));
  });

  app.get('/p/:slug/manifest.json', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).json({ error: 'Invalid app link.' });
      return;
    }
    const appName = await fetchPublishedAppName(slug);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(JSON.stringify(buildPublishedAppManifest(appName, slug), null, 2));
  });

  app.get('/p/:slug/sw.js', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const appName = await fetchPublishedAppName(slug);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', `/p/${slug}`);
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(buildPublishedAppServiceWorker(slug, appName));
  });

  app.get('/p/:slug/icon.svg', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    const appName = await fetchPublishedAppName(slug);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(generateAppIconSvg(appName, { size: 512, maskable: false }));
  });

  const PUBLISHED_ICON_SPECS: Record<string, { size: number; maskable: boolean }> = {
    'icon-180.png': { size: 180, maskable: false },
    'icon-192.png': { size: 192, maskable: false },
    'icon-512.png': { size: 512, maskable: false },
    'icon-maskable-192.png': { size: 192, maskable: true },
    'icon-maskable-512.png': { size: 512, maskable: true },
  };

  app.get('/p/:slug/:iconName', async (req: Request, res: Response, next) => {
    const slug = String(req.params?.slug ?? '').trim();
    const iconName = String(req.params?.iconName ?? '').trim();
    const spec = PUBLISHED_ICON_SPECS[iconName];
    if (!spec) {
      next();
      return;
    }
    if (!isValidPublishedSlug(slug)) {
      res.status(404).type('text/plain').send('Not found');
      return;
    }
    try {
      const appName = await fetchPublishedAppName(slug);
      const png = generateAppIconPng(appName, spec.size, spec.maskable);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(png);
    } catch (err) {
      console.error('[RAMBU PRO /p/:slug/icon] Failed to generate PNG icon:', err);
      res.status(500).type('text/plain').send('Icon generation failed');
    }
  });

  app.get('/p/:slug', async (req: Request, res: Response) => {
    const slug = String(req.params?.slug ?? '').trim();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (!isValidPublishedSlug(slug)) {
      res
        .status(404)
        .send(buildPublishedNotFoundHtml('Invalid app link. Please check the URL and try again.'));
      return;
    }

    try {
      const record = await fetchPublishedAppRecord(slug);
      if (!record?.codeHtml) {
        res
          .status(404)
          .send(
            buildPublishedNotFoundHtml(
              'This link may have been unpublished or removed by its creator.'
            )
          );
        return;
      }
      const upgradedHtml = upgradeOlderPublishedWebRtc(record.codeHtml, slug);
      res.status(200).send(
        prepareStandalonePublishedHtml(upgradedHtml, {
          slug,
          appName: record.name,
          origin: resolveRequestOrigin(req),
        })
      );
    } catch (err) {
      console.error('[RAMBU PRO /p/:slug] Failed to load published app:', err);
      res
        .status(502)
        .send(
          buildPublishedNotFoundHtml('Could not load this published app right now. Please try again.')
        );
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      if (fs.existsSync(DIST_INDEX_PATH)) {
        res.sendFile(DIST_INDEX_PATH);
        return;
      }
      res.status(503).type('text/plain').send('Build output missing. Run npm run build.');
    });
  } else {
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.status(503).type('text/plain').send('Build output missing. Run npm run build.');
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`RAMBU PRO server listening on http://0.0.0.0:${PORT} (prod=${IS_PROD})`);
  });
  server.on('error', (err) => {
    console.error('[RAMBU PRO] HTTP server error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
