import crypto from 'crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';

const FIRESTORE_DATABASE_ID = 'ai-studio-rambupro-e2bbe524-5871-4aeb-a63e-61f498778764';
const PRO_DURATION_DAYS = 30;

if (getApps().length === 0) {
  initializeApp();
}

const db = getFirestore(FIRESTORE_DATABASE_ID);

type PaymentMethod = 'momo' | 'bank';

interface ParsedSms {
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

function normalizeTransactionId(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 80);
}

function toTxDocKey(raw: string): string {
  const norm = normalizeTransactionId(raw);
  return norm.length >= 3 ? `TX_${norm}` : '';
}

function parseNumericAmount(raw: string): number | null {
  const cleaned = String(raw ?? '').trim().replace(/\s+/g, '');
  if (!cleaned) return null;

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

function parsePaymentSms(rawText: string, receivedAtIso: string): ParsedSms {
  const text = String(rawText ?? '').trim().slice(0, 2000);
  const { method, provider } = detectMethodAndProvider(text);
  const { amount, currency } = extractAmountAndCurrency(text);
  const transactionId = extractTransactionId(text);
  const txKey = toTxDocKey(transactionId);

  const phoneMatch = text.match(/(\+?[0-9]{9,15})/);
  const senderPhone = phoneMatch ? phoneMatch[1].replace(/\s+/g, '').slice(0, 40) : '';

  const nameMatch = text.match(
    /(?:from|by|sender|payer)\s*[:\-]?\s*([A-Za-z][A-Za-z\s.'-]{1,50}?)(?=\s+(?:\+?[0-9]{7,}|on\b|at\b|ref\b|tx|txn|trans|financial|new\s+bal|balance|date|\.|\(|$))/i
  );
  const senderName = nameMatch ? nameMatch[1].trim().slice(0, 80) : '';

  const dateMatch = text.match(
    /(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+(?:at\s+)?\d{1,2}:\d{2}(?:\s*[AP]M)?)?)/i
  );
  const smsDate = dateMatch && dateMatch[1] ? dateMatch[1].trim().slice(0, 60) : receivedAtIso;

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

function verifyWebhookSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractIncomingSecret(req: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const headerSecret = req.headers['x-webhook-secret'];
  if (typeof headerSecret === 'string' && headerSecret.trim()) {
    return headerSecret.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function readExistingProUntilMs(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value
  ) {
    const maybeFn = (value as Record<string, unknown>).toMillis;
    if (typeof maybeFn === 'function') {
      return Number(maybeFn.call(value)) || 0;
    }
  }
  return 0;
}

/**
 * Secure HTTP webhook for Android SMS forwarder apps.
 * Protected by process.env.SMS_WEBHOOK_SECRET (never stored in frontend code).
 *
 * Parses MoMo and Bank SMS alerts, matches ONLY pending requests with exact
 * normalized transactionId AND exact amount, approves atomically, extends
 * users/{uid}.proUntil by 30 days, locks usedTransactions/{txKey} forever,
 * notifies the user, and saves unmatched messages in smsInbox for admin review.
 */
export const receivePaymentSms = onRequest({ region: 'europe-west2', cors: false }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const configuredSecret = (process.env.SMS_WEBHOOK_SECRET || '').trim();
  if (!configuredSecret) {
    res.status(503).json({
      ok: false,
      error: 'SMS_WEBHOOK_SECRET environment variable is not configured on this function.',
    });
    return;
  }

  const providedSecret = extractIncomingSecret(req);
  if (!verifyWebhookSecret(providedSecret, configuredSecret)) {
    res.status(401).json({ ok: false, error: 'Unauthorized webhook request.' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawSms = String(
    body.sms ?? body.text ?? body.message ?? body.body ?? body.content ?? ''
  ).trim();

  if (!rawSms) {
    res.status(400).json({ ok: false, error: 'Missing SMS text field (sms / text / message / body).' });
    return;
  }

  const receivedAt =
    typeof body.timestamp === 'string' && body.timestamp.trim()
      ? body.timestamp.trim().slice(0, 60)
      : typeof body.receivedAt === 'string' && body.receivedAt.trim()
        ? body.receivedAt.trim().slice(0, 60)
        : new Date().toISOString();

  const parsed = parsePaymentSms(rawSms, receivedAt);
  const smsRef = db.collection('smsInbox').doc();

  // Optional sender override from forwarder payload when SMS omits sender phone
  const senderPhone =
    parsed.senderPhone ||
    (typeof body.sender === 'string' ? body.sender.trim().slice(0, 40) : '');

  try {
    const result = await db.runTransaction(async (tx) => {
      // Missing transaction ID or amount: cannot auto-approve safely -> unmatched
      if (!parsed.txKey || parsed.amount === null || parsed.amount <= 0) {
        tx.set(smsRef, {
          method: parsed.method,
          provider: parsed.provider,
          amount: parsed.amount,
          currency: parsed.currency,
          sender_name: parsed.senderName,
          sender_phone: senderPhone,
          transaction_id: parsed.transactionId,
          tx_key: parsed.txKey,
          sms_date: parsed.smsDate,
          raw_text: parsed.rawText,
          status: 'unmatched',
          matched_request_id: '',
          created_at: FieldValue.serverTimestamp(),
        });
        return { status: 'unmatched' as const, smsId: smsRef.id };
      }

      const usedRef = db.collection('usedTransactions').doc(parsed.txKey);
      const usedSnap = await tx.get(usedRef);
      if (usedSnap.exists) {
        tx.set(smsRef, {
          method: parsed.method,
          provider: parsed.provider,
          amount: parsed.amount,
          currency: parsed.currency,
          sender_name: parsed.senderName,
          sender_phone: senderPhone,
          transaction_id: parsed.transactionId,
          tx_key: parsed.txKey,
          sms_date: parsed.smsDate,
          raw_text: parsed.rawText,
          status: 'duplicate',
          matched_request_id: '',
          created_at: FieldValue.serverTimestamp(),
        });
        return { status: 'duplicate' as const, smsId: smsRef.id };
      }

      const reqRef = db.collection('paymentRequests').doc(parsed.txKey);
      const reqSnap = await tx.get(reqRef);

      if (reqSnap.exists) {
        const reqData = reqSnap.data() || {};
        const reqStatus = String(reqData.status ?? '');
        const reqTxNorm = normalizeTransactionId(String(reqData.transaction_id ?? ''));
        const reqAmount = Number(reqData.amount ?? 0);
        const userId = String(reqData.user_id ?? '');

        const exactMatch =
          reqStatus === 'pending' &&
          userId.length > 0 &&
          reqTxNorm === parsed.transactionId &&
          Number.isFinite(reqAmount) &&
          Math.abs(reqAmount - parsed.amount) < 0.005;

        if (exactMatch) {
          const userRef = db.collection('users').doc(userId);
          const userSnap = await tx.get(userRef);
          const nowMs = Date.now();
          const currentProMs = userSnap.exists
            ? readExistingProUntilMs(userSnap.data()?.proUntil)
            : 0;
          const baseMs = currentProMs > nowMs ? currentProMs : nowMs;
          const nextProUntil = new Date(baseMs + PRO_DURATION_DAYS * 86400 * 1000);

          tx.update(reqRef, {
            status: 'approved',
            auto_approved: true,
            matched_sms_id: smsRef.id,
            admin_note: `Auto-approved from ${parsed.provider} SMS (${parsed.transactionId}).`,
            updated_at: FieldValue.serverTimestamp(),
          });

          if (userSnap.exists) {
            tx.update(userRef, {
              proUntil: Timestamp.fromDate(nextProUntil),
              updated_at: FieldValue.serverTimestamp(),
            });
          } else {
            tx.set(userRef, {
              user_id: userId,
              email: String(reqData.email ?? '').slice(0, 254),
              proUntil: Timestamp.fromDate(nextProUntil),
              pro_code: null,
              gen_count_date: new Date(nowMs).toISOString().slice(0, 10),
              gen_count_today: 0,
              updated_at: FieldValue.serverTimestamp(),
            });
          }

          tx.set(usedRef, {
            tx_key: parsed.txKey,
            transaction_id: parsed.transactionId,
            payment_request_id: reqRef.id,
            user_id: userId,
            amount: reqAmount,
            method: reqData.method === 'bank' ? 'bank' : reqData.method === 'momo' ? 'momo' : parsed.method,
            used_at: FieldValue.serverTimestamp(),
          });

          tx.set(smsRef, {
            method: parsed.method,
            provider: parsed.provider,
            amount: parsed.amount,
            currency: parsed.currency,
            sender_name: parsed.senderName,
            sender_phone: senderPhone,
            transaction_id: parsed.transactionId,
            tx_key: parsed.txKey,
            sms_date: parsed.smsDate,
            raw_text: parsed.rawText,
            status: 'matched',
            matched_request_id: reqRef.id,
            created_at: FieldValue.serverTimestamp(),
          });

          const notifRef = db.collection('notifications').doc();
          tx.set(notifRef, {
            user_id: userId,
            title: 'RAMBU PRO Activated',
            message: `Your ${parsed.provider} payment (${parsed.transactionId}) was verified automatically. Pro is active until ${nextProUntil.toISOString().slice(0, 10)}.`,
            kind: 'payment_approved',
            read: false,
            created_at: FieldValue.serverTimestamp(),
          });

          return {
            status: 'matched' as const,
            smsId: smsRef.id,
            requestId: reqRef.id,
            userId,
            proUntil: nextProUntil.toISOString(),
          };
        }
      }

      // No exact pending match -> save in smsInbox for admin manual check
      tx.set(smsRef, {
        method: parsed.method,
        provider: parsed.provider,
        amount: parsed.amount,
        currency: parsed.currency,
        sender_name: parsed.senderName,
        sender_phone: senderPhone,
        transaction_id: parsed.transactionId,
        tx_key: parsed.txKey,
        sms_date: parsed.smsDate,
        raw_text: parsed.rawText,
        status: 'unmatched',
        matched_request_id: '',
        created_at: FieldValue.serverTimestamp(),
      });
      return { status: 'unmatched' as const, smsId: smsRef.id };
    });

    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    console.error('receivePaymentSms failed:', err);
    res.status(500).json({ ok: false, error: 'Failed to process payment SMS.' });
  }
});
