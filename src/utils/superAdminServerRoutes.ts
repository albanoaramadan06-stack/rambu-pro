import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { containsRawCardNumber, containsRawImagePayload, sanitizeActivitySummary } from './appIntlSecurity.ts';
import {
  LEGAL_RECOVERY_GUIDES,
  analyzeImei,
  analyzeProductSerial,
  analyzePsnIdentifier,
  classifyBanknoteMetrics,
  detectSuspiciousPayload,
  isSafeExternalHttpsUrl,
  validateSuperAdminEmail,
  validateSuperAdminPassword,
  validateSuperAdminPin,
} from './superAdminTools.ts';

interface ScryptDigest {
  saltHex: string;
  hashHex: string;
}

interface SuperAdminCredentialState {
  email: string;
  password: ScryptDigest;
  pin: ScryptDigest;
  createdAt: number;
  pinUpdatedAt: number;
}

interface SecurityIncident {
  id: string;
  ipHash: string;
  reason: string;
  path: string;
  action: 'blocked' | 'lockout' | 'flagged';
  summary: string;
  createdAt: number;
}

interface ToolCheckLog {
  id: string;
  kind: 'imei' | 'psn' | 'product' | 'banknote' | 'pin_change' | 'wifi_reveal';
  maskedInput: string;
  verdict: string;
  note: string;
  createdAt: number;
}

interface EncryptedWifiEntry {
  id: string;
  ssid: string;
  notes: string;
  ivHex: string;
  tagHex: string;
  cipherHex: string;
  updatedAt: number;
}

const SESSION_TTL_MS = 30 * 60 * 1000;
const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const MAX_INCIDENTS = 250;
const MAX_CHECK_LOGS = 250;
const MAX_REGISTRY = 500;
const MAX_WIFI_ENTRIES = 50;

// Secret signing / encryption keys live strictly in server memory (process.env or ephemeral CSPRNG)
const SESSION_SECRET =
  (process.env.SUPER_ADMIN_SESSION_SECRET ?? '').trim() || crypto.randomBytes(32).toString('hex');
const VAULT_ENC_KEY = crypto
  .createHash('sha256')
  .update((process.env.SUPER_ADMIN_VAULT_KEY ?? '').trim() || SESSION_SECRET)
  .digest();

let claimedCredentials: SuperAdminCredentialState | null = null;
const REVOKED_TOKENS = new Map<string, number>();
const AUTH_FAILURES = new Map<string, { count: number; lockedUntil: number }>();
const BLOCKED_IP_HASHES = new Map<string, number>();
const RATE_BUCKETS = new Map<string, number[]>();
const SECURITY_INCIDENTS: SecurityIncident[] = [];
const CHECK_LOGS: ToolCheckLog[] = [];
interface EncryptedImeiConfig {
  apiUrl: string;
  ivHex: string;
  tagHex: string;
  cipherHex: string;
  updatedAt: number;
}

const AUTHENTIC_SERIALS = new Map<string, { serial: string; label: string; addedAt: number }>();
const WIFI_VAULT = new Map<string, EncryptedWifiEntry>();
let savedImeiConfig: EncryptedImeiConfig | null = null;

function hashSecretScrypt(value: string): ScryptDigest {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(value, salt, 64, { N: 16384, r: 8, p: 1 });
  return { saltHex: salt.toString('hex'), hashHex: hash.toString('hex') };
}

