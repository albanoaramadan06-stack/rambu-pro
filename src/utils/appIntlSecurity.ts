export const SUPER_ADMIN_EMAIL = 'albanobb405@gmail.com';

export const ADMIN_PERMISSION_KEYS = [
  'manage_payments',
  'view_verifications',
  'approve_verifications',
  'view_analytics',
  'manage_otp',
  'manage_roles',
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSION_KEYS)[number];
export type AdminRoleName = 'super_admin' | 'admin' | 'analyst' | 'reviewer';
export type AdminRoleStatus = 'pending' | 'active' | 'revoked';
export type VerificationType = 'phone_otp' | 'id_ocr' | 'passport_ocr' | 'face_detection';
export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export interface AdminRoleRecord {
  uid: string;
  email: string;
  role: AdminRoleName;
  status: AdminRoleStatus;
  permissions: Partial<Record<AdminPermissionKey, boolean>>;
}

export function isSuperAdminIdentity(email?: string | null, emailVerified?: boolean | null): boolean {
  if (emailVerified !== true) return false;
  return String(email ?? '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function hasAdminPermission(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
  roleRecord: AdminRoleRecord | null | undefined,
  permission: AdminPermissionKey
): boolean {
  if (isSuperAdminIdentity(email, emailVerified)) return true;
  if (emailVerified !== true) return false;
  if (!roleRecord || roleRecord.status !== 'active') return false;
  if (permission === 'manage_roles') return false; // Super Admin only
  return roleRecord.permissions?.[permission] === true;
}

export function isValidE164Phone(raw: string): boolean {
  const cleaned = String(raw ?? '').replace(/[\s()-]+/g, '');
  return /^\+[1-9]\d{6,14}$/.test(cleaned);
}

export function normalizeE164Phone(raw: string): string {
  return String(raw ?? '').replace(/[\s()-]+/g, '');
}

export function maskPhoneNumber(raw: string): string {
  const clean = normalizeE164Phone(raw);
  if (clean.length < 6) return '***';
  const prefix = clean.slice(0, Math.min(4, clean.length - 3));
  const tail = clean.slice(-3);
  return `${prefix}${'*'.repeat(Math.max(3, clean.length - prefix.length - 3))}${tail}`;
}

export function normalizeOtpCode(raw: string): string {
  return String(raw ?? '').replace(/\D+/g, '').slice(0, 8);
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{4,8}$/.test(normalizeOtpCode(raw));
}

export function passesLuhnCheck(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function containsRawCardNumber(value: unknown): boolean {
  if (value == null) return false;
  const checkKey = (k: string): boolean => {
    const lk = k.toLowerCase();
    return (
      lk === 'cardnumber' ||
      lk === 'card_number' ||
      lk === 'pan' ||
      lk === 'cvv' ||
      lk === 'cvc' ||
      lk === 'securitycode' ||
      lk === 'security_code'
    );
  };
  const visit = (node: unknown, depth: number): boolean => {
    if (depth > 6 || node == null) return false;
    if (typeof node === 'string') {
      const candidates = node.match(/(?:\d[ -]?){13,19}/g) ?? [];
      for (const c of candidates) {
        const digits = c.replace(/\D+/g, '');
        if (passesLuhnCheck(digits)) return true;
      }
      return false;
    }
    if (Array.isArray(node)) {
      return node.some((item) => visit(item, depth + 1));
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (checkKey(k) && v !== undefined && v !== null && String(v).trim() !== '') return true;
        if (visit(v, depth + 1)) return true;
      }
    }
    return false;
  };
  return visit(value, 0);
}

export function containsRawImagePayload(value: unknown): boolean {
  const visit = (node: unknown, depth: number): boolean => {
    if (depth > 6 || node == null) return false;
    if (typeof node === 'string') {
      const s = node.trim().toLowerCase();
      if (s.startsWith('data:image/') || s.startsWith('data:video/') || s.includes(';base64,')) {
        return true;
      }
      if (s.length > 4000) return true;
      return false;
    }
    if (Array.isArray(node)) {
      return node.some((item) => visit(item, depth + 1));
    }
    if (typeof node === 'object') {
      return Object.values(node as Record<string, unknown>).some((v) => visit(v, depth + 1));
    }
    return false;
  };
  return visit(value, 0);
}

export function maskDocumentNumber(raw: string): string {
  const clean = String(raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length < 4) return '****';
  const tail = clean.slice(-4);
  return `${'*'.repeat(Math.min(8, Math.max(4, clean.length - 4)))}${tail}`;
}

export interface ParsedIdOcrResult {
  docType: 'passport' | 'national_id';
  countryCode: string;
  documentNumberMasked: string;
  fullName: string;
  expiryDate: string;
  format: 'mrz_td3' | 'generic_text';
}

function formatMrzDate(yyMMdd: string): string {
  if (!/^\d{6}$/.test(yyMMdd)) return '';
  const yy = Number(yyMMdd.slice(0, 2));
  const mm = yyMMdd.slice(2, 4);
  const dd = yyMMdd.slice(4, 6);
  const fullYear = yy >= 70 ? 1900 + yy : 2000 + yy;
  return `${fullYear}-${mm}-${dd}`;
}

export function parseMrzOrIdOcrText(rawText: string): ParsedIdOcrResult | null {
  const text = String(rawText ?? '').trim();
  if (!text) return null;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim().toUpperCase().replace(/\s+/g, ''))
    .filter(Boolean);

  // Passport TD3 MRZ: 2 lines of ~44 chars
  for (let i = 0; i < lines.length - 1; i += 1) {
    const l1 = lines[i];
    const l2 = lines[i + 1];
    if (/^P<[A-Z]{3}/.test(l1) && l1.length >= 30 && l2.length >= 30) {
      const countryCode = l1.slice(2, 5).replace(/</g, '');
      const namePart = l1.slice(5).replace(/<+/g, ' ').trim();
      const rawDocNum = l2.slice(0, 9).replace(/</g, '');
      const rawExpiry = l2.slice(21, 27);
      return {
        docType: 'passport',
        countryCode: countryCode || 'UNK',
        documentNumberMasked: maskDocumentNumber(rawDocNum),
        fullName: namePart.slice(0, 80),
        expiryDate: formatMrzDate(rawExpiry),
        format: 'mrz_td3',
      };
    }
  }

  // Fallback structured text parse (National ID / Driver ID / Passport label OCR)
  const docMatch = text.match(/\b(?:ID|DOC|PASSPORT|NO|NUMBER)[:\s#-]*([A-Z0-9]{5,20})\b/i);
  const expMatch = text.match(/\b(?:EXP|EXPIRY|VALID\s*UNTIL)[:\s]*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/i);
  const nameMatch = text.match(/\b(?:NAME|SURNAME|FULL\s*NAME)[:\s]+([A-Za-z][A-Za-z\s'-]{2,60})/i);
  const countryMatch = text.match(/\b(?:NATIONALITY|COUNTRY|ISSUED)[:\s]+([A-Z]{2,3})\b/i);

  if (!docMatch && !nameMatch) return null;

  return {
    docType: /\bPASSPORT\b/i.test(text) ? 'passport' : 'national_id',
    countryCode: (countryMatch?.[1] || 'UNK').toUpperCase().slice(0, 3),
    documentNumberMasked: docMatch ? maskDocumentNumber(docMatch[1]) : '****',
    fullName: (nameMatch?.[1] || '').trim().slice(0, 80),
    expiryDate: (expMatch?.[1] || '').trim().slice(0, 20),
    format: 'generic_text',
  };
}

export interface AnalyticsDeviceInfo {
  deviceType: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
}

export function normalizeAnalyticsDevice(userAgent?: string | null): AnalyticsDeviceInfo {
  const ua = String(userAgent ?? '').toLowerCase();
  const isTablet = /ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(ua);
  const isMobile = !isTablet && /iphone|ipod|android|mobile|blackberry|iemobile|opera mini/.test(ua);
  const deviceType: AnalyticsDeviceInfo['deviceType'] = isTablet
    ? 'tablet'
    : isMobile
      ? 'mobile'
      : 'desktop';

  let os = 'Other';
  if (/android/.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod|ios/.test(ua)) os = 'iOS';
  else if (/windows/.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/.test(ua)) os = 'macOS';
  else if (/linux/.test(ua)) os = 'Linux';

  let browser = 'Other';
  if (/edg\//.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/.test(ua)) browser = 'Opera';
  else if (/samsungbrowser/.test(ua)) browser = 'Samsung';
  else if (/chrome\/|crios\//.test(ua)) browser = 'Chrome';
  else if (/firefox\/|fxios\//.test(ua)) browser = 'Firefox';
  else if (/safari\//.test(ua)) browser = 'Safari';

  return { deviceType, os, browser };
}

export function sanitizeActivitySummary(raw: string): string {
  return String(raw ?? '')
    .replace(/(?:\d[ -]?){13,19}/g, '[REDACTED]')
    .replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/gi, '[IMAGE_OMITTED]')
    .replace(/\b(?:sk_live|sk_test|FLWSECK|FLWSECK_TEST|AC[a-f0-9]{16,}|Bearer\s+\S+)\S*/gi, '[SECRET_REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export function isValidVerificationType(raw: string): raw is VerificationType {
  return raw === 'phone_otp' || raw === 'id_ocr' || raw === 'passport_ocr' || raw === 'face_detection';
}

export function isValidVerificationStatus(raw: string): raw is VerificationStatus {
  return raw === 'pending' || raw === 'approved' || raw === 'rejected';
}

export function isValidAdminRoleStatus(raw: string): raw is AdminRoleStatus {
  return raw === 'pending' || raw === 'active' || raw === 'revoked';
}

export function isValidAdminRoleName(raw: string): raw is AdminRoleName {
  return raw === 'super_admin' || raw === 'admin' || raw === 'analyst' || raw === 'reviewer';
}
