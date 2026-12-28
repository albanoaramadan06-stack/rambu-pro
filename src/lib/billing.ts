import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  AppNotificationRecord,
  PaymentAccountRecord,
  PaymentRequestRecord,
  ProCodeRecord,
  SmsInboxRecord,
  UserBillingRecord,
} from '../types';
import {
  FREE_DAILY_LIMIT,
  PRO_DURATION_DAYS,
  PRO_PRICE_USD,
  generateProCode,
  getTodayKey,
  isProActive,
  normalizeProCode,
} from '../utils/billing';
import {
  matchPendingPaymentRequest,
  normalizeTransactionId,
  parsePaymentSms,
  toTxDocKey,
  validateCheckoutRequestInput,
  type PaymentMethod,
} from '../utils/paymentSms';

function toIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function toNullableIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function mapBilling(userId: string, data: Record<string, unknown>): UserBillingRecord {
  return {
    user_id: String(data.user_id ?? userId),
    email: String(data.email ?? ''),
    proUntil: toNullableIso(data.proUntil),
    pro_code: typeof data.pro_code === 'string' && data.pro_code ? data.pro_code : null,
    gen_count_date: String(data.gen_count_date ?? getTodayKey()),
    gen_count_today: Number(data.gen_count_today ?? 0) || 0,
    updated_at: toIso(data.updated_at),
  };
}

function mapPaymentRequest(id: string, data: Record<string, unknown>): PaymentRequestRecord {
  const txId = String(data.transaction_id ?? '');
  return {
    id,
    user_id: String(data.user_id ?? ''),
    email: String(data.email ?? ''),
    name: String(data.name ?? ''),
    method: data.method === 'bank' ? 'bank' : 'momo',
    phone: String(data.phone ?? ''),
    transaction_id: txId,
    tx_key: String(data.tx_key ?? toTxDocKey(txId)),
    amount: Number(data.amount ?? PRO_PRICE_USD),
    currency: String(data.currency ?? 'USD'),
    plan: String(data.plan ?? 'pro_30d'),
    status:
      data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending',
    auto_approved: Boolean(data.auto_approved),
    matched_sms_id: String(data.matched_sms_id ?? ''),
    pro_code: String(data.pro_code ?? ''),
    admin_note: String(data.admin_note ?? ''),
    created_at: toIso(data.created_at),
    updated_at: toIso(data.updated_at),
  };
}

function mapPaymentAccount(id: string, data: Record<string, unknown>): PaymentAccountRecord {
  return {
    id,
    method: data.method === 'bank' ? 'bank' : 'momo',
    provider: String(data.provider ?? ''),
    account_name: String(data.account_name ?? ''),
    account_number: String(data.account_number ?? ''),
    currency: String(data.currency ?? 'USD'),
    instructions: String(data.instructions ?? ''),
    active: data.active !== false,
    updated_at: toIso(data.updated_at),
  };
}

function mapSmsInbox(id: string, data: Record<string, unknown>): SmsInboxRecord {
  const statusRaw = String(data.status ?? 'unmatched');
  const status: SmsInboxRecord['status'] =
    statusRaw === 'matched' || statusRaw === 'duplicate' || statusRaw === 'reviewed'
      ? statusRaw
      : 'unmatched';
  return {
    id,
    method:
      data.method === 'momo' || data.method === 'bank' ? data.method : 'unknown',
    provider: String(data.provider ?? 'Unknown'),
    amount: typeof data.amount === 'number' && Number.isFinite(data.amount) ? data.amount : null,
    currency: String(data.currency ?? 'USD'),
    sender_name: String(data.sender_name ?? ''),
    sender_phone: String(data.sender_phone ?? ''),
    transaction_id: String(data.transaction_id ?? ''),
    tx_key: String(data.tx_key ?? ''),
    sms_date: String(data.sms_date ?? ''),
    raw_text: String(data.raw_text ?? ''),
    status,
    matched_request_id: String(data.matched_request_id ?? ''),
    created_at: toIso(data.created_at),
  };
}

