import { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  AppNotificationRecord,
  PaymentAccountRecord,
  PaymentRequestRecord,
  UserBillingRecord,
  UserProfile,
} from '../types';
import {
  FREE_DAILY_LIMIT,
  PRO_DURATION_DAYS,
  PRO_PRICE_USD,
  formatProExpiry,
  getRemainingFreeGenerations,
  isProActive,
} from '../utils/billing';
import {
  WORLD_CURRENCY_OPTIONS,
  convertUsdToCurrency,
  formatCurrencyAmount,
  formatCurrencyOptionLabel,
} from '../utils/currencies';
import type { PaymentMethod } from '../utils/paymentSms';
import {
  getUserBilling,
  listExchangeRates,
  listMyNotifications,
  listMyPaymentRequests,
  listPaymentAccounts,
  markNotificationRead,
  redeemProCode,
  submitPaymentRequest,
} from '../lib/billing';

interface UpgradeProModalProps {
  open: boolean;
  profile: UserProfile;
  billing: UserBillingRecord | null;
  onClose: () => void;
  onBillingUpdated: (billing: UserBillingRecord) => void;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

export function UpgradeProModal({
  open,
  profile,
  billing,
  onClose,
  onBillingUpdated,
  onToast,
}: UpgradeProModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('momo');
  const [name, setName] = useState(profile.full_name || '');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState(String(PRO_PRICE_USD));
  const [currency, setCurrency] = useState('USD');
  const [transactionId, setTransactionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reqError, setReqError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<PaymentAccountRecord[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({});
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [requests, setRequests] = useState<PaymentRequestRecord[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [notifications, setNotifications] = useState<AppNotificationRecord[]>([]);

  const [codeInput, setCodeInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copiedValue, setCopiedValue] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(profile.full_name || '');
    setReqError(null);
    setCodeError(null);
    let cancelled = false;

    setLoadingRequests(true);
    setLoadingAccounts(true);

    listMyPaymentRequests(profile.id)
      .then((list) => {
        if (!cancelled) setRequests(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRequests(false);
      });

    Promise.all([
      listPaymentAccounts().catch(() => [] as PaymentAccountRecord[]),
      listExchangeRates().catch(() => ({} as Record<string, number>)),
    ])
      .then(([list, rateMap]) => {
        if (cancelled) return;
        const activeList = list.filter((a) => a.active);
        setAccounts(activeList);
        setExchangeRates(rateMap);
      })
      .finally(() => {
        if (!cancelled) setLoadingAccounts(false);
      });

    listMyNotifications(profile.id)
      .then(async (list) => {
        if (cancelled) return;
        setNotifications(list.filter((n) => !n.read));
        if (list.some((n) => !n.read && n.kind === 'payment_approved')) {
          try {
            const fresh = await getUserBilling(profile.id, profile.email);
            if (!cancelled) onBillingUpdated(fresh);
          } catch {
            // Non-fatal
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, profile.id, profile.email, profile.full_name, onBillingUpdated]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const proActive = isProActive(billing?.proUntil);
  const remaining = getRemainingFreeGenerations(billing);
  const visibleAccounts = accounts.filter((a) => a.method === method);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setReqError(null);
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setReqError('Enter the exact amount you sent (greater than 0).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPaymentRequest({
        userId: profile.id,
        email: profile.email,
        name,
        method,
        phone,
        amount: parsedAmount,
        currency,
        transactionId,
      });
      if (res.error) {
        setReqError(res.error);
        return;
      }
      if (res.request) {
        setRequests((prev) => [res.request!, ...prev]);
      }
      setPhone('');
      setTransactionId('');
      onToast(
        'Payment request submitted. Pro activates automatically once your exact TX & amount match.',
        'success'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError(null);
    setRedeeming(true);
    try {
      const res = await redeemProCode(profile.id, profile.email, codeInput);
      if (res.error) {
        setCodeError(res.error);
        return;
      }
      if (res.billing) {
        onBillingUpdated(res.billing);
        setCodeInput('');
        onToast(`RAMBU PRO unlocked for ${res.durationDays ?? PRO_DURATION_DAYS} days!`, 'success');
      }
    } finally {
      setRedeeming(false);
    }
  };

  const handleCopy = async (value: string, label = 'Copied') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedValue(value);
      onToast(`${label}: ${value}`, 'info');
      window.setTimeout(() => setCopiedValue(''), 1800);
    } catch {
      onToast(value, 'info');
    }
  };

  const handleDismissNotification = async (notifId: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    await markNotificationRead(notifId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pro-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] rounded-2xl bg-[#111118] border border-[#262634] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#262634]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#FACC15]" aria-hidden="true" />
              <h2 id="upgrade-pro-title" className="font-display text-lg font-bold text-[#F4F3F8]">
                {proActive ? 'RAMBU PRO Active' : 'Upgrade to RAMBU PRO'}
              </h2>
            </div>
            <p className="text-xs text-[#A6A3B8]">
              {proActive
                ? `Unlimited generations enabled until ${formatProExpiry(billing?.proUntil)}.`
                : `Free plan: ${remaining} of ${FREE_DAILY_LIMIT} generations left today.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade dialog"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Unread Payment Notifications */}
          {notifications.length > 0 && (
            <div className="space-y-2">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
                    n.kind === 'payment_approved'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                      : n.kind === 'payment_rejected'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-100'
                        : 'border-[#7C3AED]/40 bg-[#7C3AED]/10 text-[#F4F3F8]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Bell className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold">{n.title}</p>
                      <p className="opacity-90 leading-relaxed">{n.message}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismissNotification(n.id)}
                    aria-label="Dismiss notification"
                    className="p-1 rounded hover:bg-white/10 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Plan Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-[#F4F3F8]">Free Plan</span>
                <span className="text-xs font-mono text-[#A6A3B8]">$0</span>
              </div>
              <ul className="space-y-1 text-xs text-[#A6A3B8]">
                <li>• {FREE_DAILY_LIMIT} app generations per day</li>
                <li>• Firebase Auth &amp; Firestore runtime</li>
                <li>• Live preview &amp; local backups</li>
              </ul>
            </div>

            <div className="rounded-xl border border-[#FACC15]/50 bg-[#1D1530] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-[#F4F3F8]">
                  Pro Plan ({PRO_DURATION_DAYS} days)
                </span>
                <span className="text-xs font-mono font-bold text-[#FACC15]">
                  ${PRO_PRICE_USD} / 30d
                </span>
              </div>
              <ul className="space-y-1 text-xs text-[#D6D3E2]">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Unlimited app generations</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Publish, Download HTML &amp; APK-ready PWA</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>No watermark for {PRO_DURATION_DAYS} days</span>
                </li>
              </ul>
            </div>
          </div>

          {/* MoMo / Bank Automatic Checkout */}
          <form
            onSubmit={handleSubmitRequest}
            className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F3F8]">
                <ShieldCheck className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
                <span>Pay with MoMo or Bank (Auto-Verified)</span>
              </div>
              <span className="text-[11px] text-[#A6A3B8]">
                Exact TX + Amount match
              </span>
            </div>

            {/* Method Toggle */}
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment method">
              <button
                type="button"
                onClick={() => setMethod('momo')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  method === 'momo'
                    ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                    : 'border-[#262634] bg-[#09090D] text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                <Smartphone className="w-4 h-4" aria-hidden="true" />
                <span>MoMo / Mobile Money</span>
              </button>
              <button
                type="button"
                onClick={() => setMethod('bank')}
                className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  method === 'bank'
                    ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                    : 'border-[#262634] bg-[#09090D] text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                <Building2 className="w-4 h-4" aria-hidden="true" />
                <span>Bank Transfer</span>
              </button>
            </div>

            {/* Payment Account Details */}
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6A3B8]">
                1. Send payment to
              </p>
              {loadingAccounts ? (
                <p className="text-xs text-[#78748C]">Loading payment accounts...</p>
              ) : visibleAccounts.length === 0 ? (
                <p className="text-xs text-[#A6A3B8] leading-relaxed">
                  Send <strong className="text-[#FACC15]">${PRO_PRICE_USD} USD</strong> equivalent to the official RAMBU {method === 'bank' ? 'bank account' : 'MoMo number'} provided by Admin, then submit your exact details below.
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleAccounts.map((acc) => {
                    const converted = convertUsdToCurrency(
                      PRO_PRICE_USD,
                      acc.currency,
                      exchangeRates
                    );
                    return (
                      <div
                        key={acc.id}
                        className="rounded-lg border border-[#262634] bg-[#111118] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-semibold text-[#F4F3F8]">
                            {acc.provider} · <span className="text-[#A6A3B8] font-normal">{acc.currency}</span>
                          </p>
                          <p className="text-[#D6D3E2] font-mono break-all">
                            {acc.account_number}
                          </p>
                          <p className="text-[11px] text-[#A6A3B8]">
                            Name: {acc.account_name}
                          </p>
                          {converted !== null ? (
                            <p className="text-[11px] font-semibold text-[#FACC15]">
                              Amount to send: {formatCurrencyAmount(converted, acc.currency)}
                              {acc.currency !== 'USD' && (
                                <span className="font-normal text-[#A6A3B8]">
                                  {' '}(${PRO_PRICE_USD} USD × {exchangeRates[acc.currency].toLocaleString()})
                                </span>
                              )}
                            </p>
                          ) : (
                            <p className="text-[11px] text-[#78748C]">
                              Amount: ${PRO_PRICE_USD} USD equivalent (rate not set yet)
                            </p>
                          )}
                          {acc.instructions && (
                            <p className="text-[11px] text-[#78748C] leading-snug">
                              {acc.instructions}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrency(acc.currency);
                              if (converted !== null) {
                                setAmount(String(converted));
                              }
                              if (reqError) setReqError(null);
                              onToast(
                                converted !== null
                                  ? `Selected ${formatCurrencyAmount(converted, acc.currency)}`
                                  : `Selected ${acc.currency}`,
                                'info'
                              );
                            }}
                            className="min-h-[34px] px-3 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/50 hover:bg-[#7C3AED]/30 text-[#F4F3F8] font-semibold"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(acc.account_number, 'Account copied')}
                            className="min-h-[34px] px-3 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] inline-flex items-center gap-1.5"
                          >
                            {copiedValue === acc.account_number ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6A3B8] pt-1">
              2. Submit exact payment details
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="min-h-[42px] px-3.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={method === 'bank' ? 'Contact phone number' : 'MoMo phone number'}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_200px] gap-2.5">
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (reqError) setReqError(null);
                }}
                placeholder="Exact amount paid"
                className="min-h-[42px] px-3.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
              <select
                value={currency}
                onChange={(e) => {
                  const nextCur = e.target.value;
                  setCurrency(nextCur);
                  const converted = convertUsdToCurrency(
                    PRO_PRICE_USD,
                    nextCur,
                    exchangeRates
                  );
                  if (converted !== null) {
                    setAmount(String(converted));
                  }
                  if (reqError) setReqError(null);
                }}
                aria-label="Currency"
                className="min-h-[42px] px-3 rounded-xl bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] focus:border-[#7C3AED] focus:outline-none"
              >
                {WORLD_CURRENCY_OPTIONS.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {formatCurrencyOptionLabel(cur)}
                  </option>
                ))}
              </select>
            </div>
            {currency !== 'USD' && exchangeRates[currency] && (
              <p className="text-[11px] text-emerald-400">
                Converted at Admin rate: 1 USD = {exchangeRates[currency].toLocaleString()} {currency} ={' '}
                {formatCurrencyAmount(
                  convertUsdToCurrency(PRO_PRICE_USD, currency, exchangeRates) ?? 0,
                  currency
                )}
              </p>
            )}

            <input
              type="text"
              required
              value={transactionId}
              onChange={(e) => {
                setTransactionId(e.target.value);
                if (reqError) setReqError(null);
              }}
              placeholder={
                method === 'bank'
                  ? 'Exact Bank Reference / Receipt No.'
                  : 'Exact MoMo Transaction ID'
              }
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
            />

            <p className="text-[11px] text-[#78748C] leading-relaxed">
              Duplicate transaction IDs are rejected automatically. Your Pro plan unlocks only after the exact transaction ID and exact amount are confirmed (screenshots alone are never accepted).
            </p>

            {reqError && (
              <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {reqError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-55 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Submitting request...</span>
                </>
              ) : (
                <span>Submit Payment Request</span>
              )}
            </button>
          </form>

          {/* Redeem Pro Code */}
          <form
            onSubmit={handleRedeemCode}
            className="rounded-xl border border-[#7C3AED]/40 bg-[#140F22] p-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F3F8]">
              <KeyRound className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
              <span>Have a Pro code? Unlock immediately</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  if (codeError) setCodeError(null);
                }}
                placeholder="RAMBU-XXXX-XXXX"
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none uppercase"
              />
              <button
                type="submit"
                disabled={redeeming || !codeInput.trim()}
                className="min-h-[42px] px-5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#09090D] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {redeeming ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <span>Activate Code</span>
                )}
              </button>
            </div>
            {codeError && <p className="text-xs text-rose-400">{codeError}</p>}
          </form>

          {/* User's Payment Requests History */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#A6A3B8] uppercase tracking-wider">
              Your payment requests
            </h3>
            {loadingRequests ? (
              <p className="text-xs text-[#78748C]">Loading requests...</p>
            ) : requests.length === 0 ? (
              <p className="text-xs text-[#78748C]">No payment requests submitted yet.</p>
            ) : (
              <div className="space-y-2">
                {requests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[#F4F3F8] break-all">
                          {req.transaction_id}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-[#A6A3B8]">
                          {req.method}
                        </span>
                      </div>
                      <span
                        className={`font-semibold uppercase text-[10px] tracking-wider ${
                          req.status === 'approved'
                            ? 'text-emerald-400'
                            : req.status === 'rejected'
                              ? 'text-rose-400'
                              : 'text-[#FACC15]'
                        }`}
                      >
                        {req.status === 'approved' && req.auto_approved
                          ? 'Auto-approved'
                          : req.status}
                      </span>
                    </div>
                    <p className="text-[#A6A3B8]">
                      {req.name} · {req.phone} · {req.amount} {req.currency}
                    </p>
                    {req.pro_code && (
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#262634]">
                        <span className="font-mono font-bold text-[#FACC15]">{req.pro_code}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(req.pro_code, 'Pro code copied')}
                          className="min-h-[30px] px-2.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] inline-flex items-center gap-1"
                        >
                          {copiedValue === req.pro_code ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    {req.admin_note && (
                      <p className="text-[11px] text-[#78748C]">{req.admin_note}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
