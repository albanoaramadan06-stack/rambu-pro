import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';
import {
  decideServerVerification,
  fetchLiveAnalytics,
  fetchProviderKeyStatus,
  fetchServerActivityLogs,
  fetchServerVerifications,
  listActivityLogs,
  listAdminRoles,
  listFeatureSettings,
  removeAdminRole,
  saveAdminRole,
  saveFeatureSetting,
  type LiveAnalyticsResponse,
  type LiveVerificationItem,
  type ProviderKeyStatus,
  type StoredActivityLog,
  type StoredAdminRole,
  type StoredFeatureSetting,
} from '../lib/adminSecurity';
import type { AdminPermissionKey, AdminRoleName, AdminRoleStatus } from '../utils/appIntlSecurity';

interface AdminSecurityPanelProps {
  profile: UserProfile;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

type SubTab = 'analytics' | 'verifications' | 'roles' | 'features' | 'activity';

const PERM_LABELS: Array<{ key: AdminPermissionKey; label: string }> = [
  { key: 'view_analytics', label: 'Analytics' },
  { key: 'view_verifications', label: 'View ID/Face' },
  { key: 'approve_verifications', label: 'Approve ID/Face' },
  { key: 'manage_payments', label: 'Payments' },
  { key: 'manage_otp', label: 'SIM OTP' },
];

export function AdminSecurityPanel({ profile, onToast }: AdminSecurityPanelProps) {
  const [subTab, setSubTab] = useState<SubTab>('analytics');
  const [loading, setLoading] = useState(true);
  const [analytics, setAnalytics] = useState<LiveAnalyticsResponse | null>(null);
  const [verifications, setVerifications] = useState<LiveVerificationItem[]>([]);
  const [roles, setRoles] = useState<StoredAdminRole[]>([]);
  const [features, setFeatures] = useState<StoredFeatureSetting[]>([]);
  const [keyStatus, setKeyStatus] = useState<ProviderKeyStatus | null>(null);
  const [dbLogs, setDbLogs] = useState<StoredActivityLog[]>([]);
  const [srvLogs, setSrvLogs] = useState<
    Array<{ id: string; actorEmail: string; action: string; target: string; summary: string; createdAt: number }>
  >([]);

  // Add/update Admin Role form state
  const [roleUid, setRoleUid] = useState('');
  const [roleEmail, setRoleEmail] = useState('');
  const [roleName, setRoleName] = useState<AdminRoleName>('reviewer');
  const [roleStatus, setRoleStatus] = useState<AdminRoleStatus>('active');
  const [rolePerms, setRolePerms] = useState<Partial<Record<AdminPermissionKey, boolean>>>({
    view_analytics: true,
    view_verifications: false,
    approve_verifications: false,
    manage_payments: false,
    manage_otp: false,
  });
  const [savingRole, setSavingRole] = useState(false);

  // Feature Toggle form state
  const [featAppId, setFeatAppId] = useState('default');
  const [featOtp, setFeatOtp] = useState(true);
  const [featStripe, setFeatStripe] = useState(true);
  const [featFlw, setFeatFlw] = useState(true);
  const [featOcr, setFeatOcr] = useState(true);
  const [featFace, setFeatFace] = useState(true);
  const [featAnalytics, setFeatAnalytics] = useState(true);
  const [savingFeat, setSavingFeat] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [an, ver, rl, ft, ks, dl, sl] = await Promise.all([
        fetchLiveAnalytics().catch(() => null),
        fetchServerVerifications().catch(() => []),
        listAdminRoles().catch(() => []),
        listFeatureSettings().catch(() => []),
        fetchProviderKeyStatus().catch(() => null),
        listActivityLogs().catch(() => []),
        fetchServerActivityLogs().catch(() => []),
      ]);
      setAnalytics(an);
      setVerifications(ver);
      setRoles(rl);
      setFeatures(ft);
      setKeyStatus(ks);
      setDbLogs(dl);
      setSrvLogs(sl);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRole(true);
    try {
      const existing = roles.some((r) => r.uid === roleUid.trim());
      await saveAdminRole({
        uid: roleUid,
        email: roleEmail,
        role: roleName,
        status: roleStatus,
        permissions: rolePerms,
        approvedBy: profile.email,
        actorUid: profile.id,
        isNew: !existing,
      });
      onToast('Admin role saved.', 'success');
      setRoleUid('');
      setRoleEmail('');
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save admin role.', 'error');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDecision = async (id: string, status: 'approved' | 'rejected') => {
    const res = await decideServerVerification(id, status, `Reviewed by ${profile.email}`);
    if (!res.ok) {
      onToast(res.error || 'Could not update verification.', 'error');
      return;
    }
    onToast(`Verification ${status}.`, 'success');
    await loadAll();
  };

  const handleSaveFeatures = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFeat(true);
    try {
      await saveFeatureSetting({
        appId: featAppId,
        otp_enabled: featOtp,
        stripe_enabled: featStripe,
        flutterwave_enabled: featFlw,
        ocr_enabled: featOcr,
        face_enabled: featFace,
        analytics_enabled: featAnalytics,
        actorUid: profile.id,
        actorEmail: profile.email,
      });
      onToast('Feature settings saved.', 'success');
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSavingFeat(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['analytics', 'Live Analytics'],
              ['verifications', `Verifications (${verifications.length})`],
              ['roles', `Admin Roles (${roles.length})`],
              ['features', 'Features & API Keys'],
              ['activity', 'Activity Log'],
            ] as Array<[SubTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors ${
                subTab === id
                  ? 'bg-[#1D1530] border-[#7C3AED] text-[#FACC15]'
                  : 'bg-[#09090D] border-[#262634] text-[#A6A3B8] hover:text-[#F4F3F8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="min-h-[36px] px-3 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-xs font-medium text-[#F4F3F8] inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#A6A3B8]">
          <Loader2 className="w-4 h-4 animate-spin text-[#FACC15]" />
          <span>Loading Super Admin data...</span>
        </div>
      )}

      {!loading && subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4">
              <div className="text-[11px] text-[#A6A3B8]">Live Visitors (5m)</div>
              <div className="text-2xl font-bold text-[#6EE7B7] mt-1">{analytics?.liveVisitors ?? 0}</div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4">
              <div className="text-[11px] text-[#A6A3B8]">Total Visitors</div>
              <div className="text-2xl font-bold text-[#F4F3F8] mt-1">{analytics?.totalUsers ?? 0}</div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4">
              <div className="text-[11px] text-[#A6A3B8]">Countries</div>
              <div className="text-2xl font-bold text-[#FACC15] mt-1">{analytics?.byCountry.length ?? 0}</div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4">
              <div className="text-[11px] text-[#A6A3B8]">Cities</div>
              <div className="text-2xl font-bold text-[#A78BFA] mt-1">{analytics?.byCity.length ?? 0}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              ['Countries', analytics?.byCountry ?? []],
              ['Cities', analytics?.byCity ?? []],
              ['Devices', analytics?.byDevice ?? []],
            ].map(([title, rows]) => (
              <div key={title as string} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-2">
                <div className="text-xs font-bold text-[#F4F3F8]">{title as string}</div>
                {(rows as Array<{ label: string; count: number }>).length === 0 ? (
                  <p className="text-xs text-[#78748C]">No visitor data yet.</p>
                ) : (
                  (rows as Array<{ label: string; count: number }>).map((r) => (
                    <div key={r.label} className="flex items-center justify-between text-xs">
                      <span className="text-[#A6A3B8] truncate">{r.label}</span>
                      <span className="text-[#F4F3F8] font-mono">{r.count}</span>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && subTab === 'verifications' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3 text-xs text-[#A6A3B8] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
            <span>Super Admin only: only masked metadata is stored. Raw ID/passport images and card numbers are never saved.</span>
          </div>
          {verifications.length === 0 ? (
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-5 text-xs text-[#78748C]">
              No OTP, ID/Passport OCR, or face detection submissions yet.
            </div>
          ) : (
            verifications.map((v) => (
              <div key={v.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-[#F4F3F8]">
                    {v.type.toUpperCase()} · <span className="font-mono text-[#FACC15]">{v.maskedValue}</span> · {v.status.toUpperCase()}
                  </div>
                  <div className="text-[#A6A3B8]">
                    App: {v.appSlug} · Country: {v.country} · Confidence: {Math.round(v.confidence * 100)}%
                  </div>
                </div>
                {v.status === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDecision(v.id, 'approved')}
                      className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecision(v.id, 'rejected')}
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {!loading && subTab === 'roles' && (
        <div className="space-y-4">
          <form onSubmit={handleSaveRole} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#FACC15]" /> Authorize or Update Admin Role
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={roleUid}
                onChange={(e) => setRoleUid(e.target.value)}
                placeholder="Firebase User UID"
                className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
                required
              />
              <input
                value={roleEmail}
                onChange={(e) => setRoleEmail(e.target.value)}
                placeholder="Admin Email"
                type="email"
                className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
                required
              />
              <select
                value={roleName}
                onChange={(e) => setRoleName(e.target.value as AdminRoleName)}
                className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
              >
                <option value="admin">Admin</option>
                <option value="reviewer">Verification Reviewer</option>
                <option value="analyst">Analytics Analyst</option>
              </select>
              <select
                value={roleStatus}
                onChange={(e) => setRoleStatus(e.target.value as AdminRoleStatus)}
                className="min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
              >
                <option value="active">Active (Approved)</option>
                <option value="pending">Pending Approval</option>
                <option value="revoked">Revoked</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {PERM_LABELS.map((p) => (
                <label key={p.key} className="inline-flex items-center gap-1.5 text-xs text-[#A6A3B8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(rolePerms[p.key])}
                    onChange={(e) => setRolePerms((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={savingRole}
              className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold"
            >
              {savingRole ? 'Saving...' : 'Save Admin Role'}
            </button>
          </form>

          <div className="space-y-2">
            {roles.map((r) => (
              <div key={r.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-3 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[#F4F3F8]">{r.email} · {r.role} ({r.status})</div>
                  <div className="text-[#78748C]">UID: {r.uid}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void removeAdminRole(r.uid, r.email, profile.id, profile.email).then(loadAll)}
                  className="p-2 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10"
                  aria-label="Revoke admin"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && subTab === 'features' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-2 text-xs">
            <div className="font-bold text-[#F4F3F8] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#FACC15]" /> Server API Key Status (env vars only)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>Stripe: <strong className={keyStatus?.stripeConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.stripeConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>Flutterwave: <strong className={keyStatus?.flutterwaveConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.flutterwaveConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>Twilio Verify OTP: <strong className={keyStatus?.otpConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.otpConfigured ? 'Configured' : 'Not set'}</strong></div>
            </div>
            <p className="text-[#78748C]">Secret keys stay exclusively in server environment variables and are never saved in Firestore or browser code.</p>
          </div>

          <form onSubmit={handleSaveFeatures} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8]">Per-App Feature Toggles</div>
            <input
              value={featAppId}
              onChange={(e) => setFeatAppId(e.target.value)}
              placeholder="App slug or 'default'"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
            />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-[#A6A3B8]">
              {[
                ['SIM Phone OTP', featOtp, setFeatOtp],
                ['Stripe Cards', featStripe, setFeatStripe],
                ['Flutterwave', featFlw, setFeatFlw],
                ['ID / Passport OCR', featOcr, setFeatOcr],
                ['Face Detection', featFace, setFeatFace],
                ['Analytics', featAnalytics, setFeatAnalytics],
              ].map(([lbl, val, setFn]) => (
                <label key={lbl as string} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => (setFn as (v: boolean) => void)(e.target.checked)}
                  />
                  <span>{lbl as string}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={savingFeat}
              className="min-h-[38px] px-4 rounded-xl bg-[#FACC15] text-[#09090D] text-xs font-bold"
            >
              {savingFeat ? 'Saving...' : 'Save Feature Flags'}
            </button>
          </form>

          {features.map((f) => (
            <div key={f.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-3 text-xs text-[#A6A3B8]">
              <strong className="text-[#F4F3F8]">{f.app_id}</strong> — OTP:{String(f.otp_enabled)} · Stripe:{String(f.stripe_enabled)} · FLW:{String(f.flutterwave_enabled)} · OCR:{String(f.ocr_enabled)} · Face:{String(f.face_enabled)}
            </div>
          ))}
        </div>
      )}

      {!loading && subTab === 'activity' && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#FACC15]" /> Immutable Admin Activity Log
          </div>
          {[...srvLogs.map((l) => ({
            id: l.id,
            actor: l.actorEmail,
            action: l.action,
            summary: l.summary,
            time: new Date(l.createdAt).toLocaleString(),
          })), ...dbLogs.map((l) => ({
            id: l.id,
            actor: l.actor_email,
            action: l.action,
            summary: l.summary,
            time: l.created_at ? new Date(l.created_at).toLocaleString() : '',
          }))].length === 0 ? (
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 text-xs text-[#78748C]">
              No activity recorded yet.
            </div>
          ) : (
            [...srvLogs.map((l) => ({
              id: l.id,
              actor: l.actorEmail,
              action: l.action,
              summary: l.summary,
              time: new Date(l.createdAt).toLocaleString(),
            })), ...dbLogs.map((l) => ({
              id: l.id,
              actor: l.actor_email,
              action: l.action,
              summary: l.summary,
              time: l.created_at ? new Date(l.created_at).toLocaleString() : '',
            }))].slice(0, 40).map((item) => (
              <div key={item.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-3 text-xs space-y-0.5">
                <div className="font-semibold text-[#F4F3F8]">{item.action} · <span className="text-[#FACC15]">{item.actor}</span></div>
                <div className="text-[#A6A3B8]">{item.summary}</div>
                <div className="text-[11px] text-[#78748C]">{item.time}</div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