function mapNotification(id: string, data: Record<string, unknown>): AppNotificationRecord {
  const kindRaw = String(data.kind ?? 'info');
  const kind: AppNotificationRecord['kind'] =
    kindRaw === 'payment_approved' || kindRaw === 'payment_rejected' ? kindRaw : 'info';
  return {
    id,
    user_id: String(data.user_id ?? ''),
    title: String(data.title ?? ''),
    message: String(data.message ?? ''),
    kind,
    read: Boolean(data.read),
    created_at: toIso(data.created_at),
  };
}

function mapProCode(id: string, data: Record<string, unknown>): ProCodeRecord {
  return {
    code: String(data.code ?? id),
    duration_days: Number(data.duration_days ?? PRO_DURATION_DAYS),
    request_id: String(data.request_id ?? ''),
    created_by: String(data.created_by ?? ''),
    used: Boolean(data.used),
    redeemed_by: String(data.redeemed_by ?? ''),
    created_at: toIso(data.created_at),
    used_at: toNullableIso(data.used_at),
  };
}

function computeExtendedProUntil(existingProUntil: unknown): Date {
  const nowMs = Date.now();
  let currentMs = 0;
  if (existingProUntil instanceof Timestamp) {
    currentMs = existingProUntil.toMillis();
  } else if (typeof existingProUntil === 'string') {
    const parsed = Date.parse(existingProUntil);
    if (Number.isFinite(parsed)) currentMs = parsed;
  } else if (
    typeof existingProUntil === 'object' &&
    existingProUntil !== null &&
    'toMillis' in existingProUntil &&
    typeof (existingProUntil as { toMillis: () => number }).toMillis === 'function'
  ) {
    currentMs = (existingProUntil as { toMillis: () => number }).toMillis();
  }
  const baseMs = currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + PRO_DURATION_DAYS * 86400 * 1000);
}

export async function getUserBilling(userId: string, email: string): Promise<UserBillingRecord> {
  const ref = doc(db, 'users', userId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    const today = getTodayKey();
    const initial: UserBillingRecord = {
      user_id: userId,
      email: email.slice(0, 254),
      proUntil: null,
      pro_code: null,
      gen_count_date: today,
      gen_count_today: 0,
    };
    try {
      await setDoc(ref, {
        user_id: initial.user_id,
        email: initial.email,
        proUntil: null,
        pro_code: null,
        gen_count_date: today,
        gen_count_today: 0,
        updated_at: serverTimestamp(),
      });
    } catch {
      // Return safe default if offline or transient error
    }
    return initial;
  }
  return mapBilling(userId, snap.data());
}

/**
 * Increments the user's daily free generation count after a successful build.
 * Pro users are never limited or decremented.
 */
export async function recordGenerationUsage(
  userId: string,
  email: string,
  current: UserBillingRecord | null
): Promise<UserBillingRecord> {
  const today = getTodayKey();
  const billing = current ?? (await getUserBilling(userId, email));
  if (isProActive(billing.proUntil)) {
    return billing;
  }
  const nextCount =
    billing.gen_count_date === today ? Math.max(0, billing.gen_count_today) + 1 : 1;

  const ref = doc(db, 'users', userId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      user_id: userId,
      email: email.slice(0, 254),
      proUntil: null,
      pro_code: null,
      gen_count_date: today,
      gen_count_today: 1,
      updated_at: serverTimestamp(),
    });
    return {
      ...billing,
      gen_count_date: today,
      gen_count_today: 1,
    };
  }

  await updateDoc(ref, {
    gen_count_date: today,
    gen_count_today: nextCount,
    updated_at: serverTimestamp(),
  });
  return {
    ...billing,
    gen_count_date: today,
    gen_count_today: nextCount,
  };
}

/**
 * Submits a MoMo or Bank payment request keyed by canonical tx_key.
 * Firestore rules reject duplicates atomically across all users and against
 * permanently locked usedTransactions documents.
 */
