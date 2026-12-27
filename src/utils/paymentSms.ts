export type PaymentMethod = 'momo' | 'bank';

export interface ParsedPaymentSms {
  method: PaymentMethod | 'unknown';
  provider: string;
  amount: number | null;
  currency: string;
  senderName: string;
  senderPhone: string;
  transactionId: string;
  txKey: string;
  smsDate: string;
  rawText: string;
}

export interface MatchablePaymentRequest {
  id: string;
  user_id: string;
  transaction_id: string;
  amount: number;
  status: string;
  method?: string;
}

/**
 * Normalizes a transaction ID / bank reference into uppercase alphanumeric chars
 * so comparisons and Firestore uniqueness keys are case- and spacing-insensitive.
 */
export function normalizeTransactionId(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 80);
}

/**
 * Builds the canonical Firestore document ID used for both paymentRequests and usedTransactions.
 * Always matches ^[a-zA-Z0-9_-]{4,84}$.
 */
export function toTxDocKey(raw: string): string {
  const norm = normalizeTransactionId(raw);
  return norm.length >= 3 ? `TX_${norm}` : '';
}

function parseNumericAmount(raw: string): number | null {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '');
  if (!cleaned) return null;

  // Handle thousand separators like 25,000 or 25,000.50 or 25.000,50
  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const decimals = cleaned.slice(lastComma + 1);
    normalized = decimals.length === 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  }

  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function detectMethodAndProvider(text: string): { method: PaymentMethod | 'unknown'; provider: string } {
  const lower = text.toLowerCase();

  // Mobile Money providers
  if (/\bm-?pesa\b/.test(lower) || /^[a-z]{2,4}[0-9][a-z0-9]{5,18}\s+confirmed\b/.test(lower)) {
    return { method: 'momo', provider: 'M-Pesa' };
  }
  if (/\bmtn\b|\bmomo\b/.test(lower) || /\bfinancial\s+transaction\s+id\b/.test(lower)) {
    return { method: 'momo', provider: 'MTN MoMo' };
  }
  if (/\bairtel\s*money\b|\bairtelmoney\b/.test(lower)) return { method: 'momo', provider: 'Airtel Money' };
  if (/\btigo\s*pesa\b|\bmixx\s*by\s*yas\b|\byas\b/.test(lower)) return { method: 'momo', provider: 'Mixx / Tigo Pesa' };
  if (/\bhalopesa\b|\bhalo\s*pesa\b/.test(lower)) return { method: 'momo', provider: 'HaloPesa' };
  if (/\bvodafone\s*cash\b|\btelecel\s*cash\b/.test(lower)) return { method: 'momo', provider: 'Vodafone Cash' };
  if (/\borange\s*money\b/.test(lower)) return { method: 'momo', provider: 'Orange Money' };
  if (/\bmobile\s*money\b/.test(lower)) return { method: 'momo', provider: 'Mobile Money' };

  // Bank providers
  if (/\bcrdb\b/.test(lower)) return { method: 'bank', provider: 'CRDB Bank' };
  if (/\bnmb\b/.test(lower)) return { method: 'bank', provider: 'NMB Bank' };
  if (/\bequity\b/.test(lower)) return { method: 'bank', provider: 'Equity Bank' };
  if (/\bkcb\b/.test(lower)) return { method: 'bank', provider: 'KCB Bank' };
  if (/\bstanbic\b/.test(lower)) return { method: 'bank', provider: 'Stanbic Bank' };
  if (/\babsa\b/.test(lower)) return { method: 'bank', provider: 'Absa Bank' };
  if (/\bgtbank\b|\bguaranty\s*trust\b/.test(lower)) return { method: 'bank', provider: 'GTBank' };
  if (/\baccess\s*bank\b/.test(lower)) return { method: 'bank', provider: 'Access Bank' };
  if (/\bzenith\b/.test(lower)) return { method: 'bank', provider: 'Zenith Bank' };
  if (/\bexim\b/.test(lower)) return { method: 'bank', provider: 'Exim Bank' };
  if (/\bnbc\b/.test(lower)) return { method: 'bank', provider: 'NBC Bank' };
  if (/\bbank\b|\bcredited\b|\bdeposit\b|\baccount\b|\btransfer\b|\bwire\b|\bref\b/.test(lower)) {
    return { method: 'bank', provider: 'Bank Transfer' };
  }

  return { method: 'unknown', provider: 'Unknown' };
}

function extractAmountAndCurrency(text: string): { amount: number | null; currency: string } {
  const codePattern =
    'SSP|TZS|TSH|USD|KES|UGX|GHS|NGN|RWF|ZAR|EGP|MAD|DZD|TND|SDG|ETB|BIF|CDF|ZMW|ZWL|ZWG|MWK|MZN|AOA|BWP|NAD|XOF|XAF|EUR|GBP|AED|SAR|INR|CAD|AUD|JPY|CNY';
  const patterns: RegExp[] = [
    new RegExp(
      `(?:received|credited|deposited|credit\\s*of|amount|amt|payment\\s*of|paid|sent(?:\\s+you)?)\\s*[:\\-]?\\s*(${codePattern}|\\$|€|£)?\\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\\s*(${codePattern})?`,
      'i'
    ),
    new RegExp(
      `\\b(${codePattern}|\\$|€|£)\\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)`,
      'i'
    ),
    new RegExp(
      `([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\\s*(${codePattern})\\b`,
      'i'
    ),
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const rawCur = (m[1] && !/^[0-9]/.test(m[1]) ? m[1] : m[3] || m[2] || '').toUpperCase();
    const rawNum = /^[0-9]/.test(m[1] || '') ? m[1] : m[2];
    const parsed = parseNumericAmount(rawNum || '');
    if (parsed !== null) {
      let cur = 'USD';
      if (rawCur === '$' || rawCur === 'USD') cur = 'USD';
      else if (rawCur === '€' || rawCur === 'EUR') cur = 'EUR';
      else if (rawCur === '£' || rawCur === 'GBP') cur = 'GBP';
      else if (rawCur === 'TSH') cur = 'TZS';
      else if (/^[A-Z]{3}$/.test(rawCur)) cur = rawCur;
      return { amount: parsed, currency: cur };
    }
  }
  return { amount: null, currency: 'USD' };
}

