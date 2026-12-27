import { useEffect, useState } from 'react';
import { LogOut, Check, Crown, ShieldCheck, ArrowRight } from 'lucide-react';
import {
  MODEL_OPTIONS,
  type GeminiModelId,
  type UserBillingRecord,
  type UserProfile,
} from '../types';
import { updateUserProfile } from '../lib/repository';
import {
  FREE_DAILY_LIMIT,
  formatProExpiry,
  getRemainingFreeGenerations,
  isAdminEmail,
  isProActive,
} from '../utils/billing';

interface SettingsPageProps {
  profile: UserProfile;
  billing: UserBillingRecord | null;
  onOpenUpgrade: () => void;
  onOpenAdminPayments: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onLogout: () => Promise<void>;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

export function SettingsPage({
  profile,
  billing,
  onOpenUpgrade,
  onOpenAdminPayments,
  onProfileUpdated,
  onLogout,
  onToast,
}: SettingsPageProps) {
  const [fullName, setFullName] = useState(profile.full_name);
  const [defaultModel, setDefaultModel] = useState<GeminiModelId>(profile.default_model);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(profile.full_name);
    setDefaultModel(profile.default_model);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (!trimmed) {
      setError('Display name cannot be empty.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await updateUserProfile(profile.id, {
        full_name: trimmed,
        default_model: defaultModel,
      });
      if (res.error) {
        setError(res.error);
        onToast(res.error, 'error');
        return;
      }
      if (res.profile) {
        onProfileUpdated(res.profile);
        onToast('Settings saved.', 'success');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F3F8]">
          Settings
        </h1>
        <p className="text-sm sm:text-base text-[#A6A3B8]">
          Manage your profile details, preferred Gemini model, and account session.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl bg-[#111118] border border-[#262634] p-6 sm:p-7 space-y-6"
      >
        <div className="space-y-2">
          <label htmlFor="settings-email" className="block text-sm font-medium text-[#A6A3B8]">
            Account email
          </label>
          <input
            id="settings-email"
            type="email"
            value={profile.email}
            disabled
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0B0B11] border border-[#262634] text-sm text-[#78748C] cursor-not-allowed"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="settings-name" className="block text-sm font-medium text-[#F4F3F8]">
            Profile name
          </label>
          <input
            id="settings-name"
            type="text"
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Your name"
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          {error && <p className="text-xs text-rose-400">{error}</p>}
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-[#F4F3F8]">Default generation model</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MODEL_OPTIONS.map((opt) => {
              const selected = defaultModel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setDefaultModel(opt.id)}
                  className={`text-left rounded-xl border p-4 transition-colors space-y-1.5 ${
                    selected
                      ? 'bg-[#1D1530] border-[#7C3AED]'
                      : 'bg-[#09090D] border-[#262634] hover:border-[#3B3552]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-[#F4F3F8]">
                      {opt.label}
                    </span>
                    {selected && <Check className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />}
                  </div>
                  <p className="text-xs text-[#A6A3B8] leading-relaxed">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="pt-2 flex items-center justify-end">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-sm font-bold transition-colors"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>

      {/* Plan & Billing Card */}
      <div className="rounded-2xl bg-[#111118] border border-[#262634] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Crown className="w-5 h-5 text-[#FACC15]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#F4F3F8]">
              {isProActive(billing?.proUntil) ? 'RAMBU PRO Plan' : 'Free Plan'}
            </h2>
          </div>
          <p className="text-sm text-[#A6A3B8]">
            {isProActive(billing?.proUntil)
              ? `Active until ${formatProExpiry(billing?.proUntil)} · Unlimited generations & no watermark.`
              : `${getRemainingFreeGenerations(billing)} of ${FREE_DAILY_LIMIT} free generations remaining today.`}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpgrade}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
        >
          <Crown className="w-4 h-4" aria-hidden="true" />
          <span>{isProActive(billing?.proUntil) ? 'Manage / Enter Code' : 'Upgrade Pro'}</span>
        </button>
      </div>

      {/* Owner-only Admin Payments Entry Button */}
      {isAdminEmail(profile.email) && (
        <div className="rounded-2xl bg-[#140F22] border border-[#7C3AED]/50 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#FACC15]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#F4F3F8]">
                Admin Payments
              </h2>
            </div>
            <p className="text-sm text-[#A6A3B8]">
              Manage MoMo &amp; bank accounts, approve payments, check unmatched SMS, and view phone forwarder setup.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAdminPayments}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            <span>Open Admin Payments</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Session / Logout Section */}
      <div className="rounded-2xl bg-[#111118] border border-[#262634] p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[#F4F3F8]">Session</h2>
          <p className="text-sm text-[#A6A3B8]">Sign out of RAMBU PRO on this device.</p>
        </div>
        <button
          type="button"
          disabled={loggingOut}
          onClick={handleLogoutClick}
          className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#262634] hover:border-rose-500/60 text-sm font-medium text-[#F4F3F8] hover:text-rose-300 inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>{loggingOut ? 'Signing out...' : 'Log out'}</span>
        </button>
      </div>
    </div>
  );
}