export async function submitPaymentRequest(input: {
  userId: string;
  email: string;
  name: string;
  method?: PaymentMethod;
  phone: string;
  amount?: number;
  currency?: string;
  transactionId: string;
}): Promise<{ request?: PaymentRequestRecord; error?: string }> {
  const method: PaymentMethod = input.method === 'bank' ? 'bank' : 'momo';
  const amount =
    typeof input.amount === 'number' && Number.isFinite(input.amount)
      ? Math.round(input.amount * 100) / 100
      : PRO_PRICE_USD;
  const currency = (input.currency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD';
  const txClean = input.transactionId.trim().slice(0, 80);

  const validationErr = validateCheckoutRequestInput({
    method,
    name: input.name,
    phone: input.phone,
    amount,
    transactionId: txClean,
  });
  if (validationErr) return { error: validationErr };

  const txKey = toTxDocKey(txClean);
  if (!txKey) {
    return { error: 'Enter a valid transaction ID / bank reference.' };
  }

  try {
    const reqRef = doc(db, 'paymentRequests', txKey);
    await setDoc(reqRef, {
      user_id: input.userId,
      email: input.email.trim().slice(0, 254),
      name: input.name.trim().slice(0, 100),
      method,
      phone: input.phone.trim().slice(0, 40),
      transaction_id: txClean,
      tx_key: txKey,
      amount,
      currency,
      plan: 'pro_30d',
      status: 'pending',
      auto_approved: false,
      matched_sms_id: '',
      pro_code: '',
      admin_note: '',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      request: {
        id: txKey,
        user_id: input.userId,
        email: input.email.trim(),
        name: input.name.trim(),
        method,
        phone: input.phone.trim(),
        transaction_id: txClean,
        tx_key: txKey,
        amount,
        currency,
        plan: 'pro_30d',
        status: 'pending',
        auto_approved: false,
        matched_sms_id: '',
        pro_code: '',
        admin_note: '',
        created_at: nowIso,
        updated_at: nowIso,
      },
    };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      code === 'permission-denied' ||
      code === 'already-exists' ||
      msg.toLowerCase().includes('insufficient permissions') ||
      msg.toLowerCase().includes('already exists')
    ) {
      return {
        error:
          'This transaction ID has already been submitted or used. Each reference can only be used once.',
      };
    }
    return {
      error: msg || 'Could not submit payment request.',
    };
  }
}

export async function listMyPaymentRequests(userId: string): Promise<PaymentRequestRecord[]> {
  const q = query(
    collection(db, 'paymentRequests'),
    where('user_id', '==', userId),
    limit(20)
  );
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => mapPaymentRequest(d.id, d.data()));
  list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return list;
}

export async function listPaymentAccounts(): Promise<PaymentAccountRecord[]> {
  const q = query(collection(db, 'paymentAccounts'), limit(50));
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => mapPaymentAccount(d.id, d.data()));
  list.sort((a, b) => a.provider.localeCompare(b.provider));
  return list;
}

export async function adminSavePaymentAccount(input: {
  id?: string;
  method: PaymentMethod;
  provider: string;
  account_name: string;
  account_number: string;
  currency: string;
  instructions: string;
  active: boolean;
}): Promise<{ account?: PaymentAccountRecord; error?: string }> {
  const provider = input.provider.trim().slice(0, 80);
  const accountName = input.account_name.trim().slice(0, 100);
  const accountNumber = input.account_number.trim().slice(0, 80);
  const currency = input.currency.trim().toUpperCase().slice(0, 12) || 'USD';
  const instructions = input.instructions.trim().slice(0, 400);

  if (!provider || !accountName || accountNumber.length < 3) {
    return { error: 'Provider, account name, and number/account are required.' };
  }

  try {
    const colRef = collection(db, 'paymentAccounts');
    const docRef = input.id ? doc(colRef, input.id) : doc(colRef);
    const payload = {
      method: input.method === 'bank' ? 'bank' : 'momo',
      provider,
      account_name: accountName,
      account_number: accountNumber,
      currency,
      instructions,
      active: Boolean(input.active),
      updated_at: serverTimestamp(),
    };
    await setDoc(docRef, payload);
    return {
      account: {
        id: docRef.id,
        method: payload.method as PaymentMethod,
        provider,
        account_name: accountName,
        account_number: accountNumber,
        currency,
        instructions,
        active: payload.active,
        updated_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to save payment account.',
    };
  }
}

export async function adminDeletePaymentAccount(accountId: string): Promise<{ error?: string }> {
  try {
    await deleteDoc(doc(db, 'paymentAccounts', accountId));
    return {};
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to delete payment account.',
    };
  }
}

