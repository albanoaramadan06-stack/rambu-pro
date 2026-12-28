import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  PaymentAccountRecord,
  PaymentRequestRecord,
  ProCodeRecord,
  SmsInboxRecord,
  UserProfile,
} from '../types';
import { PRO_PRICE_USD } from '../utils/billing';
import {
  WORLD_CURRENCY_OPTIONS,
  convertUsdToCurrency,
  formatCurrencyAmount,
  formatCurrencyOptionLabel,
  getCurrencyName,
  sanitizeExchangeRate,
} from '../utils/currencies';
import type { PaymentMethod } from '../utils/paymentSms';
import {
  adminApprovePaymentRequest,
  adminDeleteExchangeRate,
  adminDeletePaymentAccount,
  adminListPaymentRequests,
  adminListProCodes,
  adminListSmsInbox,
  adminProcessIncomingSms,
  adminRejectPaymentRequest,
  adminSaveExchangeRate,
  adminSavePaymentAccount,
  adminUpdateSmsStatus,
  listExchangeRates,
  listPaymentAccounts,
} from '../lib/billing';

import { SuperAdminVaultPanel } from './SuperAdminVaultPanel';

interface AdminPaymentsPanelProps {
  profile: UserProfile;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

type AdminTab = 'pending' | 'auto' | 'unmatched' | 'all' | 'rates' | 'sms_test' | 'forwarder' | 'codes' | 'intl_security';

const SMS_RECEIVER_URL = `https://europe-west2-${firebaseConfig.projectId}.cloudfunctions.net/receivePaymentSms`;
const FORWARDER_PAYLOAD_SAMPLE = JSON.stringify(
  { sms: '{message}', sender: '{from}', timestamp: '{time}' },
  null,
  2
);

export function AdminPaymentsPanel({ profile, onToast }: AdminPaymentsPanelProps) {
  const [tab, setTab] = useState<AdminTab>('pending');
  const [requests, setRequests] = useState<PaymentRequestRecord[]>([]);
  const [accounts, setAccounts] = useState<PaymentAccountRecord[]>([]);
  const [smsItems, setSmsItems] = useState<SmsInboxRecord[]>([]);
  const [codes, setCodes] = useState<ProCodeRecord[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState('');

  // Payment Account Editor state
  const [editingAccount, setEditingAccount] = useState(false);
  const [accId, setAccId] = useState<string | undefined>(undefined);
  const [accMethod, setAccMethod] = useState<PaymentMethod>('momo');
  const [accProvider, setAccProvider] = useState('');
  const [accName, setAccName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accCurrency, setAccCurrency] = useState('SSP');
  const [accInstructions, setAccInstructions] = useState('');
  const [accActive, setAccActive] = useState(true);
  const [savingAcc, setSavingAcc] = useState(false);

  // Exchange Rate Editor state
  const [rateCode, setRateCode] = useState('SSP');
  const [rateInput, setRateInput] = useState('');
  const [savingRate, setSavingRate] = useState(false);

  // Paste / Test SMS state
  const [rawSmsInput, setRawSmsInput] = useState('');
  const [processingSms, setProcessingSms] = useState(false);
  const [smsResult, setSmsResult] = useState<{ status: string; message: string } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reqRes, codeList, accountList, inboxList, rateMap] = await Promise.all([
        adminListPaymentRequests(),
        adminListProCodes().catch(() => [] as ProCodeRecord[]),
        listPaymentAccounts().catch(() => [] as PaymentAccountRecord[]),
        adminListSmsInbox().catch(() => [] as SmsInboxRecord[]),
        listExchangeRates().catch(() => ({} as Record<string, number>)),
      ]);
      if (reqRes.error) setError(reqRes.error);
      setRequests(reqRes.requests);
      setCodes(codeList);
      setAccounts(accountList);
      setSmsItems(inboxList);
      setExchangeRates(rateMap);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const autoApprovedRequests = requests.filter((r) => r.status === 'approved' && r.auto_approved);
  const unmatchedSms = smsItems.filter(
    (s) => s.status === 'unmatched' || s.status === 'duplicate'
  );

  const resetAccountForm = () => {
    setEditingAccount(false);
    setAccId(undefined);
    setAccMethod('momo');
    setAccProvider('');
    setAccName('');
    setAccNumber('');
    setAccCurrency('SSP');
    setAccInstructions('');
    setAccActive(true);
  };

  const openEditAccount = (acc: PaymentAccountRecord) => {
    setAccId(acc.id);
    setAccMethod(acc.method);
    setAccProvider(acc.provider);
    setAccName(acc.account_name);
    setAccNumber(acc.account_number);
    setAccCurrency(acc.currency);
    setAccInstructions(acc.instructions);
    setAccActive(acc.active);
    setEditingAccount(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAcc(true);
    try {
      const res = await adminSavePaymentAccount({
        id: accId,
        method: accMethod,
        provider: accProvider,
        account_name: accName,
        account_number: accNumber,
        currency: accCurrency,
        instructions: accInstructions,
        active: accActive,
      });
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      onToast(accId ? 'Payment account updated.' : 'Payment account added.', 'success');
      resetAccountForm();
      await loadAll();
    } finally {
      setSavingAcc(false);
    }
  };

  const handleDeleteAccount = async (acc: PaymentAccountRecord) => {
    setBusyId(acc.id);
    try {
      const res = await adminDeletePaymentAccount(acc.id);
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      onToast(`Removed ${acc.provider}.`, 'info');
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAccountActive = async (acc: PaymentAccountRecord) => {
    setBusyId(acc.id);
    try {
      const res = await adminSavePaymentAccount({
        id: acc.id,
        method: acc.method,
        provider: acc.provider,
        account_name: acc.account_name,
        account_number: acc.account_number,
        currency: acc.currency,
        instructions: acc.instructions,
        active: !acc.active,
      });
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (req: PaymentRequestRecord) => {
    setBusyId(req.id);
    try {
      const res = await adminApprovePaymentRequest(
        req.id,
        profile.id,
        'Approved manually by Admin',
        req
      );
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      onToast(`Approved! Pro extended 30 days & backup code: ${res.code}`, 'success');
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: PaymentRequestRecord) => {
    setBusyId(req.id);
    try {
      const res = await adminRejectPaymentRequest(
        req.id,
        'Transaction could not be verified',
        req.user_id
      );
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      onToast('Payment request rejected and user notified.', 'info');
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkSmsReviewed = async (sms: SmsInboxRecord) => {
    setBusyId(sms.id);
    try {
      const res = await adminUpdateSmsStatus(sms.id, 'reviewed');
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      onToast('SMS marked as reviewed.', 'info');
      await loadAll();
    } finally {
      setBusyId(null);
    }
  };

  const handleProcessSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmsResult(null);
    setProcessingSms(true);
    try {
      const res = await adminProcessIncomingSms(rawSmsInput, pendingRequests);
      if (res.error) {
        onToast(res.error, 'error');
      } else {
        onToast(res.message, res.status === 'matched' ? 'success' : 'info');
      }
      setSmsResult({ status: res.status, message: res.message });
      if (res.status === 'matched') setRawSmsInput('');
      await loadAll();
    } finally {
      setProcessingSms(false);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(''), 1800);
    } catch {
      onToast(code, 'info');
    }
  };

  const renderRequestCard = (req: PaymentRequestRecord) => (
    <div
      key={req.id}
      className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-semibold text-[#F4F3F8]">
            {req.name} · <span className="font-mono text-[#FACC15]">{req.phone}</span>
          </p>
          <p className="text-xs text-[#A6A3B8] break-all">
            {req.email} · <span className="uppercase">{req.method}</span> · TX:{' '}
            <span className="font-mono text-[#F4F3F8]">{req.transaction_id}</span> · {req.amount}{' '}
            {req.currency}
          </p>
        </div>
        <span
          className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${
            req.status === 'approved'
              ? 'text-emerald-400'
              : req.status === 'rejected'
                ? 'text-rose-400'
                : 'text-[#FACC15]'
          }`}
        >
          {req.status === 'approved' && req.auto_approved ? 'Auto-Approved' : req.status}
        </span>
      </div>

      {req.admin_note && <p className="text-[11px] text-[#78748C]">{req.admin_note}</p>}

      {req.pro_code && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#262634] text-xs">
          <span className="font-mono font-bold text-[#FACC15]">{req.pro_code}</span>
          <button
            type="button"
            onClick={() => handleCopy(req.pro_code)}
            className="min-h-[30px] px-2.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] inline-flex items-center gap-1"
          >
            {copied === req.pro_code ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>
      )}

      {req.status === 'pending' && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busyId === req.id}
            onClick={() => handleApprove(req)}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#09090D] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Approve (30d Pro + Code)</span>
          </button>
          <button
            type="button"
            disabled={busyId === req.id}
            onClick={() => handleReject(req)}
            className="min-h-[38px] px-3.5 rounded-lg border border-rose-500/40 hover:bg-rose-500/15 disabled:opacity-50 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reject</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <section className="rounded-2xl bg-[#111118] border border-[#7C3AED]/45 p-5 sm:p-7 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#FACC15]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#F4F3F8]">
              Admin · MoMo &amp; Bank Auto-Payments
            </h2>
          </div>
          <p className="text-xs text-[#A6A3B8]">
            Manage payment accounts, review pending requests, inspect auto-approvals, and check unmatched SMS alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAll()}
          disabled={loading}
          className="min-h-[38px] px-3 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-xs font-medium text-[#F4F3F8] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Quick Counters */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3">
          <p className="text-[11px] text-[#A6A3B8]">Pending</p>
          <p className="font-display text-xl font-bold text-[#FACC15]">{pendingRequests.length}</p>
        </div>
        <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3">
          <p className="text-[11px] text-[#A6A3B8]">Auto-Approved</p>
          <p className="font-display text-xl font-bold text-emerald-400">
            {autoApprovedRequests.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3">
          <p className="text-[11px] text-[#A6A3B8]">Unmatched SMS</p>
          <p className="font-display text-xl font-bold text-[#A78BFA]">{unmatchedSms.length}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Payment Accounts Manager (MoMo & Bank) */}
      <div className="space-y-3 pt-1 border-t border-[#262634]">
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
          <h3 className="text-xs font-semibold text-[#A6A3B8] uppercase tracking-wider">
            Receiving Accounts ({accounts.length})
          </h3>
          {!editingAccount && (
            <button
              type="button"
              onClick={() => {
                resetAccountForm();
                setEditingAccount(true);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add MoMo / Bank</span>
            </button>
          )}
        </div>

        {editingAccount && (
          <form
            onSubmit={handleSaveAccount}
            className="rounded-xl border border-[#7C3AED]/45 bg-[#140F22] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F4F3F8]">
                {accId ? 'Edit Payment Account' : 'New Payment Account'}
              </span>
              <button
                type="button"
                onClick={resetAccountForm}
                className="text-[#A6A3B8] hover:text-[#F4F3F8]"
                aria-label="Cancel account edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAccMethod('momo')}
                className={`min-h-[38px] rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  accMethod === 'momo'
                    ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                    : 'border-[#262634] bg-[#09090D] text-[#A6A3B8]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>MoMo</span>
              </button>
              <button
                type="button"
                onClick={() => setAccMethod('bank')}
                className={`min-h-[38px] rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  accMethod === 'bank'
                    ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                    : 'border-[#262634] bg-[#09090D] text-[#A6A3B8]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bank</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={accProvider}
                onChange={(e) => setAccProvider(e.target.value)}
                placeholder={accMethod === 'bank' ? 'Bank name (e.g. CRDB Bank)' : 'Provider (e.g. M-Pesa / MTN MoMo)'}
                className="min-h-[40px] px-3 rounded-lg bg-[#09090D] border border-[#262634] text-xs text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
              <input
                type="text"
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Account holder name"
                className="min-h-[40px] px-3 rounded-lg bg-[#09090D] border border-[#262634] text-xs text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_210px] gap-2.5">
              <input
                type="text"
                required
                value={accNumber}
                onChange={(e) => setAccNumber(e.target.value)}
                placeholder={accMethod === 'bank' ? 'Bank account number' : 'MoMo phone / merchant number'}
                className="min-h-[40px] px-3 rounded-lg bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
              />
              <select
                value={accCurrency}
                onChange={(e) => setAccCurrency(e.target.value)}
                aria-label="Account currency"
                className="min-h-[40px] px-2.5 rounded-lg bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] focus:border-[#7C3AED] focus:outline-none"
              >
                {WORLD_CURRENCY_OPTIONS.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {formatCurrencyOptionLabel(cur)}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              value={accInstructions}
              onChange={(e) => setAccInstructions(e.target.value)}
              placeholder="Optional instructions (e.g. Include your email as reference)"
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#09090D] border border-[#262634] text-xs text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-[#D6D3E2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={accActive}
                  onChange={(e) => setAccActive(e.target.checked)}
                  className="accent-[#7C3AED]"
                />
                <span>Visible at checkout</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetAccountForm}
                  className="min-h-[36px] px-3 rounded-lg border border-[#262634] text-xs text-[#A6A3B8] hover:text-[#F4F3F8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAcc}
                  className="min-h-[36px] px-4 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#09090D] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  {savingAcc && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>Save Account</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {accounts.length === 0 ? (
          <p className="text-xs text-[#78748C]">
            No MoMo or Bank accounts configured yet. Add one so users see where to pay at checkout.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {accounts.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3 text-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-[#F4F3F8]">
                      {acc.provider}{' '}
                      <span className="text-[10px] uppercase text-[#A6A3B8]">({acc.method})</span>
                    </p>
                    <p className="font-mono text-[#FACC15] break-all">{acc.account_number}</p>
                    <p className="text-[#A6A3B8]">
                      {acc.account_name} · {acc.currency}
                    </p>
                    {(() => {
                      const converted = convertUsdToCurrency(
                        PRO_PRICE_USD,
                        acc.currency,
                        exchangeRates
                      );
                      return converted !== null ? (
                        <p className="text-[11px] text-emerald-400">
                          ${PRO_PRICE_USD} Pro = {formatCurrencyAmount(converted, acc.currency)}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#78748C]">
                          Set rate in Exchange Rates tab
                        </p>
                      );
                    })()}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === acc.id}
                    onClick={() => handleToggleAccountActive(acc)}
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border ${
                      acc.active
                        ? 'border-emerald-500/40 text-emerald-400'
                        : 'border-[#262634] text-[#78748C]'
                    }`}
                  >
                    {acc.active ? 'Active' : 'Paused'}
                  </button>
                </div>
                <div className="flex items-center gap-2 pt-1 border-t border-[#262634]">
                  <button
                    type="button"
                    onClick={() => openEditAccount(acc)}
                    className="min-h-[30px] px-2.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] inline-flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === acc.id}
                    onClick={() => handleDeleteAccount(acc)}
                    className="min-h-[30px] px-2.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 text-rose-300 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#262634] pb-3">
        {(
          [
            ['pending', `Pending (${pendingRequests.length})`],
            ['auto', `Auto-Approved (${autoApprovedRequests.length})`],
            ['unmatched', `Unmatched SMS (${unmatchedSms.length})`],
            ['all', `All (${requests.length})`],
            ['rates', `Exchange Rates (${Object.keys(exchangeRates).length})`],
            ['sms_test', 'Paste SMS'],
            ['forwarder', 'SMS Setup'],
            ['codes', `Pro Codes (${codes.length})`],
            ['intl_security', 'Intl & Security'],
          ] as [AdminTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors ${
              tab === id
                ? 'bg-[#7C3AED] text-white'
                : 'bg-[#0D0D14] text-[#A6A3B8] hover:text-[#F4F3F8] border border-[#262634]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div className="py-6 flex items-center gap-2 text-xs text-[#A6A3B8]">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>Loading payments &amp; SMS inbox...</span>
        </div>
      ) : tab === 'pending' ? (
        pendingRequests.length === 0 ? (
          <p className="text-xs text-[#78748C]">No pending payment requests right now.</p>
        ) : (
          <div className="space-y-2.5">{pendingRequests.map(renderRequestCard)}</div>
        )
      ) : tab === 'auto' ? (
        autoApprovedRequests.length === 0 ? (
          <p className="text-xs text-[#78748C]">No auto-approved payments recorded yet.</p>
        ) : (
          <div className="space-y-2.5">{autoApprovedRequests.map(renderRequestCard)}</div>
        )
      ) : tab === 'all' ? (
        requests.length === 0 ? (
          <p className="text-xs text-[#78748C]">No payment requests submitted yet.</p>
        ) : (
          <div className="space-y-2.5">{requests.map(renderRequestCard)}</div>
        )
      ) : tab === 'unmatched' ? (
        smsItems.length === 0 ? (
          <p className="text-xs text-[#78748C]">
            No incoming SMS alerts logged yet. Forward MoMo/Bank SMS alerts to your deployed{' '}
            <span className="font-mono text-[#A6A3B8]">receivePaymentSms</span> Cloud Function or test in the Paste SMS tab.
          </p>
        ) : (
          <div className="space-y-2.5">
            {smsItems.map((sms) => (
              <div
                key={sms.id}
                className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#F4F3F8]">
                    {sms.provider} · {sms.amount !== null ? `${sms.amount} ${sms.currency}` : 'No amount'}
                  </span>
                  <span
                    className={`uppercase font-bold text-[10px] tracking-wider ${
                      sms.status === 'matched'
                        ? 'text-emerald-400'
                        : sms.status === 'duplicate'
                          ? 'text-rose-400'
                          : sms.status === 'reviewed'
                            ? 'text-[#78748C]'
                            : 'text-[#FACC15]'
                    }`}
                  >
                    {sms.status}
                  </span>
                </div>
                <p className="text-[#A6A3B8]">
                  TX: <span className="font-mono text-[#F4F3F8]">{sms.transaction_id || '—'}</span> · Sender:{' '}
                  {sms.sender_name || sms.sender_phone || 'Unknown'} · {sms.sms_date}
                </p>
                <p className="rounded-lg bg-[#09090D] border border-[#262634] p-2.5 text-[11px] font-mono text-[#D6D3E2] break-words">
                  {sms.raw_text}
                </p>
                {(sms.status === 'unmatched' || sms.status === 'duplicate') && (
                  <button
                    type="button"
                    disabled={busyId === sms.id}
                    onClick={() => handleMarkSmsReviewed(sms)}
                    className="min-h-[32px] px-3 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] text-xs inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mark Reviewed</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : tab === 'sms_test' ? (
        <form onSubmit={handleProcessSms} className="space-y-3">
          <div className="flex items-start gap-2 text-xs text-[#A6A3B8]">
            <MessageSquareText className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Paste a MoMo or Bank SMS alert to parse and match it against pending requests using the exact same rule as the{' '}
              <span className="font-mono text-[#F4F3F8]">receivePaymentSms</span> webhook (exact Transaction ID AND exact Amount).
            </p>
          </div>
          <textarea
            rows={4}
            required
            value={rawSmsInput}
            onChange={(e) => setRawSmsInput(e.target.value)}
            placeholder="Example: MPesa Confirmed. You have received USD 9.00 from JOHN DOE 255712345678 on 2026-12-27 10:30. Transaction ID: MP261227ABCD1"
            className="w-full p-3 rounded-xl bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          {smsResult && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                smsResult.status === 'matched'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : smsResult.status === 'duplicate'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    : 'border-[#FACC15]/40 bg-[#FACC15]/10 text-[#FACC15]'
              }`}
            >
              {smsResult.message}
            </div>
          )}
          <button
            type="submit"
            disabled={processingSms || !rawSmsInput.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#09090D] text-xs font-bold inline-flex items-center gap-2"
          >
            {processingSms && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>Parse &amp; Match SMS</span>
          </button>
        </form>
      ) : tab === 'forwarder' ? (
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-2 text-[#A6A3B8]">
            <Webhook className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Connect an Android SMS Forwarder app (such as SMS Forwarder, MacroDroid, or Tasker) to send incoming MoMo and bank payment SMS alerts directly to your secure receiver.
            </p>
          </div>

          <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6A3B8]">
              SMS Receiver URL (POST)
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <code className="flex-1 px-3 py-2.5 rounded-lg bg-[#09090D] border border-[#262634] font-mono text-[11px] text-[#FACC15] break-all">
                {SMS_RECEIVER_URL}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(SMS_RECEIVER_URL)}
                className="min-h-[38px] px-3.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                {copied === SMS_RECEIVER_URL ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-[#78748C]">
              Active once you deploy <span className="font-mono text-[#A6A3B8]">functions/</span> on a Firebase Blaze plan with <span className="font-mono text-[#A6A3B8]">firebase deploy --only functions:receivePaymentSms</span>.
            </p>
          </div>

          <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6A3B8]">
              Required Headers
            </p>
            <pre className="p-3 rounded-lg bg-[#09090D] border border-[#262634] font-mono text-[11px] text-[#D6D3E2] overflow-x-auto">{`Content-Type: application/json
x-webhook-secret: YOUR_SECRET_TOKEN`}</pre>
            <p className="text-[11px] text-[#78748C]">
              Keep your secret token ONLY in your Cloud Function environment variable and inside your phone forwarder app — never paste it into frontend code.
            </p>
          </div>

          <div className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6A3B8]">
                JSON Body Template
              </p>
              <button
                type="button"
                onClick={() => handleCopy(FORWARDER_PAYLOAD_SAMPLE)}
                className="min-h-[30px] px-2.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8] inline-flex items-center gap-1"
              >
                {copied === FORWARDER_PAYLOAD_SAMPLE ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy JSON</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#09090D] border border-[#262634] font-mono text-[11px] text-[#D6D3E2] overflow-x-auto">
              {FORWARDER_PAYLOAD_SAMPLE}
            </pre>
          </div>

          <ol className="rounded-xl border border-[#262634] bg-[#0D0D14] p-4 space-y-2 text-[#D6D3E2] list-decimal list-inside leading-relaxed">
            <li>In <span className="font-mono text-[#F4F3F8]">functions/</span>, set your secret token in the Cloud Function env var (e.g. <span className="font-mono text-[#FACC15]">SMS_WEBHOOK_SECRET</span>).</li>
            <li>Deploy the function on a Firebase Blaze plan: <span className="font-mono text-[#F4F3F8]">firebase deploy --only functions:receivePaymentSms</span>.</li>
            <li>On your Android phone, install an SMS Forwarder app and create a rule matching your MoMo and bank sender names (M-Pesa, MTN, Airtel, CRDB, NMB, etc.).</li>
            <li>Paste the Receiver URL above, set method to <strong>POST</strong>, add the <span className="font-mono text-[#F4F3F8]">x-webhook-secret</span> header, and use the JSON template.</li>
          </ol>
        </div>
      ) : tab === 'rates' ? (
        <div className="space-y-4 text-xs">
          <p className="text-[#A6A3B8] leading-relaxed">
            Set how many units of each currency equal <strong className="text-[#F4F3F8]">1 USD</strong>. Checkout automatically shows the Pro plan price (${PRO_PRICE_USD} USD) converted into each receiving account&apos;s currency.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const parsed = sanitizeExchangeRate(rateInput);
              if (parsed === null) {
                onToast('Enter a valid exchange rate greater than 0.', 'error');
                return;
              }
              setSavingRate(true);
              try {
                const res = await adminSaveExchangeRate(rateCode, parsed);
                if (res.error) {
                  onToast(res.error, 'error');
                  return;
                }
                setExchangeRates((prev) => ({ ...prev, [rateCode]: parsed }));
                setRateInput('');
                onToast(`Saved rate: 1 USD = ${parsed} ${rateCode}.`, 'success');
              } finally {
                setSavingRate(false);
              }
            }}
            className="rounded-xl border border-[#7C3AED]/45 bg-[#140F22] p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-2.5 items-end">
              <div className="space-y-1">
                <label htmlFor="rate-currency" className="text-[11px] font-semibold text-[#A6A3B8]">
                  Currency
                </label>
                <select
                  id="rate-currency"
                  value={rateCode}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setRateCode(nextCode);
                    const existing = exchangeRates[nextCode];
                    setRateInput(existing ? String(existing) : '');
                  }}
                  className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] focus:border-[#7C3AED] focus:outline-none"
                >
                  {WORLD_CURRENCY_OPTIONS.filter((c) => c.code !== 'USD').map((cur) => (
                    <option key={cur.code} value={cur.code}>
                      {formatCurrencyOptionLabel(cur)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="rate-value" className="text-[11px] font-semibold text-[#A6A3B8]">
                  1 USD equals
                </label>
                <input
                  id="rate-value"
                  type="number"
                  required
                  min="0.0001"
                  step="any"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  placeholder={`e.g. rate in ${rateCode}`}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#09090D] border border-[#262634] text-xs font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingRate}
                className="min-h-[40px] px-4 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-50 text-[#09090D] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                {savingRate && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Save Rate</span>
              </button>
            </div>
            {(() => {
              const previewRate = sanitizeExchangeRate(rateInput);
              if (previewRate === null) return null;
              const proConverted = convertUsdToCurrency(PRO_PRICE_USD, rateCode, {
                [rateCode]: previewRate,
              });
              return proConverted !== null ? (
                <p className="text-[11px] text-emerald-400">
                  Checkout preview: ${PRO_PRICE_USD}.00 USD Pro Plan ={' '}
                  <strong>{formatCurrencyAmount(proConverted, rateCode)}</strong>
                </p>
              ) : null;
            })()}
          </form>

          {Object.keys(exchangeRates).length === 0 ? (
            <p className="text-[#78748C]">
              No exchange rates saved yet. Add a rate above (e.g. SSP, KES, TZS, UGX) so checkout displays converted local amounts.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {Object.entries(exchangeRates)
                .sort(([a], [b]) => {
                  if (a === 'SSP') return -1;
                  if (b === 'SSP') return 1;
                  return a.localeCompare(b);
                })
                .map(([code, rate]) => {
                  const proAmt = convertUsdToCurrency(PRO_PRICE_USD, code, exchangeRates);
                  return (
                    <div
                      key={code}
                      className="rounded-xl border border-[#262634] bg-[#0D0D14] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-[#F4F3F8]">
                          {code}{' '}
                          <span className="font-normal text-[#A6A3B8]">
                            — {getCurrencyName(code)}
                          </span>
                        </p>
                        <p className="font-mono text-[#FACC15]">
                          1 USD = {rate.toLocaleString()} {code}
                        </p>
                        {proAmt !== null && (
                          <p className="text-[11px] text-emerald-400">
                            ${PRO_PRICE_USD} Pro = {formatCurrencyAmount(proAmt, code)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRateCode(code);
                            setRateInput(String(rate));
                          }}
                          aria-label={`Edit ${code} rate`}
                          className="min-h-[32px] px-2.5 rounded-lg border border-[#262634] hover:border-[#7C3AED] text-[#F4F3F8]"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === `rate-${code}`}
                          onClick={async () => {
                            setBusyId(`rate-${code}`);
                            try {
                              const res = await adminDeleteExchangeRate(code);
                              if (res.error) {
                                onToast(res.error, 'error');
                                return;
                              }
                              setExchangeRates((prev) => {
                                const next = { ...prev };
                                delete next[code];
                                return next;
                              });
                              onToast(`Removed ${code} rate.`, 'info');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          aria-label={`Delete ${code} rate`}
                          className="min-h-[32px] px-2.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      ) : tab === 'intl_security' ? (
        <div className="pt-2">
          <SuperAdminVaultPanel profile={profile} onToast={onToast} />
        </div>
      ) : (
        <div className="rounded-xl border border-[#262634] bg-[#09090D] p-5 text-xs space-y-3">
          <p className="text-[#A6A3B8] leading-relaxed">
            For security, Pro code generation (7, 30, or 365 days) and the used/unused codes list are locked inside your <strong className="text-[#F4F3F8]">Super Admin Vault</strong> behind your email, password, and PIN.
          </p>
          <button
            type="button"
            onClick={() => setTab('intl_security')}
            className="min-h-[38px] px-4 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-xs font-bold"
          >
            Open PIN-Protected Pro Codes Vault
          </button>
        </div>
      )}
    </section>
  );
}
