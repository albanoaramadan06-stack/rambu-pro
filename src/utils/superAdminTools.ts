export interface ImeiAnalysis {
  validFormat: boolean;
  luhnPassed: boolean;
  normalized: string;
  tac: string;
  serialSegment: string;
  checkDigit: string;
  manufacturerHint: string;
  blacklistStatus: 'unavailable_no_provider' | 'clean' | 'blacklisted' | 'unknown';
  note: string;
}

export interface PsnAnalysis {
  valid: boolean;
  kind:
    | 'apple_phone'
    | 'samsung_phone'
    | 'xiaomi_redmi'
    | 'tecno_infinix'
    | 'oppo_vivo_oneplus'
    | 'other_phone'
    | 'suspicious'
    | 'unknown';
  normalized: string;
  brandHint: string;
  externalStatus: 'unavailable_no_provider' | 'verified' | 'flagged' | 'unknown';
  note: string;
}

export interface ProductSerialAnalysis {
  validFormat: boolean;
  normalized: string;
  entropyScore: number;
  flags: string[];
  verdict: 'verified_registered' | 'suspicious_pattern' | 'unverified_not_in_registry';
  note: string;
}

export interface BanknoteOpticalMetrics {
  currency: string;
  sharpnessScore: number; // 0-100
  colorBalanceScore: number; // 0-100
  aspectRatioMatch: boolean;
  glarePercent: number; // 0-100
  overallScore: number; // 0-100
  verdict: 'pass_optical_indicator' | 'review_manual_checks' | 'poor_image_quality';
}

export interface RecoveryGuideItem {
  id: string;
  category: 'phone' | 'facebook' | 'youtube' | 'social_media' | 'bank' | 'website';
  title: string;
  summary: string;
  steps: string[];
  officialLinks: Array<{ label: string; url: string }>;
}

// Common GSMA TAC prefixes for quick manufacturer hints (real ranges)
const TAC_MANUFACTURERS: Array<{ prefix: string; brand: string }> = [
  { prefix: '35', brand: 'Apple / Samsung / Major OEM (35xxxx GSMA)' },
  { prefix: '01', brand: 'Apple / US CTIA Allocated OEM (01xxxx)' },
  { prefix: '86', brand: 'Xiaomi / Huawei / Oppo / Vivo (86xxxx)' },
  { prefix: '99', brand: 'Motorola / Global CDMA-LTE (99xxxx)' },
  { prefix: '49', brand: 'Nokia / European OEM (49xxxx)' },
  { prefix: '353', brand: 'Apple iPhone (common range)' },
  { prefix: '354', brand: 'Apple iPhone (common range)' },
  { prefix: '355', brand: 'Apple iPhone / Samsung Galaxy' },
  { prefix: '356', brand: 'Samsung / Apple' },
  { prefix: '358', brand: 'Samsung / Motorola / Tecno' },
  { prefix: '359', brand: 'Samsung / Nokia / Infinix' },
  { prefix: '864', brand: 'Xiaomi / Redmi' },
  { prefix: '867', brand: 'Huawei / Honor' },
  { prefix: '869', brand: 'Oppo / Realme / OnePlus' },
];

export const BANKNOTE_ASPECT_RATIOS: Record<string, { label: string; ratio: number }> = {
  USD: { label: 'US Dollar (USD)', ratio: 2.35 },
  EUR: { label: 'Euro (EUR)', ratio: 1.95 },
  GBP: { label: 'British Pound (GBP)', ratio: 1.96 },
  SSP: { label: 'South Sudanese Pound (SSP)', ratio: 2.15 },
  KES: { label: 'Kenyan Shilling (KES)', ratio: 2.02 },
  UGX: { label: 'Ugandan Shilling (UGX)', ratio: 2.06 },
  TZS: { label: 'Tanzanian Shilling (TZS)', ratio: 2.05 },
  NGN: { label: 'Nigerian Naira (NGN)', ratio: 2.09 },
  ZAR: { label: 'South African Rand (ZAR)', ratio: 2.12 },
  INR: { label: 'Indian Rupee (INR)', ratio: 2.21 },
};

export function validateSuperAdminEmail(raw: string): string | null {
  const email = String(raw ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return 'Enter a valid admin email address.';
  }
  return null;
}

export function validateSuperAdminPassword(raw: string): string | null {
  const pw = String(raw ?? '');
  if (pw.length < 10) return 'Password must be at least 10 characters.';
  if (pw.length > 128) return 'Password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    return 'Password must include both letters and numbers.';
  }
  return null;
}