export async function listExchangeRates(): Promise<Record<string, number>> {
  const q = query(collection(db, 'exchangeRates'), limit(250));
  const snap = await getDocs(q);
  const rates: Record<string, number> = {};
  for (const d of snap.docs) {
    const data = d.data();
    const code = String(data.code ?? d.id).trim().toUpperCase();
    const rate = Number(data.rate_per_usd);
    if (/^[A-Z]{3}$/.test(code) && Number.isFinite(rate) && rate > 0) {
      rates[code] = rate;
    }
  }
  return rates;
}

export async function adminSaveExchangeRate(
  rawCode: string,
  rawRate: number
): Promise<{ code?: string; rate?: number; error?: string }> {
  const code = String(rawCode ?? '').trim().toUpperCase();
  const rate = Number(rawRate);
  if (!/^[A-Z]{3}$/.test(code)) {
    return { error: 'Select a valid 3-letter currency code.' };
  }
  if (code === 'USD') {
    return { error: 'USD is the base currency (always 1 USD = 1 USD).' };
  }
  if (!Number.isFinite(rate) || rate <= 0 || rate > 1_000_000_000) {
    return { error: 'Enter a valid exchange rate greater than 0.' };
  }

  try {
    const rounded = Math.round(rate * 10000) / 10000;
    await setDoc(doc(db, 'exchangeRates', code), {
      code,
      rate_per_usd: rounded,
      updated_at: serverTimestamp(),
    });
    return { code, rate: rounded };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to save exchange rate.',
    };
  }
}

export async function adminDeleteExchangeRate(rawCode: string): Promise<{ error?: string }> {
  const code = String(rawCode ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return { error: 'Invalid currency code.' };
  try {
    await deleteDoc(doc(db, 'exchangeRates', code));
    return {};
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to delete exchange rate.',
    };
  }
}

export async function listMyNotifications(userId: string): Promise<AppNotificationRecord[]> {
  const q = query(
    collection(db, 'notifications'),
    where('user_id', '==', userId),
    limit(20)
  );
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => mapNotification(d.id, d.data()));
  list.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return list;
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch {
    // Non-fatal
  }
}

export async function redeemProCode(
  userId: string,
  email: string,
  rawCode: string
): Promise<{ billing?: UserBillingRecord; durationDays?: number; error?: string }> {
  const code = normalizeProCode(rawCode);
  if (code.length < 6 || !/^[A-Z0-9-]+$/.test(code)) {
    return { error: 'Enter a valid Pro code (e.g. RAMBU-XXXX-XXXX).' };
  }

  try {
    const codeRef = doc(db, 'proCodes', code);
    const codeSnap = await getDoc(codeRef);
    if (!codeSnap.exists()) {
      return { error: 'Pro code not found. Double-check your code and try again.' };
    }
    const codeData = codeSnap.data();
    if (codeData.used) {
      return { error: 'This Pro code has already been redeemed.' };
    }

    const rawDays = Number(codeData.duration_days);
    const durationDays =
      rawDays === 7 || rawDays === 30 || rawDays === 365 ? rawDays : PRO_DURATION_DAYS;

    const current = await getUserBilling(userId, email);
    const proUntilDate = new Date(Date.now() + durationDays * 86400 * 1000);
    const userRef = doc(db, 'users', userId);

    const batch = writeBatch(db);
    batch.update(codeRef, {
      used: true,
      redeemed_by: userId,
      used_at: serverTimestamp(),
    });
    batch.update(userRef, {
      proUntil: Timestamp.fromDate(proUntilDate),
      pro_code: code,
      updated_at: serverTimestamp(),
    });
    await batch.commit();

    return {
      durationDays,
      billing: {
        ...current,
        proUntil: proUntilDate.toISOString(),
        pro_code: code,
        updated_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to redeem Pro code.',
    };
  }
}

export async function adminListPaymentRequests(): Promise<{
  requests: PaymentRequestRecord[];
  error?: string;
}> {
  try {
    const q = query(collection(db, 'paymentRequests'), limit(150));
    const snap = await getDocs(q);
    const requests = snap.docs.map((d) => mapPaymentRequest(d.id, d.data()));
    requests.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return { requests };
  } catch (err) {
    return {
      requests: [],
      error: err instanceof Error ? err.message : 'Failed to load payment requests.',
    };
  }
}

export async function adminListSmsInbox(): Promise<SmsInboxRecord[]> {
  const q = query(collection(db, 'smsInbox'), limit(100));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => mapSmsInbox(d.id, d.data()));
  items.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return items;
}