function extractTransactionId(text: string): string {
  const labeledPatterns: RegExp[] = [
    /(?:transaction\s*id|trans(?:action)?\s*(?:id|no|ref)?|txn\s*(?:id|ref|no)?|financial\s*transaction\s*id|reference(?:\s*(?:id|no|number))?|ref(?:\s*(?:id|no))?|receipt(?:\s*no)?|ft\s*no)\s*[:#.\-]?\s*([A-Z0-9][A-Z0-9\-]{2,40})/i,
    /^([A-Z]{2,4}[0-9][A-Z0-9]{5,18})\s+(?:confirmed|you\s+have)/i,
    /\b([A-Z]{2,4}[0-9]{6,}[A-Z0-9]{0,8})\b/,
  ];

  for (const re of labeledPatterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const candidate = normalizeTransactionId(m[1]);
      if (candidate.length >= 4 && !/^(FROM|YOUR|DATE|TIME|BANK|MOMO|CASH|PAID)$/.test(candidate)) {
        return candidate;
      }
    }
  }
  return '';
}

function extractSender(text: string): { senderName: string; senderPhone: string } {
  const phoneMatch = text.match(/(\+?[0-9]{9,15})/);
  const senderPhone = phoneMatch ? phoneMatch[1].replace(/\s+/g, '').slice(0, 40) : '';

  const nameMatch = text.match(
    /(?:from|by|sender|payer)\s*[:\-]?\s*([A-Za-z][A-Za-z\s.'-]{1,50}?)(?=\s+(?:\+?[0-9]{7,}|on\b|at\b|ref\b|tx|txn|trans|financial|new\s+bal|balance|date|\.|\(|$))/i
  );
  const senderName = nameMatch ? nameMatch[1].trim().slice(0, 80) : '';

  return { senderName, senderPhone };
}

function extractSmsDate(text: string, fallbackIso: string): string {
  const dateMatch = text.match(
    /(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+(?:at\s+)?\d{1,2}:\d{2}(?:\s*[AP]M)?)?)/i
  );
  if (dateMatch && dateMatch[1]) {
    return dateMatch[1].trim().slice(0, 60);
  }
  return fallbackIso;
}

/**
 * Parses incoming MoMo or Bank payment SMS alert text into structured fields.
 */
export function parsePaymentSms(
  rawText: string,
  receivedAtIso: string = new Date().toISOString()
): ParsedPaymentSms {
  const text = String(rawText ?? '').trim().slice(0, 2000);
  const { method, provider } = detectMethodAndProvider(text);
  const { amount, currency } = extractAmountAndCurrency(text);
  const transactionId = extractTransactionId(text);
  const txKey = toTxDocKey(transactionId);
  const { senderName, senderPhone } = extractSender(text);
  const smsDate = extractSmsDate(text, receivedAtIso);

  return {
    method,
    provider,
    amount,
    currency,
    senderName,
    senderPhone,
    transactionId,
    txKey,
    smsDate,
    rawText: text,
  };
}

/**
 * Strict exact-match rule:
 * Matches ONLY a pending request with EXACT normalized transactionId AND EXACT amount.
 * Never approves on fuzzy matches, partial refs, or screenshots alone.
 */
export function matchPendingPaymentRequest<T extends MatchablePaymentRequest>(
  parsed: ParsedPaymentSms,
  pendingRequests: T[]
): T | null {
  const smsTx = normalizeTransactionId(parsed.transactionId);
  if (!smsTx || smsTx.length < 3 || parsed.amount === null || parsed.amount <= 0) {
    return null;
  }

  for (const req of pendingRequests) {
    if (req.status !== 'pending') continue;
    const reqTx = normalizeTransactionId(req.transaction_id);
    if (!reqTx || reqTx !== smsTx) continue;
    const reqAmount = Number(req.amount);
    if (!Number.isFinite(reqAmount) || reqAmount <= 0) continue;
    if (Math.abs(reqAmount - parsed.amount) < 0.005) {
      return req;
    }
  }
  return null;
}

export function validateCheckoutRequestInput(input: {
  method: PaymentMethod;
  name: string;
  phone: string;
  amount: number;
  transactionId: string;
}): string | null {
  if (input.method !== 'momo' && input.method !== 'bank') {
    return 'Select MoMo or Bank as your payment method.';
  }
  if (String(input.name ?? '').trim().length < 2) {
    return 'Enter your full name.';
  }
  if (String(input.phone ?? '').trim().length < 5) {
    return input.method === 'bank'
      ? 'Enter your contact phone number.'
      : 'Enter a valid MoMo phone number.';
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return 'Enter the exact amount you sent (greater than 0).';
  }
  if (normalizeTransactionId(input.transactionId).length < 3) {
    return 'Enter the exact transaction ID / bank reference (at least 3 letters/digits).';
  }
  return null;
}
