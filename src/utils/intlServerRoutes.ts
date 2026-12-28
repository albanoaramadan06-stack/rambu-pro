import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  SUPER_ADMIN_EMAIL,
  containsRawCardNumber,
  containsRawImagePayload,
  hasAdminPermission,
  isSuperAdminIdentity,
  isValidE164Phone,
  isValidOtpCode,
  isValidVerificationStatus,
  isValidVerificationType,
  maskPhoneNumber,
  normalizeAnalyticsDevice,
  normalizeE164Phone,
  normalizeOtpCode,
  sanitizeActivitySummary,
  type AdminPermissionKey,
  type AdminRoleName,
  type AdminRoleRecord,
  type AdminRoleStatus,
  type VerificationStatus,
  type VerificationType,
} from './appIntlSecurity.ts';

export interface IntlServerConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  rawToken: string;
}

interface JwkCacheEntry {
  keys: Record<string, crypto.KeyObject>;
  expiresAt: number;
}

interface AnalyticsVisit {
  sessionHash: string;
  appSlug: string;
  country: string;
  city: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  path: string;
  firstSeenAt: number;
  lastSeenAt: number;
}

interface StoredVerification {
  id: string;
  appSlug: string;
  userId: string;
  userEmailMasked: string;
  type: VerificationType;
  status: VerificationStatus;
  maskedValue: string;
  country: string;
  confidence: number;
  summary: Record<string, string | number | boolean>;
  reviewedBy: string;
  reviewNote: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredActivityEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  summary: string;
  createdAt: number;
}

const JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const LIVE_WINDOW_MS = 5 * 60 * 1000;
const MAX_ANALYTICS_SESSIONS = 2000;
const MAX_VERIFICATIONS = 500;
const MAX_ACTIVITY_LOGS = 300;
const OTP_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const OTP_MAX_PER_WINDOW = 5;

let jwkCache: JwkCacheEntry = { keys: {}, expiresAt: 0 };
const ANALYTICS_SESSIONS = new Map<string, AnalyticsVisit>();
const VERIFICATIONS = new Map<string, StoredVerification>();
const ACTIVITY_LOGS: StoredActivityEntry[] = [];
const OTP_RATE_LIMIT = new Map<string, number[]>();

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function maskEmail(email: string): string {
  const clean = String(email ?? '').trim();
  const at = clean.indexOf('@');
  if (at <= 1) return '***';
  return `${clean.slice(0, 2)}***${clean.slice(at)}`;
}

function recordActivity(entry: {
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  summary: string;
}): void {
  ACTIVITY_LOGS.unshift({
    id: `act_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    actorUid: entry.actorUid.slice(0, 128),
    actorEmail: entry.actorEmail.slice(0, 120),
    action: entry.action.slice(0, 64),
    target: entry.target.slice(0, 128),
    summary: sanitizeActivitySummary(entry.summary),
    createdAt: Date.now(),
  });
  if (ACTIVITY_LOGS.length > MAX_ACTIVITY_LOGS) {
    ACTIVITY_LOGS.length = MAX_ACTIVITY_LOGS;
  }
}

async function getGoogleSecureTokenKeys(): Promise<Record<string, crypto.KeyObject>> {
  const now = Date.now();
  if (jwkCache.expiresAt > now && Object.keys(jwkCache.keys).length > 0) {
    return jwkCache.keys;
  }
  const res = await fetch(JWK_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (HTTP ${res.status})`);
  }
  const data = (await res.json()) as {
    keys?: Array<{ kid?: string; kty?: string; n?: string; e?: string; alg?: string }>;
  };
  const nextKeys: Record<string, crypto.KeyObject> = {};
  for (const jwk of data.keys ?? []) {
    if (jwk.kid && jwk.kty === 'RSA' && jwk.n && jwk.e) {
      try {
        nextKeys[jwk.kid] = crypto.createPublicKey({
          key: { kty: 'RSA', n: jwk.n, e: jwk.e },
          format: 'jwk',
        });
      } catch {
        // Skip malformed key
      }
    }
  }
  const cacheControl = String(res.headers.get('cache-control') ?? '');
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Math.min(3600, Number(maxAgeMatch[1]))) * 1000 : 300_000;
  jwkCache = { keys: nextKeys, expiresAt: now + ttlMs };
  return nextKeys;
}