export async function adminUpdateSmsStatus(
  smsId: string,
  status: SmsInboxRecord['status'],
  matchedRequestId = ''
): Promise<{ error?: string }> {
  try {
    await updateDoc(doc(db, 'smsInbox', smsId), {
      status,
      matched_request_id: matchedRequestId.slice(0, 128),
    });
    return {};
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to update SMS status.',
    };
  }
}

/**
 * Admin-only SMS parser & exact matcher tester inside Admin panel.
 * Uses the exact same matching rule as the receivePaymentSms Cloud Function:
 * exact normalized transactionId AND exact amount.
 */
export async function adminProcessIncomingSms(
  rawText: string,
  pendingRequests: PaymentRequestRecord[]
): Promise<{
  status: 'matched' | 'unmatched' | 'duplicate';
  message: string;
  matchedRequestId?: string;
  error?: string;
}> {
  const text = rawText.trim();
  if (!text) {
    return { status: 'unmatched', message: 'Paste an SMS message first.', error: 'Empty SMS text.' };
  }

  try {
    const parsed = parsePaymentSms(text);
    const smsRef = doc(collection(db, 'smsInbox'));

    if (!parsed.txKey || parsed.amount === null || parsed.amount <= 0) {
      await setDoc(smsRef, {
        method: parsed.method,
        provider: parsed.provider,
        amount: parsed.amount,
        currency: parsed.currency,
        sender_name: parsed.senderName,
        sender_phone: parsed.senderPhone,
        transaction_id: parsed.transactionId,
        tx_key: parsed.txKey,
        sms_date: parsed.smsDate,
        raw_text: parsed.rawText,
        status: 'unmatched',
        matched_request_id: '',
        created_at: serverTimestamp(),
      });
      return {
        status: 'unmatched',
        message: 'Saved to Unmatched SMS (missing clear transaction ID or amount).',
      };
    }

    // Check permanent used transaction lock first
    const usedRef = doc(db, 'usedTransactions', parsed.txKey);
    const usedSnap = await getDoc(usedRef);
    if (usedSnap.exists()) {
      await setDoc(smsRef, {
        method: parsed.method,
        provider: parsed.provider,
        amount: parsed.amount,
        currency: parsed.currency,
        sender_name: parsed.senderName,
        sender_phone: parsed.senderPhone,
        transaction_id: parsed.transactionId,
        tx_key: parsed.txKey,
        sms_date: parsed.smsDate,
        raw_text: parsed.rawText,
        status: 'duplicate',
        matched_request_id: '',
        created_at: serverTimestamp(),
      });
      return {
        status: 'duplicate',
        message: `Duplicate transaction ${parsed.transactionId} rejected and logged.`,
      };
    }

    const matched = matchPendingPaymentRequest(parsed, pendingRequests);
    if (!matched) {
      await setDoc(smsRef, {
        method: parsed.method,
        provider: parsed.provider,
        amount: parsed.amount,
        currency: parsed.currency,
        sender_name: parsed.senderName,
        sender_phone: parsed.senderPhone,
        transaction_id: parsed.transactionId,
        tx_key: parsed.txKey,
        sms_date: parsed.smsDate,
        raw_text: parsed.rawText,
        status: 'unmatched',
        matched_request_id: '',
        created_at: serverTimestamp(),
      });
      return {
        status: 'unmatched',
        message: `No pending request matched exact TX ${parsed.transactionId} & amount ${parsed.amount}. Saved to Unmatched SMS.`,
      };
    }

    const userRef = doc(db, 'users', matched.user_id);
    const userSnap = await getDoc(userRef);
    const nextProUntil = computeExtendedProUntil(userSnap.exists() ? userSnap.data().proUntil : null);

    const batch = writeBatch(db);
    batch.update(doc(db, 'paymentRequests', matched.id), {
      status: 'approved',
      auto_approved: true,
      matched_sms_id: smsRef.id,
      admin_note: `Auto-approved from ${parsed.provider} SMS (${parsed.transactionId}).`.slice(0, 300),
      updated_at: serverTimestamp(),
    });

    if (userSnap.exists()) {
      batch.update(userRef, {
        proUntil: Timestamp.fromDate(nextProUntil),
        pro_code: userSnap.data().pro_code ?? null,
        updated_at: serverTimestamp(),
      });
    } else {
      batch.set(userRef, {
        user_id: matched.user_id,
        email: matched.email.slice(0, 254),
        proUntil: Timestamp.fromDate(nextProUntil),
        pro_code: null,
        gen_count_date: getTodayKey(),
        gen_count_today: 0,
        updated_at: serverTimestamp(),
      });
    }

    batch.set(usedRef, {
      tx_key: parsed.txKey,
      transaction_id: parsed.transactionId,
      payment_request_id: matched.id,
      user_id: matched.user_id,
      amount: matched.amount,
      method: matched.method || parsed.method,
      used_at: serverTimestamp(),
    });

    batch.set(smsRef, {
      method: parsed.method,
      provider: parsed.provider,
      amount: parsed.amount,
      currency: parsed.currency,
      sender_name: parsed.senderName,
      sender_phone: parsed.senderPhone,
      transaction_id: parsed.transactionId,
      tx_key: parsed.txKey,
      sms_date: parsed.smsDate,
      raw_text: parsed.rawText,
      status: 'matched',
      matched_request_id: matched.id,
      created_at: serverTimestamp(),
    });

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      user_id: matched.user_id,
      title: 'RAMBU PRO Activated',
      message: `Your ${parsed.provider} payment (${parsed.transactionId}) was verified automatically. Pro is active until ${nextProUntil.toISOString().slice(0, 10)}.`,
      kind: 'payment_approved',
      read: false,
      created_at: serverTimestamp(),
    });

    await batch.commit();

    return {
      status: 'matched',
      matchedRequestId: matched.id,
      message: `Exact match! ${matched.name} (${parsed.transactionId}) auto-approved until ${nextProUntil.toISOString().slice(0, 10)}.`,
    };
  } catch (err) {
    return {
      status: 'unmatched',
      message: 'Failed to process SMS.',
      error: err instanceof Error ? err.message : 'Failed to process SMS.',
    };
  }
}