export function validateSuperAdminPin(raw: string): string | null {
  const pin = String(raw ?? '').trim();
  if (!/^\d{4,8}$/.test(pin)) {
    return 'PIN must be 4 to 8 digits.';
  }
  if (/^(\d)\1+$/.test(pin)) {
    return 'Choose a stronger PIN (avoid all identical digits).';
  }
  if (pin === '1234' || pin === '123456' || pin === '0000' || pin === '4321' || pin === '654321') {
    return 'Choose a stronger PIN (avoid common sequences).';
  }
  return null;
}

export function passesImeiLuhn(digits: string): boolean {
  if (!/^\d{15}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    let d = Number(digits[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(digits[14]);
}

function lookupTacHint(tac: string): string {
  // Match longest prefix first
  const sorted = [...TAC_MANUFACTURERS].sort((a, b) => b.prefix.length - a.prefix.length);
  for (const row of sorted) {
    if (tac.startsWith(row.prefix)) return row.brand;
  }
  return 'Unknown TAC prefix (verify with carrier or manufacturer)';
}

export function analyzeImei(raw: string): ImeiAnalysis {
  const normalized = String(raw ?? '').replace(/[\s-]+/g, '').trim();
  if (!/^\d{15}$/.test(normalized)) {
    return {
      validFormat: false,
      luhnPassed: false,
      normalized,
      tac: '',
      serialSegment: '',
      checkDigit: '',
      manufacturerHint: 'Invalid',
      blacklistStatus: 'unknown',
      note: 'An IMEI must be exactly 15 numeric digits (dial *#06# to view it).',
    };
  }
  const luhnPassed = passesImeiLuhn(normalized);
  const tac = normalized.slice(0, 8);
  const serialSegment = normalized.slice(8, 14);
  const checkDigit = normalized.slice(14, 15);
  return {
    validFormat: true,
    luhnPassed,
    normalized,
    tac,
    serialSegment,
    checkDigit,
    manufacturerHint: lookupTacHint(tac),
    blacklistStatus: 'unavailable_no_provider',
    note: luhnPassed
      ? 'Add IMEI API key in Super Admin for exact model and blacklist.'
      : 'IMEI check digit FAILED Luhn verification — this number may be mistyped or altered.',
  };
}

export function analyzePsnIdentifier(raw: string): PsnAnalysis {
  const normalized = String(raw ?? '').trim().toUpperCase().replace(/[\s-]+/g, '');
  if (!normalized || normalized.length < 6 || normalized.length > 24 || !/^[A-Z0-9]+$/.test(normalized)) {
    return {
      valid: false,
      kind: 'unknown',
      normalized,
      brandHint: 'Invalid format',
      externalStatus: 'unknown',
      note: 'Enter a phone Product Serial Number (PSN), usually 8–20 letters and digits (Settings > About Phone > Serial Number).',
    };
  }

  // Flag obvious fake/repeating/sequential serial numbers
  if (
    /(.)\1{4,}/.test(normalized) ||
    /(012345|123456|234567|345678|456789|ABCDEF|987654)/.test(normalized) ||
    /^(TEST|DEMO|FAKE|SAMPLE|0000|XXXX)/.test(normalized)
  ) {
    return {
      valid: false,
      kind: 'suspicious',
      normalized,
      brandHint: 'Suspicious / placeholder serial',
      externalStatus: 'flagged',
      note: 'Warning: this Phone PSN contains a repeating, sequential, or placeholder pattern.',
    };
  }

  // Samsung Galaxy / Android phone serials (commonly 11 chars starting with R5, R3, R2, R8, RF, RZ, CE)
  if (/^(R[0-9A-Z]{2}|RF[0-9A-Z]|RZ[0-9A-Z]|CE[0-9A-Z])[0-9A-Z]{7,10}$/.test(normalized)) {
    return {
      valid: true,
      kind: 'samsung_phone',
      normalized,
      brandHint: 'Samsung Galaxy / Android phone',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format (Samsung-style 11-char serial). Add a provider API key for live warranty/lock lookup.',
    };
  }

  // Apple iPhone serials (legacy 12-char or randomized 10-char alphanumeric)
  if (/^(C|D|F|G|H|J|K|L|M|N|Q|V)[0-9A-Z]{9,11}$/.test(normalized) && (normalized.length === 10 || normalized.length === 12)) {
    return {
      valid: true,
      kind: 'apple_phone',
      normalized,
      brandHint: 'Apple iPhone (possible 10/12-char PSN)',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format (iPhone-style serial). Verify exact model and warranty with Apple Check Coverage or provider API.',
    };
  }

  // Xiaomi / Redmi / POCO serials (often 12–16 alphanumeric or digits+letters)
  if (/^(XM|MI|[0-9]{5})[0-9A-Z]{6,14}$/.test(normalized)) {
    return {
      valid: true,
      kind: 'xiaomi_redmi',
      normalized,
      brandHint: 'Xiaomi / Redmi / POCO phone',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format (Xiaomi/Redmi-style serial).',
    };
  }

  // Tecno / Infinix / itel (Transsion phone serials, often 11–18 alphanumeric starting with A/B/C/T/X/0)
  if (/^(TEC|INF|ITL|TX|AX|0[4-9][0-9])[0-9A-Z]{8,15}$/.test(normalized)) {
    return {
      valid: true,
      kind: 'tecno_infinix',
      normalized,
      brandHint: 'Tecno / Infinix / itel phone',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format (Tecno/Infinix/itel-style serial).',
    };
  }

  // Oppo / Vivo / OnePlus / Realme phone serials (commonly 12–18 chars)
  if (/^(OP|VP|RM|1P|A[0-9A-Z]{2}|8[0-9]{2})[0-9A-Z]{8,15}$/.test(normalized)) {
    return {
      valid: true,
      kind: 'oppo_vivo_oneplus',
      normalized,
      brandHint: 'Oppo / Vivo / OnePlus / Realme phone',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format (Oppo/Vivo/OnePlus/Realme-style serial).',
    };
  }

  // General Android phone Product Serial Number (8–20 alphanumeric with both letters/digits or long digit sequence)
  if (normalized.length >= 8 && normalized.length <= 20) {
    return {
      valid: true,
      kind: 'other_phone',
      normalized,
      brandHint: 'Phone Product Serial Number (generic Android / OEM)',
      externalStatus: 'unavailable_no_provider',
      note: 'Valid Phone PSN format. Connect a phone serial API provider for live manufacturer warranty verification.',
    };
  }

  return {
    valid: false,
    kind: 'unknown',
    normalized,
    brandHint: 'Unrecognized phone serial',
    externalStatus: 'unknown',
    note: 'Did not match a standard phone Product Serial Number format (usually 8–20 letters/digits).',
  };
}

export function analyzeProductSerial(
  raw: string,
  registeredSerials: ReadonlySet<string> = new Set()
): ProductSerialAnalysis {
  const normalized = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
  if (!/^[A-Z0-9-]{5,40}$/.test(normalized)) {
    return {
      validFormat: false,
      normalized,
      entropyScore: 0,
      flags: ['invalid_length_or_chars'],
      verdict: 'suspicious_pattern',
      note: 'Product serial must be 5–40 letters, digits, or hyphens.',
    };
  }

  const plain = normalized.replace(/-/g, '');
  const uniqueChars = new Set(plain.split('')).size;
  const entropyScore = Math.min(100, Math.round((uniqueChars / Math.max(1, plain.length)) * 100));
  const flags: string[] = [];

  if (/(.)\1{4,}/.test(plain)) flags.push('repeated_characters');
  if (/(012345|123456|234567|345678|456789|ABCDEF|987654)/.test(plain)) flags.push('sequential_pattern');
  if (/^(TEST|DEMO|FAKE|SAMPLE|0000|XXXX)/.test(plain)) flags.push('placeholder_prefix');
  if (plain.length < 7) flags.push('very_short_serial');
  if (entropyScore < 30 && plain.length >= 8) flags.push('low_character_diversity');

  if (registeredSerials.has(normalized)) {
    return {
      validFormat: true,
      normalized,
      entropyScore,
      flags,
      verdict: 'verified_registered',
      note: 'Matched an authentic serial registered in your Super Admin Authentic Serial Registry.',
    };
  }

  if (flags.length > 0) {
    return {
      validFormat: true,
      normalized,
      entropyScore,
      flags,
      verdict: 'suspicious_pattern',
      note: `Warning: suspicious serial indicators detected (${flags.join(', ')}). Confirm directly with the manufacturer.`,
    };
  }

  return {
    validFormat: true,
    normalized,
    entropyScore,
    flags,
    verdict: 'unverified_not_in_registry',
    note: 'Format looks normal, but it is not yet in your Authentic Serial Registry or verified by an external brand API.',
  };
}

export function classifyBanknoteMetrics(input: {
  currency: string;
  sharpnessScore: number;
  colorBalanceScore: number;
  aspectRatioMatch: boolean;
  glarePercent: number;
}): BanknoteOpticalMetrics {
  const currency = String(input.currency ?? 'USD').toUpperCase().slice(0, 6) || 'USD';
  const sharpnessScore = Math.max(0, Math.min(100, Math.round(Number(input.sharpnessScore) || 0)));
  const colorBalanceScore = Math.max(0, Math.min(100, Math.round(Number(input.colorBalanceScore) || 0)));
  const glarePercent = Math.max(0, Math.min(100, Math.round(Number(input.glarePercent) || 0)));
  const aspectRatioMatch = Boolean(input.aspectRatioMatch);

  const aspectBonus = aspectRatioMatch ? 15 : 0;
  const glarePenalty = glarePercent > 28 ? Math.min(25, glarePercent - 20) : 0;
  const overallScore = Math.max(
    0,
    Math.min(100, Math.round(sharpnessScore * 0.45 + colorBalanceScore * 0.4 + aspectBonus - glarePenalty))
  );

  let verdict: BanknoteOpticalMetrics['verdict'] = 'review_manual_checks';
  if (sharpnessScore < 25 || glarePercent > 55) {
    verdict = 'poor_image_quality';
  } else if (overallScore >= 68 && aspectRatioMatch) {
    verdict = 'pass_optical_indicator';
  }

  return {
    currency,
    sharpnessScore,
    colorBalanceScore,
    aspectRatioMatch,
    glarePercent,
    overallScore,
    verdict,
  };
}

export function detectSuspiciousPayload(input: unknown): { suspicious: boolean; reason: string } {
  const visit = (node: unknown, depth: number): string | null => {
    if (depth > 6 || node == null) return null;
    if (typeof node === 'string') {
      const s = node.slice(0, 4000);
      if (/<script\b/i.test(s) || /onerror\s*=|onload\s*=/i.test(s)) return 'xss_probe';
      if (/javascript\s*:/i.test(s)) return 'js_uri_probe';
      if (/\.\.\/|\.\.\\/.test(s)) return 'path_traversal_probe';
      if (/\bunion\s+(all\s+)?select\b|\bdrop\s+table\b/i.test(s)) return 'sqli_probe';
      return null;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = visit(item, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
          return 'nosql_or_proto_injection';
        }
        const hit = visit(v, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  };
  const hit = visit(input, 0);
  return hit ? { suspicious: true, reason: hit } : { suspicious: false, reason: '' };
}

export function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl ?? '').trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function classifyNetworkSignal(input: {
  online: boolean;
  rttMs: number | null;
  downlinkMbps: number | null;
}): { rating: 'Offline' | 'Excellent' | 'Good' | 'Fair' | 'Weak'; color: string } {
  if (!input.online) return { rating: 'Offline', color: 'rose' };
  const rtt = input.rttMs ?? 999;
  const dl = input.downlinkMbps ?? 0;
  if (rtt <= 90 && (dl >= 10 || dl === 0)) return { rating: 'Excellent', color: 'emerald' };
  if (rtt <= 200) return { rating: 'Good', color: 'emerald' };
  if (rtt <= 450) return { rating: 'Fair', color: 'amber' };
  return { rating: 'Weak', color: 'rose' };
}

export const LEGAL_RECOVERY_GUIDES: RecoveryGuideItem[] = [
  {
    id: 'phone',
    category: 'phone',
    title: 'Lost or Stolen Phone Recovery',
    summary: 'Official steps to lock, locate, erase, and report a missing Android or iPhone legally.',
    steps: [
      'Immediately locate and ring/lock the device using Google Find My Device (Android) or Apple Find My (iPhone).',
      'Change your Google or Apple Account password and sign out of the missing phone session.',
      'Contact your mobile carrier to suspend your SIM card and request an official IMEI blacklist block.',
      'File a police report with your phone IMEI (*#06# or original box receipt) so authorities can trace it legally.',
      'Never attempt to confront a suspect alone or use unauthorized tracking tools.',
    ],
    officialLinks: [
      { label: 'Google Find My Device', url: 'https://www.google.com/android/find/' },
      { label: 'Apple Find My / iCloud', url: 'https://www.icloud.com/find/' },
      { label: 'Secure Google Account', url: 'https://myaccount.google.com/security' },
    ],
  },
  {
    id: 'facebook',
    category: 'facebook',
    title: 'Facebook & Meta Account Recovery',
    summary: 'Official Meta tools for hacked, locked, or impersonated Facebook & Instagram accounts.',
    steps: [
      'Use Facebook’s official Hacked Account flow from a device and WiFi network you used before.',
      'Reset your password and immediately remove unfamiliar emails, phone numbers, and logged-in devices.',
      'Turn on Two-Factor Authentication (2FA) using an authenticator app instead of SMS where possible.',
      'If locked out, complete Meta’s official identity verification request directly inside Facebook.',
    ],
    officialLinks: [
      { label: 'Facebook Hacked Account', url: 'https://www.facebook.com/hacked' },
      { label: 'Meta Account Center Security', url: 'https://www.facebook.com/help/203305893040179' },
      { label: 'Instagram Hacked Recovery', url: 'https://help.instagram.com/368191326593075' },
    ],
  },
  {
    id: 'youtube',
    category: 'youtube',
    title: 'YouTube & Google Account Recovery',
    summary: 'Official Google steps to recover a hijacked Gmail, Google account, or YouTube channel.',
    steps: [
      'Run Google Account Recovery immediately and answer using a previously trusted device and location.',
      'Check Security Checkup to revoke unknown third-party app permissions and recovery phones.',
      'If your YouTube channel was hijacked, contact YouTube Creator Support with your Channel URL and creation details.',
      'Enable 2-Step Verification and store offline backup codes securely.',
    ],
    officialLinks: [
      { label: 'Google Account Recovery', url: 'https://accounts.google.com/signin/recovery' },
      { label: 'YouTube Hacked Channel Guide', url: 'https://support.google.com/youtube/answer/76187' },
      { label: 'Google Security Checkup', url: 'https://myaccount.google.com/security-checkup' },
    ],
  },
  {
    id: 'social_media',
    category: 'social_media',
    title: 'WhatsApp, TikTok, X & Telegram Recovery',
    summary: 'Official steps for hijacked messaging and social media accounts.',
    steps: [
      'WhatsApp: re-register your phone number immediately, enable Two-Step Verification PIN, and email support if stolen.',
      'TikTok: report unauthorized access in Settings > Security or via TikTok Feedback Form.',
      'X (Twitter): use the official Compromised Account password reset and revoke connected OAuth apps.',
      'Telegram: open Settings > Devices > Terminate all other sessions and set a Cloud Password (2FA).',
    ],
    officialLinks: [
      { label: 'WhatsApp Stolen Account Help', url: 'https://faq.whatsapp.com/1131652977717250' },
      { label: 'TikTok Hacked Account Help', url: 'https://support.tiktok.com/en/safety-hc/account-and-user-safety/hacked-accounts' },
      { label: 'X Compromised Account Form', url: 'https://help.x.com/en/safety-and-security/x-account-compromised' },
    ],
  },
  {
    id: 'bank',
    category: 'bank',
    title: 'Bank Card & Mobile Money Fraud Recovery',
    summary: 'Urgent official actions if a Visa/Mastercard, bank account, or MoMo wallet is compromised.',
    steps: [
      'Freeze or block your card/wallet immediately using your official bank app or verified emergency hotline.',
      'Request an official reversal/chargeback dispute and save every SMS alert, receipt, and reference ID.',
      'If you suspect a SIM swap, call your telecom operator right away to lock the SIM with ID verification.',
      'Report fraud to your bank fraud desk and local cybercrime police unit within 24 hours.',
    ],
    officialLinks: [
      { label: 'Visa Cardholder Security', url: 'https://usa.visa.com/support/consumer/lost-stolen-card.html' },
      { label: 'Mastercard Zero Liability', url: 'https://www.mastercard.us/en-us/personal/get-support/zero-liability-terms-conditions.html' },
      { label: 'FBI IC3 / Cybercrime Reporting', url: 'https://www.ic3.gov/' },
    ],
  },
  {
    id: 'website',
    category: 'website',
    title: 'Website, Domain & Hosting Recovery',
    summary: 'Official recovery checklist for hacked websites, hijacked DNS, or defaced domains.',
    steps: [
      'Change passwords and turn on 2FA at your domain registrar, DNS provider, hosting panel, and GitHub.',
      'Verify DNS A/CNAME/MX records and enable Registrar Lock / Domain Transfer Lock.',
      'Rotate all server API keys, webhook secrets, database credentials, and SSL certificates.',
      'Inspect Google Search Console security issues and request a re-review after cleaning infected files.',
    ],
    officialLinks: [
      { label: 'Google Hacked Sites Recovery', url: 'https://web.dev/articles/hacked' },
      { label: 'Google Search Console', url: 'https://search.google.com/search-console' },
      { label: 'Cloudflare Security Checklist', url: 'https://developers.cloudflare.com/fundamentals/account/account-security/' },
    ],
  },
];