function verifySecretScrypt(value: string, digest: ScryptDigest): boolean {
  try {
    const salt = Buffer.from(digest.saltHex, 'hex');
    const expected = Buffer.from(digest.hashHex, 'hex');
    const actual = crypto.scryptSync(value, salt, expected.length, { N: 16384, r: 8, p: 1 });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function encryptVaultText(plain: string): { ivHex: string; tagHex: string; cipherHex: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ivHex: iv.toString('hex'),
    tagHex: tag.toString('hex'),
    cipherHex: enc.toString('hex'),
  };
}

function decryptVaultText(entry: Pick<EncryptedWifiEntry, 'ivHex' | 'tagHex' | 'cipherHex'>): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    VAULT_ENC_KEY,
    Buffer.from(entry.ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(entry.tagHex, 'hex'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(entry.cipherHex, 'hex')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

function getActiveImeiConfig(): { apiUrl: string; apiKey: string; source: 'env' | 'vault' } | null {
  const envUrl = (process.env.IMEI_CHECK_API_URL ?? '').trim();
  const envKey = (process.env.IMEI_CHECK_API_KEY ?? '').trim();
  if (envUrl && envKey && isSafeExternalHttpsUrl(envUrl)) {
    return { apiUrl: envUrl, apiKey: envKey, source: 'env' };
  }
  if (savedImeiConfig && isSafeExternalHttpsUrl(savedImeiConfig.apiUrl)) {
    try {
      const apiKey = decryptVaultText(savedImeiConfig);
      if (apiKey) return { apiUrl: savedImeiConfig.apiUrl, apiKey, source: 'vault' };
    } catch {
      return null;
    }
  }
  return null;
}

function maskUrlHost(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.protocol}//${u.host}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return '';
  }
}

function getEnvCredentialOverride(): { email: string; password: string; pin: string } | null {
  const pw = (process.env.SUPER_ADMIN_PASSWORD ?? '').trim();
  const pin = (process.env.SUPER_ADMIN_PIN ?? '').trim();
  const email = (process.env.SUPER_ADMIN_EMAIL ?? '').trim().toLowerCase();
  if (pw && pin && email) {
    return { email, password: pw, pin };
  }
  return null;
}

function isVaultConfigured(): { configured: boolean; envOverride: boolean } {
  const env = getEnvCredentialOverride();
  if (env) return { configured: true, envOverride: true };
  return { configured: claimedCredentials !== null, envOverride: false };
}

function verifyPasswordAndPin(email: string, password: string, pin: string): boolean {
  const cleanEmail = email.trim().toLowerCase();
  const env = getEnvCredentialOverride();
  if (env) {
    return (
      timingSafeStringEqual(cleanEmail, env.email) &&
      timingSafeStringEqual(password, env.password) &&
      timingSafeStringEqual(pin.trim(), env.pin)
    );
  }
  if (!claimedCredentials) return false;
  return (
    timingSafeStringEqual(cleanEmail, claimedCredentials.email) &&
    verifySecretScrypt(password, claimedCredentials.password) &&
    verifySecretScrypt(pin.trim(), claimedCredentials.pin)
  );
}

function verifyPasswordOnly(password: string): boolean {
  const env = getEnvCredentialOverride();
  if (env) {
    return timingSafeStringEqual(password, env.password);
  }
  if (!claimedCredentials) return false;
  return verifySecretScrypt(password, claimedCredentials.password);
}

function verifyPinOnly(pin: string): boolean {
  const env = getEnvCredentialOverride();
  if (env) {
    return timingSafeStringEqual(pin.trim(), env.pin);
  }
  if (!claimedCredentials) return false;
  return verifySecretScrypt(pin.trim(), claimedCredentials.pin);
}

function hashIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  const raw = forwarded || req.ip || 'unknown';
  return crypto.createHash('sha256').update(`rambu_ip:${raw}`).digest('hex').slice(0, 12);
}

function logIncident(entry: {
  ipHash: string;
  reason: string;
  path: string;
  action: SecurityIncident['action'];
  summary: string;
}): void {
  SECURITY_INCIDENTS.unshift({
    id: `sec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ipHash: entry.ipHash,
    reason: entry.reason.slice(0, 48),
    path: entry.path.slice(0, 96),
    action: entry.action,
    summary: sanitizeActivitySummary(entry.summary),
    createdAt: Date.now(),
  });
  if (SECURITY_INCIDENTS.length > MAX_INCIDENTS) {
    SECURITY_INCIDENTS.length = MAX_INCIDENTS;
  }
}

function logCheck(entry: Omit<ToolCheckLog, 'id' | 'createdAt'>): void {
  CHECK_LOGS.unshift({
    id: `chk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    kind: entry.kind,
    maskedInput: entry.maskedInput.slice(0, 48),
    verdict: entry.verdict.slice(0, 40),
    note: sanitizeActivitySummary(entry.note).slice(0, 220),
    createdAt: Date.now(),
  });
  if (CHECK_LOGS.length > MAX_CHECK_LOGS) {
    CHECK_LOGS.length = MAX_CHECK_LOGS;
  }
}