export async function adminListProCodes(): Promise<ProCodeRecord[]> {
  const q = query(collection(db, 'proCodes'), limit(100));
  const snap = await getDocs(q);
  const codes = snap.docs.map((d) => mapProCode(d.id, d.data()));
  codes.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return codes;
}

export async function adminGenerateProCode(
  adminUid: string,
  durationDays: 7 | 30 | 365
): Promise<{ code?: ProCodeRecord; error?: string }> {
  if (durationDays !== 7 && durationDays !== 30 && durationDays !== 365) {
    return { error: 'Duration must be 7, 30, or 365 days.' };
  }
  try {
    const code = generateProCode();
    const requestId = `manual_${durationDays}d_${Date.now()}`;
    await setDoc(doc(db, 'proCodes', code), {
      code,
      duration_days: durationDays,
      request_id: requestId,
      created_by: adminUid,
      used: false,
      redeemed_by: '',
      created_at: serverTimestamp(),
      used_at: null,
    });
    return {
      code: {
        code,
        duration_days: durationDays,
        request_id: requestId,
        created_by: adminUid,
        used: false,
        redeemed_by: '',
        created_at: new Date().toISOString(),
        used_at: null,
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to generate Pro code.',
    };
  }
}

export async function adminApprovePaymentRequest(
  requestId: string,
  adminUid: string,
  adminNote = 'Approved manually by Admin',
  targetReq?: PaymentRequestRecord
): Promise<{ code?: string; error?: string }> {
  try {
    const reqRef = doc(db, 'paymentRequests', requestId);
    let reqRecord = targetReq;
    if (!reqRecord) {
      const reqSnap = await getDoc(reqRef);
      if (reqSnap.exists()) {
        reqRecord = mapPaymentRequest(reqSnap.id, reqSnap.data());
      }
    }

    const code = generateProCode();
    const batch = writeBatch(db);
    const codeRef = doc(db, 'proCodes', code);

    batch.set(codeRef, {
      code,
      duration_days: PRO_DURATION_DAYS,
      request_id: requestId,
      created_by: adminUid,
      used: false,
      redeemed_by: '',
      created_at: serverTimestamp(),
      used_at: null,
    });

    batch.update(reqRef, {
      status: 'approved',
      auto_approved: false,
      pro_code: code,
      admin_note: adminNote.slice(0, 300),
      updated_at: serverTimestamp(),
    });

    if (reqRecord) {
      const userRef = doc(db, 'users', reqRecord.user_id);
      const userSnap = await getDoc(userRef);
      const nextProUntil = computeExtendedProUntil(
        userSnap.exists() ? userSnap.data().proUntil : null
      );

      if (userSnap.exists()) {
        batch.update(userRef, {
          proUntil: Timestamp.fromDate(nextProUntil),
          pro_code: code,
          updated_at: serverTimestamp(),
        });
      } else {
        batch.set(userRef, {
          user_id: reqRecord.user_id,
          email: reqRecord.email.slice(0, 254),
          proUntil: Timestamp.fromDate(nextProUntil),
          pro_code: code,
          gen_count_date: getTodayKey(),
          gen_count_today: 0,
          updated_at: serverTimestamp(),
        });
      }

      const txKey = reqRecord.tx_key || toTxDocKey(reqRecord.transaction_id);
      if (txKey) {
        const usedRef = doc(db, 'usedTransactions', txKey);
        const usedSnap = await getDoc(usedRef);
        if (!usedSnap.exists()) {
          batch.set(usedRef, {
            tx_key: txKey,
            transaction_id: normalizeTransactionId(reqRecord.transaction_id) || reqRecord.transaction_id,
            payment_request_id: requestId,
            user_id: reqRecord.user_id,
            amount: reqRecord.amount,
            method: reqRecord.method || 'momo',
            used_at: serverTimestamp(),
          });
        }
      }

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        user_id: reqRecord.user_id,
        title: 'Payment Approved — RAMBU PRO Active',
        message: `Your payment (${reqRecord.transaction_id}) was approved. Pro is active until ${nextProUntil.toISOString().slice(0, 10)}. Backup code: ${code}.`,
        kind: 'payment_approved',
        read: false,
        created_at: serverTimestamp(),
      });
    }

    await batch.commit();
    return { code };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to approve request.',
    };
  }
}

export async function adminRejectPaymentRequest(
  requestId: string,
  adminNote = 'Transaction could not be verified',
  targetUserId?: string
): Promise<{ error?: string }> {
  try {
    const reqRef = doc(db, 'paymentRequests', requestId);
    let userId = targetUserId || '';
    let txId = '';
    if (!userId) {
      const snap = await getDoc(reqRef);
      if (snap.exists()) {
        userId = String(snap.data().user_id ?? '');
        txId = String(snap.data().transaction_id ?? '');
      }
    }

    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'rejected',
      auto_approved: false,
      pro_code: '',
      admin_note: adminNote.slice(0, 300),
      updated_at: serverTimestamp(),
    });

    if (userId) {
      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        user_id: userId,
        title: 'Payment Request Rejected',
        message: txId
          ? `Your payment request (${txId}) could not be verified: ${adminNote}`
          : `Your payment request could not be verified: ${adminNote}`,
        kind: 'payment_rejected',
        read: false,
        created_at: serverTimestamp(),
      });
    }

    await batch.commit();
    return {};
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to reject request.',
    };
  }
}

export { FREE_DAILY_LIMIT, PRO_DURATION_DAYS, PRO_PRICE_USD };
