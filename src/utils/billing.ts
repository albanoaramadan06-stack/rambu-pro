import type { UserBillingRecord } from '../types';

export const ADMIN_EMAIL = 'albanobb405@gmail.com';
export const FREE_DAILY_LIMIT = 3;
export const PRO_DURATION_DAYS = 30;
export const PRO_PRICE_USD = 9;

export function getTodayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isAdminEmail(email?: string | null): boolean {
  return String(email ?? '').trim().toLowerCase() === ADMIN_EMAIL;
}

export function isProActive(proUntil?: string | null, nowMs: number = Date.now()): boolean {
  if (!proUntil) return false;
  const parsed = Date.parse(proUntil);
  return Number.isFinite(parsed) && parsed > nowMs;
}

export function getRemainingFreeGenerations(
  billing: Pick<UserBillingRecord, 'gen_count_date' | 'gen_count_today'> | null | undefined,
  todayKey: string = getTodayKey()
): number {
  if (!billing || billing.gen_count_date !== todayKey) {
    return FREE_DAILY_LIMIT;
  }
  const used = Number(billing.gen_count_today);
  if (!Number.isFinite(used) || used <= 0) return FREE_DAILY_LIMIT;
  return Math.max(0, FREE_DAILY_LIMIT - Math.floor(used));
}

export function canGenerateApp(
  billing: UserBillingRecord | null | undefined,
  now: Date = new Date()
): boolean {
  if (billing && isProActive(billing.proUntil, now.getTime())) return true;
  return getRemainingFreeGenerations(billing, getTodayKey(now)) > 0;
}

export function formatProExpiry(proUntil?: string | null): string {
  if (!proUntil) return 'Not active';
  const parsed = Date.parse(proUntil);
  if (!Number.isFinite(parsed)) return 'Not active';
  return new Date(parsed).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function normalizeProCode(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateProCode(randomBytes?: Uint8Array): string {
  const bytes = randomBytes ?? getRandomBytes(8);
  const pick = (i: number) => CODE_CHARS[bytes[i % bytes.length] % CODE_CHARS.length];
  const part1 = `${pick(0)}${pick(1)}${pick(2)}${pick(3)}`;
  const part2 = `${pick(4)}${pick(5)}${pick(6)}${pick(7)}`;
  return `RAMBU-${part1}-${part2}`;
}

function getRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

export function validatePaymentRequestInput(input: {
  name: string;
  phone: string;
  transactionId: string;
}): string | null {
  const name = String(input.name ?? '').trim();
  const phone = String(input.phone ?? '').trim();
  const tx = String(input.transactionId ?? '').trim();
  if (name.length < 2) return 'Enter your full name.';
  if (phone.length < 5) return 'Enter a valid Mobile Money phone number.';
  if (tx.length < 3) return 'Enter the Mobile Money transaction ID.';
  return null;
}