function checkRateBucket(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (RATE_BUCKETS.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxRequests) {
    RATE_BUCKETS.set(key, list);
    return false;
  }
  list.push(now);
  RATE_BUCKETS.set(key, list);
  if (RATE_BUCKETS.size > 4000) {
    const oldestKey = RATE_BUCKETS.keys().next().value;
    if (oldestKey) RATE_BUCKETS.delete(oldestKey);
  }
  return true;
}

function signSessionToken(email: string): { token: string; expiresAt: number } {
  const jti = crypto.randomBytes(12).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payloadB64 = Buffer.from(JSON.stringify({ sub: email, jti, exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sig}`, expiresAt };
}

function verifySessionToken(req: Request): { email: string; jti: string; token: string } | null {
  const header = String(req.headers.authorization ?? '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  if (!timingSafeStringEqual(sigB64, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.jti || typeof payload.exp !== 'number') return null;
    if (payload.exp <= Date.now()) return null;
    if (REVOKED_TOKENS.has(payload.jti)) return null;
    return { email: payload.sub, jti: payload.jti, token };
  } catch {
    return null;
  }
}

function requireVaultSession(req: Request, res: Response): { email: string; jti: string } | null {
  const session = verifySessionToken(req);
  if (!session) {
    res.status(401).json({ error: 'Super Admin vault is locked. Sign in with your email, password, and PIN.' });
    return null;
  }
  return session;
}

function maskValue(raw: string): string {
  const clean = String(raw ?? '').trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

function recordAuthFailure(ipHash: string, pathStr: string): number {
  const now = Date.now();
  const cur = AUTH_FAILURES.get(ipHash) ?? { count: 0, lockedUntil: 0 };
  cur.count += 1;
  if (cur.count >= LOCKOUT_THRESHOLD) {
    cur.lockedUntil = now + LOCKOUT_DURATION_MS;
    BLOCKED_IP_HASHES.set(ipHash, cur.lockedUntil);
    logIncident({
      ipHash,
      reason: 'brute_force_lockout',
      path: pathStr,
      action: 'lockout',
      summary: `Locked out for 15m after ${cur.count} failed Super Admin verification attempts.`,
    });
  } else {
    logIncident({
      ipHash,
      reason: 'failed_admin_auth',
      path: pathStr,
      action: 'flagged',
      summary: `Failed Super Admin verification attempt (${cur.count}/${LOCKOUT_THRESHOLD}).`,
    });
  }
  AUTH_FAILURES.set(ipHash, cur);
  return Math.max(0, LOCKOUT_THRESHOLD - cur.count);
}

function securityDetectorMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const ipHash = hashIp(req);
  const now = Date.now();

  // Check active temporary IP lockout
  const blockedUntil = BLOCKED_IP_HASHES.get(ipHash);
  if (blockedUntil && blockedUntil > now) {
    if (!req.path.startsWith('/api/super-admin/security')) {
      res.status(429).json({
        error: 'Too many suspicious requests or failed attempts. Please wait and try again later.',
      });
      return;
    }
  } else if (blockedUntil && blockedUntil <= now) {
    BLOCKED_IP_HASHES.delete(ipHash);
    AUTH_FAILURES.delete(ipHash);
  }

  // Sliding-window flood / spam guard
  const isStrictAuth =
    req.path === '/api/super-admin/login' ||
    req.path === '/api/super-admin/setup' ||
    req.path === '/api/super-admin/pin/change';
  const allowed = isStrictAuth
    ? checkRateBucket(`strict:${ipHash}`, 20, 10 * 60_000)
    : checkRateBucket(`api:${ipHash}`, 150, 60_000);
  if (!allowed) {
    logIncident({
      ipHash,
      reason: isStrictAuth ? 'auth_spam_burst' : 'api_rate_limit',
      path: req.path,
      action: 'blocked',
      summary: 'Automatic rate limiter blocked excessive request burst.',
    });
    res.status(429).json({ error: 'Rate limit exceeded. Slow down and try again shortly.' });
    return;
  }

  // Automatic payload attack probe check on mutating API calls
  // (Skip /api/agent & /api/generate so users can legitimately ask AI to build HTML apps with <script> tags!)
  const skipContentScan =
    req.path === '/api/agent' ||
    req.path === '/api/generate' ||
    req.path.startsWith('/api/tracker/');
  if (
    !skipContentScan &&
    (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') &&
    req.body &&
    typeof req.body === 'object'
  ) {
    const scan = detectSuspiciousPayload(req.body);
    if (scan.suspicious) {
      logIncident({
        ipHash,
        reason: scan.reason,
        path: req.path,
        action: 'blocked',
        summary: `Automatic detector blocked suspicious payload (${scan.reason}).`,
      });
      res.status(403).json({ error: 'Request blocked by automatic security protection.' });
      return;
    }
  }

  next();
}

export function registerSuperAdminRoutes(app: Express): void {
  // Activate automatic security detector across /api/*
  app.use(securityDetectorMiddleware);

  // Public safe status booleans only (zero email/hashes/secrets leaked)
  app.get('/api/super-admin/status', (req: Request, res: Response) => {
    const st = isVaultConfigured();
    const session = verifySessionToken(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      configured: st.configured,
      envOverride: st.envOverride,
      unlocked: Boolean(session),
    });
  });

  // One-time first-run Super Admin setup (atomic claim, locks permanently once set)
  app.post('/api/super-admin/setup', (req: Request, res: Response) => {
    const st = isVaultConfigured();
    if (st.configured) {
      res.status(409).json({
        error: st.envOverride
          ? 'Super Admin credentials are managed via server environment variables.'
          : 'Super Admin is already set up. Please sign in with your email, password, and PIN.',
      });
      return;
    }
    const body = req.body as { email?: unknown; password?: unknown; pin?: unknown };
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    const pin = String(body?.pin ?? '').trim();

    const emailErr = validateSuperAdminEmail(email);
    if (emailErr) {
      res.status(400).json({ error: emailErr });
      return;
    }
    const pwErr = validateSuperAdminPassword(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    const pinErr = validateSuperAdminPin(pin);
    if (pinErr) {
      res.status(400).json({ error: pinErr });
      return;
    }

    const now = Date.now();
    claimedCredentials = {
      email,
      password: hashSecretScrypt(password),
      pin: hashSecretScrypt(pin),
      createdAt: now,
      pinUpdatedAt: now,
    };

    const { token, expiresAt } = signSessionToken(email);
    logIncident({
      ipHash: hashIp(req),
      reason: 'vault_initialized',
      path: '/api/super-admin/setup',
      action: 'flagged',
      summary: 'First-time Super Admin credentials and hashed PIN were configured.',
    });
    res.status(201).json({ ok: true, token, expiresAt });
  });

  // Secure login with email + password + PIN + brute-force lockout
  app.post('/api/super-admin/login', (req: Request, res: Response) => {
    const ipHash = hashIp(req);
    const st = isVaultConfigured();
    if (!st.configured) {
      res.status(412).json({ error: 'Super Admin is not set up yet. Complete first-time setup.' });
      return;
    }
    const fail = AUTH_FAILURES.get(ipHash);
    if (fail && fail.lockedUntil > Date.now()) {
      res.status(429).json({ error: 'Vault temporarily locked due to repeated failed attempts.' });
      return;
    }
    const body = req.body as { email?: unknown; password?: unknown; pin?: unknown };
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    const pin = String(body?.pin ?? '').trim();

    if (!verifyPasswordAndPin(email, password, pin)) {
      const remaining = recordAuthFailure(ipHash, '/api/super-admin/login');
      res.status(401).json({
        error:
          remaining > 0
            ? `Invalid email, password, or PIN (${remaining} attempt${remaining === 1 ? '' : 's'} left before lockout).`
            : 'Too many failed attempts. Vault temporarily locked for 15 minutes.',
      });
      return;
    }

    AUTH_FAILURES.delete(ipHash);
    const { token, expiresAt } = signSessionToken(email);
    res.json({ ok: true, token, expiresAt });
  });

  // Immediate session revoke
  app.post('/api/super-admin/logout', (req: Request, res: Response) => {
    const session = verifySessionToken(req);
    if (session) {
      REVOKED_TOKENS.set(session.jti, Date.now() + SESSION_TTL_MS);
    }
    res.json({ ok: true });
  });

  // Change PIN only after confirming current password
  app.post('/api/super-admin/pin/change', (req: Request, res: Response) => {
    const session = requireVaultSession(req, res);
    if (!session) return;
    if (getEnvCredentialOverride()) {
      res.status(400).json({
        error: 'PIN is managed by server environment variable SUPER_ADMIN_PIN. Update it in Secrets.',
      });
      return;
    }
    const body = req.body as { currentPassword?: unknown; newPin?: unknown };
    const currentPassword = String(body?.currentPassword ?? '');
    const newPin = String(body?.newPin ?? '').trim();

    if (!verifyPasswordOnly(currentPassword)) {
      recordAuthFailure(hashIp(req), '/api/super-admin/pin/change');
      res.status(403).json({ error: 'Current password confirmation failed. PIN was not changed.' });
      return;
    }
    const pinErr = validateSuperAdminPin(newPin);
    if (pinErr) {
      res.status(400).json({ error: pinErr });
      return;
    }
    if (claimedCredentials) {
      claimedCredentials.pin = hashSecretScrypt(newPin);
      claimedCredentials.pinUpdatedAt = Date.now();
    }
    logCheck({
      kind: 'pin_change',
      maskedInput: '****',
      verdict: 'updated',
      note: 'Super Admin PIN updated after password confirmation.',
    });
    res.json({ ok: true, message: 'PIN updated securely.' });
  });

  // Server API key status booleans ONLY (never returns secrets)
  app.get('/api/super-admin/keys-status', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    res.json({
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY ?? process.env.API_KEY ?? '').trim()),
      stripeConfigured: Boolean((process.env.STRIPE_SECRET_KEY ?? '').trim()),
      flutterwaveConfigured: Boolean((process.env.FLUTTERWAVE_SECRET_KEY ?? '').trim()),
      twilioOtpConfigured: Boolean(
        (process.env.TWILIO_ACCOUNT_SID ?? '').trim() &&
          (process.env.TWILIO_AUTH_TOKEN ?? '').trim() &&
          (process.env.TWILIO_VERIFY_SERVICE_SID ?? '').trim()
      ),
      imeiProviderConfigured: Boolean(getActiveImeiConfig()),
      psnProviderConfigured: Boolean(
        (process.env.PSN_CHECK_API_URL ?? '').trim() && (process.env.PSN_CHECK_API_KEY ?? '').trim()
      ),
      productProviderConfigured: Boolean(
        (process.env.PRODUCT_CHECK_API_URL ?? '').trim() &&
          (process.env.PRODUCT_CHECK_API_KEY ?? '').trim()
      ),
    });
  });

  // Super Admin-only encrypted IMEI API configuration (NEVER returns raw API key!)
  app.get('/api/super-admin/tools/imei/config', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const active = getActiveImeiConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      configured: Boolean(active),
      source: active?.source ?? 'none',
      apiUrl: active ? maskUrlHost(active.apiUrl) : '',
      hasApiKey: Boolean(active),
      updatedAt: savedImeiConfig?.updatedAt ?? null,
    });
  });

  app.post('/api/super-admin/tools/imei/config', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const body = req.body as { apiUrl?: unknown; apiKey?: unknown };
    const apiUrl = String(body?.apiUrl ?? '').trim();
    const apiKey = String(body?.apiKey ?? '').trim();
    if (!isSafeExternalHttpsUrl(apiUrl)) {
      res.status(400).json({ error: 'Enter a valid public HTTPS API URL (localhost/private IPs are blocked).' });
      return;
    }
    if (!apiKey || apiKey.length < 8 || apiKey.length > 512) {
      res.status(400).json({ error: 'Enter a valid IMEI API key (8–512 characters).' });
      return;
    }
    const enc = encryptVaultText(apiKey);
    savedImeiConfig = { apiUrl, ...enc, updatedAt: Date.now() };
    res.json({
      ok: true,
      configured: true,
      source: 'vault',
      apiUrl: maskUrlHost(apiUrl),
      hasApiKey: true,
      updatedAt: savedImeiConfig.updatedAt,
    });
  });

  app.delete('/api/super-admin/tools/imei/config', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    savedImeiConfig = null;
    res.json({ ok: true, configured: Boolean(getActiveImeiConfig()) });
  });

  // IMEI checker (Luhn + TAC + optional Super Admin-configured SSRF-guarded provider API)
  app.post('/api/super-admin/tools/imei', async (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const imei = String((req.body as { imei?: unknown })?.imei ?? '').trim();
    const result = analyzeImei(imei);

    const active = getActiveImeiConfig();
    if (result.validFormat && result.luhnPassed && !active) {
      result.blacklistStatus = 'unavailable_no_provider';
      result.note = 'Add IMEI API key in Super Admin for exact model and blacklist.';
    } else if (result.validFormat && result.luhnPassed && active) {
      try {
        const u = new URL(active.apiUrl);
        u.searchParams.set('imei', result.normalized);
        const ext = await fetch(u.toString(), {
          headers: { Authorization: `Bearer ${active.apiKey}`, 'X-API-Key': active.apiKey, Accept: 'application/json' },
        });
        if (ext.ok) {
          const data = (await ext.json().catch(() => ({}))) as {
            blacklisted?: boolean;
            stolen?: boolean;
            status?: string;
            blacklist_status?: string;
            brand?: string;
            make?: string;
            model?: string;
            device_name?: string;
            object?: { brand?: string; model?: string; name?: string; blacklisted?: boolean; stolen?: boolean };
          };
          const nested = data.object && typeof data.object === 'object' ? data.object : undefined;
          const brand = String(data.brand ?? data.make ?? nested?.brand ?? '').trim();
          const model = String(data.model ?? data.device_name ?? nested?.model ?? nested?.name ?? '').trim();
          if (brand || model) {
            result.manufacturerHint = [brand, model].filter(Boolean).join(' ').slice(0, 96);
          }
          const isBlacklisted =
            data.blacklisted === true ||
            data.stolen === true ||
            nested?.blacklisted === true ||
            nested?.stolen === true ||
            /blacklist|stolen|lost|blocked/i.test(String(data.blacklist_status ?? data.status ?? ''));
          const isClean =
            data.blacklisted === false ||
            data.stolen === false ||
            nested?.blacklisted === false ||
            nested?.stolen === false ||
            /clean|clear|ok|valid/i.test(String(data.blacklist_status ?? data.status ?? ''));
          if (isBlacklisted) result.blacklistStatus = 'blacklisted';
          else if (isClean) result.blacklistStatus = 'clean';
          else result.blacklistStatus = 'unknown';
          result.note = `Verified with external IMEI API (${active.source === 'env' ? 'server env' : 'Super Admin key'}, HTTP ${ext.status}).`;
        } else {
          result.note = `IMEI API returned HTTP ${ext.status}. Verify your API URL and key in Super Admin.`;
        }
      } catch {
        result.note = 'Local Luhn passed; external IMEI API could not be reached.';
      }
    }

    logCheck({
      kind: 'imei',
      maskedInput: maskValue(result.normalized),
      verdict: result.luhnPassed ? 'luhn_valid' : 'invalid',
      note: result.manufacturerHint,
    });
    res.json({ ok: true, result });
  });

  // Phone PSN (Product Serial Number) checker
  app.post('/api/super-admin/tools/psn', async (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const value = String((req.body as { value?: unknown })?.value ?? '').trim();
    const result = analyzePsnIdentifier(value);

    const apiUrl = (process.env.PSN_CHECK_API_URL ?? '').trim();
    const apiKey = (process.env.PSN_CHECK_API_KEY ?? '').trim();
    if (result.valid && apiUrl && apiKey && isSafeExternalHttpsUrl(apiUrl)) {
      try {
        const u = new URL(apiUrl);
        u.searchParams.set('serial', result.normalized);
        const ext = await fetch(u.toString(), {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        });
        if (ext.ok) {
          result.externalStatus = 'verified';
          result.note = 'Format valid and checked with external Phone PSN provider.';
        }
      } catch {
        result.note = 'Format valid; external Phone PSN provider unreachable.';
      }
    }

    logCheck({
      kind: 'psn',
      maskedInput: maskValue(result.normalized),
      verdict: result.valid ? result.kind : 'invalid',
      note: result.brandHint,
    });
    res.json({ ok: true, result });
  });

  // Fake product checker by serial number + Authentic Serial Registry
  app.get('/api/super-admin/tools/product/registry', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    res.json({ ok: true, items: Array.from(AUTHENTIC_SERIALS.values()) });
  });

  app.post('/api/super-admin/tools/product/registry', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const body = req.body as { serial?: unknown; label?: unknown };
    const serial = String(body?.serial ?? '').trim().toUpperCase().replace(/\s+/g, '');
    const label = String(body?.label ?? 'Authentic item').trim().slice(0, 80);
    if (!/^[A-Z0-9-]{5,40}$/.test(serial)) {
      res.status(400).json({ error: 'Serial must be 5–40 letters, numbers, or hyphens.' });
      return;
    }
    if (AUTHENTIC_SERIALS.size >= MAX_REGISTRY) {
      const oldest = AUTHENTIC_SERIALS.keys().next().value;
      if (oldest) AUTHENTIC_SERIALS.delete(oldest);
    }
    const item = { serial, label: label || 'Authentic item', addedAt: Date.now() };
    AUTHENTIC_SERIALS.set(serial, item);
    res.status(201).json({ ok: true, item });
  });

  app.delete('/api/super-admin/tools/product/registry/:serial', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const serial = String(req.params?.serial ?? '').trim().toUpperCase();
    AUTHENTIC_SERIALS.delete(serial);
    res.json({ ok: true });
  });

  app.post('/api/super-admin/tools/product', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const serial = String((req.body as { serial?: unknown })?.serial ?? '').trim();
    const result = analyzeProductSerial(serial, new Set(AUTHENTIC_SERIALS.keys()));
    logCheck({
      kind: 'product',
      maskedInput: maskValue(result.normalized),
      verdict: result.verdict,
      note: result.flags.length ? `Flags: ${result.flags.join(', ')}` : 'Checked against registry',
    });
    res.json({ ok: true, result });
  });

  // Fake banknote optical screening indicator (zero image upload allowed!)
  app.post('/api/super-admin/tools/banknote', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    if (containsRawImagePayload(req.body) || containsRawCardNumber(req.body)) {
      res.status(400).json({
        error: 'Rejected: raw banknote images must never be uploaded or stored. Send optical indicator scores only.',
      });
      return;
    }
    const body = req.body as {
      currency?: unknown;
      sharpnessScore?: unknown;
      colorBalanceScore?: unknown;
      aspectRatioMatch?: unknown;
      glarePercent?: unknown;
    };
    const result = classifyBanknoteMetrics({
      currency: String(body?.currency ?? 'USD'),
      sharpnessScore: Number(body?.sharpnessScore ?? 0),
      colorBalanceScore: Number(body?.colorBalanceScore ?? 0),
      aspectRatioMatch: Boolean(body?.aspectRatioMatch),
      glarePercent: Number(body?.glarePercent ?? 0),
    });
    logCheck({
      kind: 'banknote',
      maskedInput: result.currency,
      verdict: result.verdict,
      note: `Optical score ${result.overallScore}/100 (zero image stored)`,
    });
    res.json({ ok: true, result });
  });

  // Official Legal Recovery Help Center
  app.get('/api/super-admin/recovery-guides', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    res.json({ ok: true, guides: LEGAL_RECOVERY_GUIDES });
  });

  // Automatic Security Detector Incidents & Lockouts
  app.get('/api/super-admin/security/events', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const now = Date.now();
    const activeLockouts = Array.from(BLOCKED_IP_HASHES.entries())
      .filter(([, until]) => until > now)
      .map(([ipHash, until]) => ({ ipHash, until }));
    res.json({ ok: true, incidents: SECURITY_INCIDENTS, activeLockouts });
  });

  app.post('/api/super-admin/security/unblock', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const ipHash = String((req.body as { ipHash?: unknown })?.ipHash ?? '').trim();
    if (!ipHash) {
      res.status(400).json({ error: 'ipHash is required.' });
      return;
    }
    BLOCKED_IP_HASHES.delete(ipHash);
    AUTH_FAILURES.delete(ipHash);
    res.json({ ok: true });
  });

  app.get('/api/super-admin/check-logs', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    res.json({ ok: true, logs: CHECK_LOGS });
  });

  // Owner-Device Saved WiFi Vault (encrypted AES-256-GCM at rest, PIN + consent required to reveal)
  app.get('/api/super-admin/wifi/list', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const items = Array.from(WIFI_VAULT.values()).map((w) => ({
      id: w.id,
      ssid: w.ssid,
      notes: w.notes,
      updatedAt: w.updatedAt,
    }));
    res.json({ ok: true, items });
  });

  app.post('/api/super-admin/wifi/save', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const body = req.body as { ssid?: unknown; password?: unknown; notes?: unknown; ownerConsent?: unknown };
    if (body?.ownerConsent !== true) {
      res.status(400).json({ error: 'Owner device permission confirmation is required.' });
      return;
    }
    const ssid = String(body?.ssid ?? '').trim().slice(0, 64);
    const password = String(body?.password ?? '');
    const notes = String(body?.notes ?? '').trim().slice(0, 120);
    if (!ssid || !password || password.length > 128) {
      res.status(400).json({ error: 'Enter a valid WiFi network name (SSID) and password.' });
      return;
    }
    if (WIFI_VAULT.size >= MAX_WIFI_ENTRIES) {
      const oldest = WIFI_VAULT.keys().next().value;
      if (oldest) WIFI_VAULT.delete(oldest);
    }
    const enc = encryptVaultText(password);
    const id = `wifi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    WIFI_VAULT.set(id, { id, ssid, notes, ...enc, updatedAt: Date.now() });
    res.status(201).json({ ok: true, id, ssid, notes });
  });

  app.post('/api/super-admin/wifi/reveal', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    const body = req.body as { id?: unknown; pin?: unknown; ownerConsent?: unknown };
    if (body?.ownerConsent !== true) {
      res.status(400).json({ error: 'Explicit owner device consent is required to view a saved WiFi password.' });
      return;
    }
    const pin = String(body?.pin ?? '').trim();
    if (!verifyPinOnly(pin)) {
      recordAuthFailure(hashIp(req), '/api/super-admin/wifi/reveal');
      res.status(403).json({ error: 'PIN verification failed.' });
      return;
    }
    const entry = WIFI_VAULT.get(String(body?.id ?? ''));
    if (!entry) {
      res.status(404).json({ error: 'WiFi entry not found.' });
      return;
    }
    try {
      const password = decryptVaultText(entry);
      logCheck({
        kind: 'wifi_reveal',
        maskedInput: entry.ssid.slice(0, 24),
        verdict: 'revealed_with_pin',
        note: 'Owner revealed saved WiFi entry after consent + PIN verification.',
      });
      res.json({ ok: true, ssid: entry.ssid, password });
    } catch {
      res.status(500).json({ error: 'Could not decrypt saved WiFi entry.' });
    }
  });

  app.delete('/api/super-admin/wifi/:id', (req: Request, res: Response) => {
    if (!requireVaultSession(req, res)) return;
    WIFI_VAULT.delete(String(req.params?.id ?? ''));
    res.json({ ok: true });
  });
}