export async function verifyFirebaseBearerToken(
  req: Request,
  projectId: string
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = String(req.headers.authorization ?? '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (payload.aud !== projectId) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 120) return null;

    const keys = await getGoogleSecureTokenKeys();
    const pubKey = keys[header.kid];
    if (!pubKey) return null;

    const signed = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
    const sig = base64UrlDecode(parts[2]);
    const valid = crypto.verify('RSA-SHA256', signed, pubKey, sig);
    if (!valid) return null;

    return {
      uid: payload.sub,
      email: String(payload.email ?? '').trim().toLowerCase(),
      emailVerified: payload.email_verified === true,
      rawToken: token,
    };
  } catch {
    return null;
  }
}

function parseFirestoreString(val: unknown): string {
  return typeof val === 'object' && val !== null && 'stringValue' in val
    ? String((val as { stringValue: unknown }).stringValue ?? '')
    : '';
}

function parseFirestoreBool(val: unknown): boolean {
  return typeof val === 'object' && val !== null && 'booleanValue' in val
    ? Boolean((val as { booleanValue: unknown }).booleanValue)
    : false;
}

async function fetchAdminRoleFromFirestore(
  user: VerifiedFirebaseUser,
  cfg: IntlServerConfig
): Promise<AdminRoleRecord | null> {
  if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/adminRoles/${encodeURIComponent(
    user.uid
  )}`;
  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${user.rawToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as { fields?: Record<string, unknown> };
    const f = doc.fields;
    if (!f) return null;
    const roleRaw = parseFirestoreString(f.role) as AdminRoleName;
    const statusRaw = parseFirestoreString(f.status) as AdminRoleStatus;
    const permsField = f.permissions as { mapValue?: { fields?: Record<string, unknown> } } | undefined;
    const pf = permsField?.mapValue?.fields ?? {};
    const permissions: Partial<Record<AdminPermissionKey, boolean>> = {
      manage_payments: parseFirestoreBool(pf.manage_payments),
      view_verifications: parseFirestoreBool(pf.view_verifications),
      approve_verifications: parseFirestoreBool(pf.approve_verifications),
      view_analytics: parseFirestoreBool(pf.view_analytics),
      manage_otp: parseFirestoreBool(pf.manage_otp),
      manage_roles: false,
    };
    return {
      uid: user.uid,
      email: parseFirestoreString(f.email) || user.email,
      role: roleRaw || 'analyst',
      status: statusRaw || 'revoked',
      permissions,
    };
  } catch {
    return null;
  }
}

async function requireAdminPermission(
  req: Request,
  res: Response,
  cfg: IntlServerConfig,
  permission: AdminPermissionKey
): Promise<{ user: VerifiedFirebaseUser; isSuperAdmin: boolean } | null> {
  const user = await verifyFirebaseBearerToken(req, cfg.projectId);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  const superAdmin = isSuperAdminIdentity(user.email, user.emailVerified);
  if (superAdmin) {
    return { user, isSuperAdmin: true };
  }
  const roleDoc = await fetchAdminRoleFromFirestore(user, cfg);
  if (!hasAdminPermission(user.email, user.emailVerified, roleDoc, permission)) {
    res.status(403).json({ error: 'Access denied. Super Admin authorization required.' });
    return null;
  }
  return { user, isSuperAdmin: false };
}

function getProviderStatus() {
  const stripeConfigured = Boolean((process.env.STRIPE_SECRET_KEY ?? '').trim());
  const flutterwaveConfigured = Boolean((process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim());
  const otpConfigured = Boolean(
    (process.env.TWILIO_ACCOUNT_SID ?? '').trim() &&
      (process.env.TWILIO_AUTH_TOKEN ?? '').trim() &&
      (process.env.TWILIO_VERIFY_SERVICE_SID ?? '').trim()
  );
  return {
    stripeConfigured,
    flutterwaveConfigured,
    otpConfigured,
    superAdminEmailConfigured: SUPER_ADMIN_EMAIL,
    ocrMode: 'on-device-zero-storage',
    faceMode: 'camera-ephemeral-zero-storage',
  };
}

function checkOtpRateLimit(key: string): boolean {
  const now = Date.now();
  const hits = (OTP_RATE_LIMIT.get(key) ?? []).filter((ts) => now - ts < OTP_RATE_LIMIT_WINDOW_MS);
  if (hits.length >= OTP_MAX_PER_WINDOW) {
    OTP_RATE_LIMIT.set(key, hits);
    return false;
  }
  hits.push(now);
  OTP_RATE_LIMIT.set(key, hits);
  return true;
}

function resolveGeoFromHeaders(req: Request): { country: string; city: string } {
  const country = String(
    req.headers['x-appengine-country'] ||
      req.headers['x-vercel-ip-country'] ||
      req.headers['cf-ipcountry'] ||
      ''
  )
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 2);
  const cityRaw = String(
    req.headers['x-appengine-city'] ||
      req.headers['x-vercel-ip-city'] ||
      req.headers['cf-ipcity'] ||
      ''
  ).trim();
  let city = '';
  try {
    city = decodeURIComponent(cityRaw).replace(/[^\w\s-]/g, '').trim().slice(0, 60);
  } catch {
    city = cityRaw.replace(/[^\w\s-]/g, '').trim().slice(0, 60);
  }
  return {
    country: country && country !== 'ZZ' ? country : 'Unknown',
    city: city || 'Unknown',
  };
}

function countByKey(items: string[]): Array<{ label: string; count: number }> {
  const map = new Map<string, number>();
  for (const item of items) {
    const key = item || 'Unknown';
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);
}

export function registerIntlRoutes(
  app: Express,
  cfg: IntlServerConfig,
  resolveOrigin: (req: Request) => string
): void {
  // Public safe capability flags (NEVER leaks keys or secret values)
  app.get('/api/intl/status', (_req: Request, res: Response) => {
    const st = getProviderStatus();
    res.json({
      stripeConfigured: st.stripeConfigured,
      flutterwaveConfigured: st.flutterwaveConfigured,
      otpConfigured: st.otpConfigured,
      ocrMode: st.ocrMode,
      faceMode: st.faceMode,
    });
  });

  // SIM Phone OTP Send (Twilio Verify API — real provider only, zero fake codes)
  app.post('/api/intl/otp/send', async (req: Request, res: Response) => {
    if (containsRawCardNumber(req.body)) {
      res.status(400).json({ error: 'Rejected: never send card numbers to this endpoint.' });
      return;
    }
    const phone = normalizeE164Phone(String((req.body as { phone?: unknown })?.phone ?? ''));
    const appSlug = String((req.body as { appSlug?: unknown })?.appSlug ?? 'app').slice(0, 64);
    if (!isValidE164Phone(phone)) {
      res.status(400).json({ error: 'Enter a valid international phone number (e.g. +211912345678).' });
      return;
    }
    const sid = String(process.env.TWILIO_ACCOUNT_SID ?? '').trim();
    const token = String(process.env.TWILIO_AUTH_TOKEN ?? '').trim();
    const serviceSid = String(process.env.TWILIO_VERIFY_SERVICE_SID ?? '').trim();
    if (!sid || !token || !serviceSid) {
      res.status(503).json({
        error:
          'SIM OTP provider is not configured yet. Super Admin can add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID in server environment variables.',
      });
      return;
    }
    const limitKey = `${String(req.ip || 'ip')}:${phone}`;
    if (!checkOtpRateLimit(limitKey)) {
      res.status(429).json({ error: 'Too many OTP requests. Please wait 10 minutes.' });
      return;
    }
    try {
      const creds = Buffer.from(`${sid}:${token}`).toString('base64');
      const form = new URLSearchParams({ To: phone, Channel: 'sms' });
      const twRes = await fetch(
        `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/Verifications`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${creds}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      if (!twRes.ok) {
        res.status(502).json({ error: `SMS provider rejected request (HTTP ${twRes.status}).` });
        return;
      }
      recordActivity({
        actorUid: 'system_otp',
        actorEmail: 'guest',
        action: 'otp_sent',
        target: appSlug,
        summary: `OTP sent to ${maskPhoneNumber(phone)}`,
      });
      res.json({ ok: true, maskedPhone: maskPhoneNumber(phone) });
    } catch {
      res.status(502).json({ error: 'Could not reach SMS OTP provider.' });
    }
  });

  // SIM Phone OTP Verify (Twilio Verify Check API)
  app.post('/api/intl/otp/verify', async (req: Request, res: Response) => {
    const body = req.body as { phone?: unknown; code?: unknown; appSlug?: unknown };
    const phone = normalizeE164Phone(String(body?.phone ?? ''));
    const code = normalizeOtpCode(String(body?.code ?? ''));
    const appSlug = String(body?.appSlug ?? 'app').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'app';
    if (!isValidE164Phone(phone) || !isValidOtpCode(code)) {
      res.status(400).json({ error: 'Valid phone number and OTP code are required.' });
      return;
    }
    const sid = String(process.env.TWILIO_ACCOUNT_SID ?? '').trim();
    const token = String(process.env.TWILIO_AUTH_TOKEN ?? '').trim();
    const serviceSid = String(process.env.TWILIO_VERIFY_SERVICE_SID ?? '').trim();
    if (!sid || !token || !serviceSid) {
      res.status(503).json({ error: 'SIM OTP provider is not configured on the server.' });
      return;
    }
    try {
      const creds = Buffer.from(`${sid}:${token}`).toString('base64');
      const form = new URLSearchParams({ To: phone, Code: code });
      const twRes = await fetch(
        `https://verify.twilio.com/v2/Services/${encodeURIComponent(serviceSid)}/VerificationCheck`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${creds}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      const data = (await twRes.json().catch(() => ({}))) as { status?: string };
      const verified = twRes.ok && data.status === 'approved';
      if (!verified) {
        res.status(400).json({ verified: false, error: 'Invalid or expired OTP code.' });
        return;
      }
      const user = await verifyFirebaseBearerToken(req, cfg.projectId);
      const id = `ver_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const masked = maskPhoneNumber(phone);
      VERIFICATIONS.set(id, {
        id,
        appSlug,
        userId: user?.uid || 'guest',
        userEmailMasked: user?.email ? maskEmail(user.email) : 'guest',
        type: 'phone_otp',
        status: 'pending',
        maskedValue: masked,
        country: resolveGeoFromHeaders(req).country,
        confidence: 1,
        summary: { provider: 'twilio_verify', smsApproved: true },
        reviewedBy: '',
        reviewNote: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      res.json({ verified: true, maskedPhone: masked, id });
    } catch {
      res.status(502).json({ error: 'Could not verify OTP with provider.' });
    }
  });

  // International Card Checkout (Stripe Checkout OR Flutterwave Hosted Payment — NEVER touches card numbers!)
  app.post('/api/intl/payments/checkout', async (req: Request, res: Response) => {
    if (containsRawCardNumber(req.body)) {
      res.status(400).json({
        error: 'Card numbers and CVVs are strictly forbidden. Use Stripe or Flutterwave hosted checkout.',
      });
      return;
    }
    const body = req.body as {
      provider?: unknown;
      amount?: unknown;
      currency?: unknown;
      description?: unknown;
      appSlug?: unknown;
    };
    const provider = String(body?.provider ?? 'stripe').toLowerCase();
    if (provider !== 'stripe' && provider !== 'flutterwave') {
      res.status(400).json({ error: 'Provider must be stripe or flutterwave.' });
      return;
    }
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount < 0.5 || amount > 1_000_000) {
      res.status(400).json({ error: 'Enter a valid payment amount.' });
      return;
    }
    const currency = String(body?.currency ?? 'USD').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    if (currency.length !== 3) {
      res.status(400).json({ error: 'Valid 3-letter ISO currency code is required.' });
      return;
    }
    const description = String(body?.description ?? 'Payment').slice(0, 120);
    const appSlug = String(body?.appSlug ?? 'app').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'app';
    const origin = resolveOrigin(req);
    const returnUrl = `${origin}/p/${encodeURIComponent(appSlug)}`;

    if (provider === 'stripe') {
      const stripeKey = String(process.env.STRIPE_SECRET_KEY ?? '').trim();
      if (!stripeKey) {
        res.status(503).json({
          error:
            'Stripe is not configured yet. Super Admin can add STRIPE_SECRET_KEY in server environment variables.',
        });
        return;
      }
      try {
        const zeroDecimal = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
        const unitAmount = zeroDecimal.has(currency) ? Math.round(amount) : Math.round(amount * 100);
        const form = new URLSearchParams({
          mode: 'payment',
          success_url: `${returnUrl}?payment=success&provider=stripe`,
          cancel_url: `${returnUrl}?payment=cancelled&provider=stripe`,
          'line_items[0][quantity]': '1',
          'line_items[0][price_data][currency]': currency.toLowerCase(),
          'line_items[0][price_data][unit_amount]': String(unitAmount),
          'line_items[0][price_data][product_data][name]': description,
        });
        const sRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const sData = (await sRes.json().catch(() => ({}))) as { url?: string; id?: string; error?: { message?: string } };
        if (!sRes.ok || !sData.url) {
          res.status(502).json({ error: sData.error?.message || `Stripe error (HTTP ${sRes.status}).` });
          return;
        }
        recordActivity({
          actorUid: 'system_pay',
          actorEmail: 'guest',
          action: 'stripe_checkout_created',
          target: appSlug,
          summary: `Stripe session ${sData.id || ''} (${amount} ${currency})`,
        });
        res.json({ ok: true, provider: 'stripe', checkoutUrl: sData.url, reference: sData.id });
      } catch {
        res.status(502).json({ error: 'Could not reach Stripe API.' });
      }
      return;
    }

    const flwKey = String(process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim();
    if (!flwKey) {
      res.status(503).json({
        error:
          'Flutterwave is not configured yet. Super Admin can add FLUTTERWAVE_SECRET_KEY in server environment variables.',
      });
      return;
    }
    try {
      const txRef = `rambu_${appSlug}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const fRes = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${flwKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: txRef,
          amount,
          currency,
          redirect_url: `${returnUrl}?payment=complete&provider=flutterwave`,
          customer: { email: 'customer@checkout.local', name: description },
          customizations: { title: appSlug, description },
        }),
      });
      const fData = (await fRes.json().catch(() => ({}))) as {
        status?: string;
        message?: string;
        data?: { link?: string };
      };
      if (!fRes.ok || !fData.data?.link) {
        res.status(502).json({ error: fData.message || `Flutterwave error (HTTP ${fRes.status}).` });
        return;
      }
      recordActivity({
        actorUid: 'system_pay',
        actorEmail: 'guest',
        action: 'flutterwave_checkout_created',
        target: appSlug,
        summary: `Flutterwave ref ${txRef} (${amount} ${currency})`,
      });
      res.json({ ok: true, provider: 'flutterwave', checkoutUrl: fData.data.link, reference: txRef });
    } catch {
      res.status(502).json({ error: 'Could not reach Flutterwave API.' });
    }
  });

  // Metadata-only verification submission (blocks raw card numbers & raw ID/face images!)
  app.post('/api/intl/verifications', async (req: Request, res: Response) => {
    if (containsRawCardNumber(req.body)) {
      res.status(400).json({ error: 'Rejected: card numbers are not allowed here.' });
      return;
    }
    if (containsRawImagePayload(req.body)) {
      res.status(400).json({
        error: 'Rejected: raw ID/passport/face images must never be uploaded or stored. Send masked OCR/detection metadata only.',
      });
      return;
    }
    const body = req.body as {
      appSlug?: unknown;
      type?: unknown;
      maskedValue?: unknown;
      country?: unknown;
      confidence?: unknown;
      summary?: unknown;
    };
    const typeRaw = String(body?.type ?? '');
    if (!isValidVerificationType(typeRaw)) {
      res.status(400).json({ error: 'Invalid verification type.' });
      return;
    }
    const appSlug = String(body?.appSlug ?? 'app').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'app';
    const maskedValue = String(body?.maskedValue ?? '****').slice(0, 80);
    const country = String(body?.country ?? 'UNK').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'UNK';
    const confidence = Math.max(0, Math.min(1, Number(body?.confidence ?? 0) || 0));

    const safeSummary: Record<string, string | number | boolean> = {};
    if (body?.summary && typeof body.summary === 'object' && !Array.isArray(body.summary)) {
      for (const [k, v] of Object.entries(body.summary as Record<string, unknown>).slice(0, 10)) {
        const cleanKey = k.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32);
        if (!cleanKey) continue;
        if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
          safeSummary[cleanKey] = v;
        } else if (typeof v === 'string') {
          safeSummary[cleanKey] = v.slice(0, 80);
        }
      }
    }

    const user = await verifyFirebaseBearerToken(req, cfg.projectId);
    const id = `ver_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    if (VERIFICATIONS.size >= MAX_VERIFICATIONS) {
      const oldest = VERIFICATIONS.keys().next().value;
      if (oldest) VERIFICATIONS.delete(oldest);
    }
    VERIFICATIONS.set(id, {
      id,
      appSlug,
      userId: user?.uid || 'guest',
      userEmailMasked: user?.email ? maskEmail(user.email) : 'guest',
      type: typeRaw,
      status: 'pending',
      maskedValue,
      country,
      confidence,
      summary: safeSummary,
      reviewedBy: '',
      reviewNote: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    // Do NOT echo sensitive summary back to non-admin caller
    res.status(201).json({ ok: true, id, status: 'pending' });
  });

  // Privacy-safe analytics beacon (zero raw IP stored! Only counts real published /p/:slug visits)
  app.post('/api/intl/analytics/ping', (req: Request, res: Response) => {
    const body = req.body as { appSlug?: unknown; sessionId?: unknown; path?: unknown };
    const pathClean = String(body?.path ?? '').slice(0, 120);
    if (!/^\/p\/[a-z0-9-]+/i.test(pathClean)) {
      res.status(200).json({ ok: true, skipped: 'not_published' });
      return;
    }
    const appSlug = String(body?.appSlug ?? 'app').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'app';
    const sessionRaw = String(body?.sessionId ?? '').trim().slice(0, 80);
    const sessionSeed = sessionRaw || `${req.headers['user-agent'] || ''}:${Math.floor(Date.now() / 60000)}`;
    const sessionHash = crypto
      .createHash('sha256')
      .update(`${appSlug}:${sessionSeed}`)
      .digest('hex')
      .slice(0, 24);
    const geo = resolveGeoFromHeaders(req);
    const dev = normalizeAnalyticsDevice(String(req.headers['user-agent'] ?? ''));
    const now = Date.now();

    const prev = ANALYTICS_SESSIONS.get(sessionHash);
    if (!prev && ANALYTICS_SESSIONS.size >= MAX_ANALYTICS_SESSIONS) {
      const oldest = ANALYTICS_SESSIONS.keys().next().value;
      if (oldest) ANALYTICS_SESSIONS.delete(oldest);
    }
    ANALYTICS_SESSIONS.set(sessionHash, {
      sessionHash,
      appSlug,
      country: geo.country,
      city: geo.city,
      deviceType: dev.deviceType,
      os: dev.os,
      browser: dev.browser,
      path: pathClean,
      firstSeenAt: prev?.firstSeenAt ?? now,
      lastSeenAt: now,
    });
    res.status(200).json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // STRICT SUPER ADMIN / AUTHORIZED ADMIN ENDPOINTS (ALL REQUIRE VERIFIED JWT)
  // ---------------------------------------------------------------------------
  app.get('/api/intl/admin/analytics', async (req: Request, res: Response) => {
    const auth = await requireAdminPermission(req, res, cfg, 'view_analytics');
    if (!auth) return;
    const now = Date.now();
    const all = Array.from(ANALYTICS_SESSIONS.values());
    const live = all.filter((v) => now - v.lastSeenAt <= LIVE_WINDOW_MS);
    res.json({
      liveVisitors: live.length,
      totalUsers: all.length,
      byCountry: countByKey(all.map((v) => v.country)),
      byCity: countByKey(all.map((v) => v.city)),
      byDevice: countByKey(all.map((v) => v.deviceType)),
      byOs: countByKey(all.map((v) => v.os)),
      byBrowser: countByKey(all.map((v) => v.browser)),
      byApp: countByKey(all.map((v) => v.appSlug)),
      recent: all
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
        .slice(0, 20)
        .map((v) => ({
          appSlug: v.appSlug,
          country: v.country,
          city: v.city,
          deviceType: v.deviceType,
          os: v.os,
          browser: v.browser,
          lastSeenAt: v.lastSeenAt,
        })),
    });
  });

  app.get('/api/intl/admin/verifications', async (req: Request, res: Response) => {
    const auth = await requireAdminPermission(req, res, cfg, 'view_verifications');
    if (!auth) return;
    const list = Array.from(VERIFICATIONS.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100);
    res.json({ verifications: list });
  });

  app.post('/api/intl/admin/verifications/:id/decision', async (req: Request, res: Response) => {
    const auth = await requireAdminPermission(req, res, cfg, 'approve_verifications');
    if (!auth) return;
    const id = String(req.params?.id ?? '').trim();
    const rec = VERIFICATIONS.get(id);
    if (!rec) {
      res.status(404).json({ error: 'Verification record not found.' });
      return;
    }
    const body = req.body as { status?: unknown; note?: unknown };
    const status = String(body?.status ?? '');
    if (!isValidVerificationStatus(status) || status === 'pending') {
      res.status(400).json({ error: 'Status must be approved or rejected.' });
      return;
    }
    rec.status = status;
    rec.reviewedBy = auth.user.email || auth.user.uid;
    rec.reviewNote = sanitizeActivitySummary(String(body?.note ?? '')).slice(0, 200);
    rec.updatedAt = Date.now();
    recordActivity({
      actorUid: auth.user.uid,
      actorEmail: auth.user.email,
      action: `verification_${status}`,
      target: rec.id,
      summary: `${rec.type} (${rec.maskedValue}) marked ${status}`,
    });
    res.json({ ok: true, verification: rec });
  });

  app.get('/api/intl/admin/keys-status', async (req: Request, res: Response) => {
    const auth = await requireAdminPermission(req, res, cfg, 'manage_roles');
    if (!auth) return;
    res.json({
      ...getProviderStatus(),
      note: 'Secret API keys are read strictly from server environment variables and never stored in Firestore or browser code.',
    });
  });

  app.get('/api/intl/admin/activity', async (req: Request, res: Response) => {
    const auth = await requireAdminPermission(req, res, cfg, 'view_analytics');
    if (!auth) return;
    res.json({ logs: ACTIVITY_LOGS.slice(0, 100) });
  });
}
