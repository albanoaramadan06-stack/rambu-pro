import { ArrowLeft, ShieldCheck } from 'lucide-react';
import type { UserProfile } from '../types';
import { isAdminEmail } from '../utils/billing';
import { AdminPaymentsPanel } from '../components/AdminPaymentsPanel';

interface AdminPaymentsPageProps {
  profile: UserProfile;
  onBackToSettings: () => void;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

export function AdminPaymentsPage({
  profile,
  onBackToSettings,
  onToast,
}: AdminPaymentsPageProps) {
  if (!isAdminEmail(profile.email)) {
    return (
      <div className="max-w-xl rounded-2xl bg-[#111118] border border-rose-500/40 p-6 space-y-4">
        <div className="flex items-center gap-2 text-rose-300">
          <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          <h1 className="font-display text-lg font-bold">Admin access required</h1>
        </div>
        <p className="text-sm text-[#A6A3B8]">
          Admin Payments is restricted to the owner account.
        </p>
        <button
          type="button"
          onClick={onBackToSettings}
          className="min-h-[42px] px-4 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-sm font-medium text-[#F4F3F8] inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Settings</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToSettings}
          className="min-h-[40px] px-3.5 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-xs font-semibold text-[#F4F3F8] inline-flex items-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Settings</span>
        </button>
        <span className="text-xs text-[#A6A3B8]">
          Owner Admin · <span className="text-[#FACC15] font-mono">{profile.email}</span>
        </span>
      </div>

      <AdminPaymentsPanel profile={profile} onToast={onToast} />
    </div>
  );
}
