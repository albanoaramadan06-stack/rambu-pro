import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Eye,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Wifi,
} from 'lucide-react';
import type { UserProfile } from '../types';
import {
  BANKNOTE_ASPECT_RATIOS,
  classifyNetworkSignal,
  type BanknoteOpticalMetrics,
  type ImeiAnalysis,
  type ProductSerialAnalysis,
  type PsnAnalysis,
  type RecoveryGuideItem,
} from '../utils/superAdminTools';
import { AdminSecurityPanel } from './AdminSecurityPanel';

interface SuperAdminVaultPanelProps {
  profile: UserProfile;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

type VaultTab =
  | 'intl'
  | 'imei_psn'
  | 'product'
  | 'banknote'
  | 'recovery'
  | 'security'
  | 'network'
  | 'pin';

interface SecurityIncident {
  id: string;
  ipHash: string;
  reason: string;
  path: string;
  action: 'blocked' | 'lockout' | 'flagged';
  summary: string;
  createdAt: number;
}

interface ToolCheckLog {
  id: string;
  kind: string;
  maskedInput: string;
  verdict: string;
  note: string;
  createdAt: number;
}

interface WifiSummary {
  id: string;
  ssid: string;
  notes: string;
  updatedAt: number;
}

interface RegistryItem {
  serial: string;
  label: string;
  addedAt: number;
}

interface VaultKeyStatus {
  geminiConfigured: boolean;
  stripeConfigured: boolean;
  flutterwaveConfigured: boolean;
  twilioOtpConfigured: boolean;
  imeiProviderConfigured: boolean;
  psnProviderConfigured: boolean;
  productProviderConfigured: boolean;
}

export function SuperAdminVaultPanel({ profile, onToast }: SuperAdminVaultPanelProps) {
  // Vault session token is kept strictly in React memory — NEVER localStorage/sessionStorage.
  const [vaultToken, setVaultToken] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState<boolean>(false);
  const [envOverride, setEnvOverride] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Setup / Login form state
  const [emailInput, setEmailInput] = useState(profile.email || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');

  // Unlocked dashboard state
  const [tab, setTab] = useState<VaultTab>('intl');
  const [keyStatus, setKeyStatus] = useState<VaultKeyStatus | null>(null);

  // IMEI & PSN state
  const [imeiInput, setImeiInput] = useState('');
  const [imeiResult, setImeiResult] = useState<ImeiAnalysis | null>(null);
  const [psnInput, setPsnInput] = useState('');
  const [psnResult, setPsnResult] = useState<PsnAnalysis | null>(null);
  const [toolBusy, setToolBusy] = useState(false);

  // Product Serial state
  const [productInput, setProductInput] = useState('');
  const [productResult, setProductResult] = useState<ProductSerialAnalysis | null>(null);
  const [registry, setRegistry] = useState<RegistryItem[]>([]);
  const [regSerial, setRegSerial] = useState('');
  const [regLabel, setRegLabel] = useState('');

  // Banknote camera state (ephemeral on-device processing only!)
  const [bankCurrency, setBankCurrency] = useState('USD');
  const [bankResult, setBankResult] = useState<BanknoteOpticalMetrics | null>(null);
  const [bankStatus, setBankStatus] = useState<string>('');
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Recovery guides
  const [guides, setGuides] = useState<RecoveryGuideItem[]>([]);

  // Security detector state
  const [incidents, setIncidents] = useState<SecurityIncident[]>([]);
  const [lockouts, setLockouts] = useState<Array<{ ipHash: string; until: number }>>([]);
  const [checkLogs, setCheckLogs] = useState<ToolCheckLog[]>([]);

  // Network & Owner WiFi Vault state
  const [netInfo, setNetInfo] = useState<{
    online: boolean;
    effectiveType: string;
    downlink: number | null;
    rtt: number | null;
    transferKb: number;
    resourceCount: number;
    storageUsedMb: number | null;
    storageQuotaMb: number | null;
    measuredPingMs: number | null;
  }>({
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    effectiveType: 'unknown',
    downlink: null,
    rtt: null,
    transferKb: 0,
    resourceCount: 0,
    storageUsedMb: null,
    storageQuotaMb: null,
    measuredPingMs: null,
  });
  const [wifiItems, setWifiItems] = useState<WifiSummary[]>([]);
  const [wifiConsent, setWifiConsent] = useState(false);
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiNotes, setWifiNotes] = useState('');
  const [revealPin, setRevealPin] = useState('');
  const [revealedWifi, setRevealedWifi] = useState<{ id: string; ssid: string; password: string } | null>(null);

  // Change PIN state
  const [changePw, setChangePw] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const vaultFetch = useCallback(
    async (path: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      if (vaultToken) headers.set('Authorization', `Bearer ${vaultToken}`);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(path, { ...init, headers });
      if (res.status === 401 && vaultToken) {
        setVaultToken(null);
        setAuthError('Vault session expired. Unlock again with email, password, and PIN.');
      }
      return res;
    },
    [vaultToken]
  );

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/super-admin/status', { cache: 'no-store' });
      const data = (await res.json()) as { configured?: boolean; envOverride?: boolean };
      setConfigured(Boolean(data.configured));
      setEnvOverride(Boolean(data.envOverride));
    } catch {
      setAuthError('Could not reach Super Admin verification server.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const loadVaultData = useCallback(async () => {
    if (!vaultToken) return;
    try {
      const [ksRes, regRes, gdRes, secRes, logRes, wifiRes] = await Promise.all([
        vaultFetch('/api/super-admin/keys-status'),
        vaultFetch('/api/super-admin/tools/product/registry'),
        vaultFetch('/api/super-admin/recovery-guides'),
        vaultFetch('/api/super-admin/security/events'),
        vaultFetch('/api/super-admin/check-logs'),
        vaultFetch('/api/super-admin/wifi/list'),
      ]);
      if (ksRes.ok) setKeyStatus((await ksRes.json()) as VaultKeyStatus);
      if (regRes.ok) setRegistry(((await regRes.json()) as { items?: RegistryItem[] }).items ?? []);
      if (gdRes.ok) setGuides(((await gdRes.json()) as { guides?: RecoveryGuideItem[] }).guides ?? []);
      if (secRes.ok) {
        const sData = (await secRes.json()) as {
          incidents?: SecurityIncident[];
          activeLockouts?: Array<{ ipHash: string; until: number }>;
        };
        setIncidents(sData.incidents ?? []);
        setLockouts(sData.activeLockouts ?? []);
      }
      if (logRes.ok) setCheckLogs(((await logRes.json()) as { logs?: ToolCheckLog[] }).logs ?? []);
      if (wifiRes.ok) setWifiItems(((await wifiRes.json()) as { items?: WifiSummary[] }).items ?? []);
    } catch {
      // Quietly handle transient errors
    }
  }, [vaultToken, vaultFetch]);

  useEffect(() => {
    if (vaultToken) void loadVaultData();
  }, [vaultToken, loadVaultData]);

  const refreshNetworkMetrics = useCallback(async () => {
    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; downlink?: number; rtt?: number };
    };
    const conn = nav.connection;
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const totalBytes = entries.reduce((sum, e) => sum + (e.transferSize || 0), 0);
    let usedMb: number | null = null;
    let quotaMb: number | null = null;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') usedMb = Math.round((est.usage / 1048576) * 100) / 100;
        if (typeof est.quota === 'number') quotaMb = Math.round(est.quota / 1048576);
      }
    } catch {
      // Ignore storage estimate denial
    }
    let pingMs: number | null = null;
    try {
      const t0 = performance.now();
      await fetch('/api/intl/status', { cache: 'no-store' });
      pingMs = Math.round(performance.now() - t0);
    } catch {
      pingMs = null;
    }
    setNetInfo({
      online: navigator.onLine,
      effectiveType: conn?.effectiveType || 'unknown',
      downlink: typeof conn?.downlink === 'number' ? conn.downlink : null,
      rtt: typeof conn?.rtt === 'number' ? conn.rtt : null,
      transferKb: Math.round(totalBytes / 1024),
      resourceCount: entries.length,
      storageUsedMb: usedMb,
      storageQuotaMb: quotaMb,
      measuredPingMs: pingMs,
    });
  }, []);

  useEffect(() => {
    if (vaultToken && tab === 'network') {
      void refreshNetworkMetrics();
    }
  }, [vaultToken, tab, refreshNetworkMetrics]);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (pinInput.trim() !== pinConfirmInput.trim()) {
      setAuthError('PIN confirmation does not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/super-admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          password: passwordInput,
          pin: pinInput.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Could not complete Super Admin setup.');
        return;
      }
      setConfigured(true);
      setVaultToken(data.token);
      setPasswordInput('');
      setPinInput('');
      setPinConfirmInput('');
      onToast('Super Admin Vault created and unlocked.', 'success');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/super-admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          password: passwordInput,
          pin: pinInput.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Invalid credentials.');
        return;
      }
      setVaultToken(data.token);
      setPasswordInput('');
      setPinInput('');
      onToast('Super Admin Vault unlocked.', 'success');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLock = async () => {
    stopCamera();
    await vaultFetch('/api/super-admin/logout', { method: 'POST' }).catch(() => {});
    setVaultToken(null);
    setRevealedWifi(null);
    onToast('Super Admin Vault locked.', 'info');
  };

  const handleCheckImei = async (e: React.FormEvent) => {
    e.preventDefault();
    setToolBusy(true);
    try {
      const res = await vaultFetch('/api/super-admin/tools/imei', {
        method: 'POST',
        body: JSON.stringify({ imei: imeiInput }),
      });
      const data = (await res.json()) as { result?: ImeiAnalysis; error?: string };
      if (!res.ok || !data.result) {
        onToast(data.error || 'IMEI check failed.', 'error');
        return;
      }
      setImeiResult(data.result);
      void loadVaultData();
    } finally {
      setToolBusy(false);
    }
  };

  const handleCheckPsn = async (e: React.FormEvent) => {
    e.preventDefault();
    setToolBusy(true);
    try {
      const res = await vaultFetch('/api/super-admin/tools/psn', {
        method: 'POST',
        body: JSON.stringify({ value: psnInput }),
      });
      const data = (await res.json()) as { result?: PsnAnalysis; error?: string };
      if (!res.ok || !data.result) {
        onToast(data.error || 'PSN check failed.', 'error');
        return;
      }
      setPsnResult(data.result);
      void loadVaultData();
    } finally {
      setToolBusy(false);
    }
  };

  const handleCheckProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setToolBusy(true);
    try {
      const res = await vaultFetch('/api/super-admin/tools/product', {
        method: 'POST',
        body: JSON.stringify({ serial: productInput }),
      });
      const data = (await res.json()) as { result?: ProductSerialAnalysis; error?: string };
      if (!res.ok || !data.result) {
        onToast(data.error || 'Product check failed.', 'error');
        return;
      }
      setProductResult(data.result);
      void loadVaultData();
    } finally {
      setToolBusy(false);
    }
  };

  const handleAddRegistry = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await vaultFetch('/api/super-admin/tools/product/registry', {
      method: 'POST',
      body: JSON.stringify({ serial: regSerial, label: regLabel }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      onToast(data.error || 'Could not save serial.', 'error');
      return;
    }
    setRegSerial('');
    setRegLabel('');
    onToast('Authentic serial added.', 'success');
    void loadVaultData();
  };

  // Ephemeral on-device banknote optical check (never uploads image!)
  const analyzeCanvasPixels = async (source: HTMLVideoElement | ImageBitmap, width: number, height: number) => {
    const canvas = document.createElement('canvas');
    const w = Math.min(320, Math.max(80, width));
    const h = Math.max(40, Math.round((height / Math.max(1, width)) * w));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(source, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h).data;

    // Immediately clear canvas pixels from memory
    ctx.clearRect(0, 0, w, h);
    canvas.width = 0;
    canvas.height = 0;

    let edgeSum = 0;
    let brightCount = 0;
    let satSum = 0;
    const total = w * h;
    for (let i = 0; i < img.length; i += 4) {
      const r = img[i];
      const g = img[i + 1];
      const b = img[i + 2];
      const lum = (r + g + b) / 3;
      if (lum > 242) brightCount += 1;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      satSum += mx === 0 ? 0 : (mx - mn) / mx;
      if (i + 4 < img.length) {
        const nextLum = (img[i + 4] + img[i + 5] + img[i + 6]) / 3;
        edgeSum += Math.abs(lum - nextLum);
      }
    }
    const sharpnessScore = Math.min(100, Math.round((edgeSum / total) * 5.2));
    const avgSat = satSum / total;
    const colorBalanceScore = Math.max(10, Math.min(100, Math.round(100 - Math.abs(avgSat - 0.24) * 180)));
    const glarePercent = Math.min(100, Math.round((brightCount / total) * 100));
    const expectedRatio = BANKNOTE_ASPECT_RATIOS[bankCurrency]?.ratio ?? 2.1;
    const actualRatio = width / Math.max(1, height);
    const aspectRatioMatch = Math.abs(actualRatio - expectedRatio) <= 0.45;

    const res = await vaultFetch('/api/super-admin/tools/banknote', {
      method: 'POST',
      body: JSON.stringify({
        currency: bankCurrency,
        sharpnessScore,
        colorBalanceScore,
        aspectRatioMatch,
        glarePercent,
      }),
    });
    const data = (await res.json()) as { result?: BanknoteOpticalMetrics; error?: string };
    if (res.ok && data.result) {
      setBankResult(data.result);
      setBankStatus('Image analyzed in memory and immediately wiped. No photo was uploaded or stored.');
      void loadVaultData();
    } else {
      setBankStatus(data.error || 'Could not record optical check.');
    }
  };

  const handleStartBanknoteCamera = async () => {
    setBankStatus('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setBankStatus('Camera is unavailable on this device. You can select a photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraActive(true);
    } catch {
      setBankStatus('Camera permission denied. Choose a local image instead or continue normally.');
    }
  };

  const handleBanknoteCapture = async () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) {
      setBankStatus('Start the camera first.');
      return;
    }
    await analyzeCanvasPixels(vid, vid.videoWidth, vid.videoHeight);
    stopCamera();
  };

  const handleBanknoteFile = async (file: File | null) => {
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      await analyzeCanvasPixels(bmp, bmp.width, bmp.height);
      bmp.close();
    } catch {
      setBankStatus('Could not inspect that image file.');
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim() !== newPinConfirm.trim()) {
      onToast('New PIN confirmation does not match.', 'error');
      return;
    }
    setToolBusy(true);
    try {
      const res = await vaultFetch('/api/super-admin/pin/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: changePw, newPin: newPin.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        onToast(data.error || 'Could not change PIN.', 'error');
        return;
      }
      setChangePw('');
      setNewPin('');
      setNewPinConfirm('');
      onToast(data.message || 'PIN updated.', 'success');
      void loadVaultData();
    } finally {
      setToolBusy(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#A6A3B8]">
        <Loader2 className="w-4 h-4 animate-spin text-[#FACC15]" />
        <span>Checking Super Admin Vault...</span>
      </div>
    );
  }

  // First-Time Setup OR Locked Sign-In Screen
  if (!vaultToken) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl bg-[#09090D] border border-[#7C3AED]/50 p-5 sm:p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#FACC15]">
            <Lock className="w-5 h-5" />
            <h3 className="font-display text-lg font-bold text-[#F4F3F8]">
              {configured ? 'Unlock Super Admin Vault' : 'First-Time Super Admin Setup'}
            </h3>
          </div>
          <p className="text-xs text-[#A6A3B8] leading-relaxed">
            {configured
              ? 'Enter your Super Admin email, password, and PIN to access analytics, verifications, IMEI/PSN/product/banknote checkers, security detector, and recovery tools.'
              : 'Create your Super Admin email, password (10+ chars with letters & numbers), and private 4–8 digit PIN. Your password and PIN are hashed on the server with scrypt and locked permanently after setup.'}
          </p>
        </div>

        {authError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {authError}
          </div>
        )}

        <form onSubmit={configured ? handleLogin : handleSetup} className="space-y-3">
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Super Admin email"
            autoComplete="username"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          <input
            type="password"
            required
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder={configured ? 'Super Admin password' : 'Create password (min 10 chars, letters + digits)'}
            autoComplete={configured ? 'current-password' : 'new-password'}
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          <input
            type="password"
            inputMode="numeric"
            required
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D+/g, '').slice(0, 8))}
            placeholder={configured ? 'Enter PIN' : 'Create 4–8 digit PIN'}
            autoComplete="off"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
          />
          {!configured && (
            <input
              type="password"
              inputMode="numeric"
              required
              value={pinConfirmInput}
              onChange={(e) => setPinConfirmInput(e.target.value.replace(/\D+/g, '').slice(0, 8))}
              placeholder="Confirm PIN"
              autoComplete="off"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none"
            />
          )}
          <button
            type="submit"
            disabled={authBusy}
            className="w-full min-h-[42px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-xs font-bold inline-flex items-center justify-center gap-2"
          >
            {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
            <span>{configured ? 'Unlock Super Admin' : 'Create & Lock Super Admin'}</span>
          </button>
        </form>

        <p className="text-[11px] text-[#78748C]">
          Protected by server-side scrypt hashing, brute-force lockout, and in-memory session tokens. Normal users cannot see or access this vault.
          {envOverride ? ' (Managed via server environment variables.)' : ''}
        </p>
      </div>
    );
  }

  const signal = classifyNetworkSignal({
    online: netInfo.online,
    rttMs: netInfo.measuredPingMs ?? netInfo.rtt,
    downlinkMbps: netInfo.downlink,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#262634]">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['intl', 'Intl & Roles'],
              ['imei_psn', 'IMEI & PSN'],
              ['product', 'Product Serial'],
              ['banknote', 'Banknote Scan'],
              ['recovery', 'Recovery Center'],
              ['security', `Security (${incidents.length})`],
              ['network', 'Network & WiFi'],
              ['pin', 'PIN & Keys'],
            ] as Array<[VaultTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                tab === id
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
          onClick={() => void handleLock()}
          className="min-h-[34px] px-3 rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Lock className="w-3.5 h-3.5" /> Lock Vault
        </button>
      </div>

      {tab === 'intl' && <AdminSecurityPanel profile={profile} onToast={onToast} />}

      {tab === 'imei_psn' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form onSubmit={handleCheckImei} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#FACC15]" /> IMEI Checker (15-Digit Luhn &amp; TAC)
            </div>
            <input
              value={imeiInput}
              onChange={(e) => setImeiInput(e.target.value)}
              placeholder="Enter 15-digit IMEI (dial *#06#)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
              required
            />
            <button
              type="submit"
              disabled={toolBusy}
              className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold"
            >
              Verify IMEI
            </button>
            {imeiResult && (
              <div className="rounded-lg bg-[#111118] border border-[#262634] p-3 text-xs space-y-1">
                <div>Format: <strong className={imeiResult.validFormat ? 'text-emerald-400' : 'text-rose-400'}>{imeiResult.validFormat ? 'Valid 15 digits' : 'Invalid'}</strong></div>
                <div>Luhn Check: <strong className={imeiResult.luhnPassed ? 'text-emerald-400' : 'text-rose-400'}>{imeiResult.luhnPassed ? 'PASSED' : 'FAILED'}</strong></div>
                <div>TAC / OEM Hint: <span className="text-[#F4F3F8]">{imeiResult.manufacturerHint}</span></div>
                <div>Blacklist API: <span className="text-[#FACC15]">{imeiResult.blacklistStatus}</span></div>
                <p className="text-[11px] text-[#78748C] pt-1">{imeiResult.note}</p>
              </div>
            )}
          </form>

          <form onSubmit={handleCheckPsn} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FACC15]" /> PSN / PlayStation Serial Checker
            </div>
            <input
              value={psnInput}
              onChange={(e) => setPsnInput(e.target.value)}
              placeholder="e.g. CFI-1215A, CUH-2216A, or PSN Online ID"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
              required
            />
            <button
              type="submit"
              disabled={toolBusy}
              className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold"
            >
              Check PSN / Serial
            </button>
            {psnResult && (
              <div className="rounded-lg bg-[#111118] border border-[#262634] p-3 text-xs space-y-1">
                <div>Status: <strong className={psnResult.valid ? 'text-emerald-400' : 'text-rose-400'}>{psnResult.valid ? 'VALID FORMAT' : 'UNRECOGNIZED'}</strong></div>
                <div>Type: <span className="text-[#F4F3F8] uppercase">{psnResult.kind}</span></div>
                <div>Region Hint: <span className="text-[#F4F3F8]">{psnResult.regionHint}</span></div>
                <p className="text-[11px] text-[#78748C] pt-1">{psnResult.note}</p>
              </div>
            )}
          </form>
        </div>
      )}

      {tab === 'product' && (
        <div className="space-y-4">
          <form onSubmit={handleCheckProduct} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#FACC15]" /> Fake Product Checker by Serial Number
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={productInput}
                onChange={(e) => setProductInput(e.target.value)}
                placeholder="Enter product serial number"
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
                required
              />
              <button
                type="submit"
                disabled={toolBusy}
                className="min-h-[40px] px-4 rounded-xl bg-[#FACC15] text-[#09090D] text-xs font-bold"
              >
                Scan Serial
              </button>
            </div>
            {productResult && (
              <div className="rounded-lg bg-[#111118] border border-[#262634] p-3 text-xs space-y-1">
                <div>
                  Verdict:{' '}
                  <strong
                    className={
                      productResult.verdict === 'verified_registered'
                        ? 'text-emerald-400'
                        : productResult.verdict === 'suspicious_pattern'
                          ? 'text-rose-400'
                          : 'text-[#FACC15]'
                    }
                  >
                    {productResult.verdict.replace(/_/g, ' ').toUpperCase()}
                  </strong>
                </div>
                <div>Character Diversity Score: {productResult.entropyScore}/100</div>
                {productResult.flags.length > 0 && (
                  <div className="text-rose-300">Flags: {productResult.flags.join(', ')}</div>
                )}
                <p className="text-[11px] text-[#78748C]">{productResult.note}</p>
              </div>
            )}
          </form>

          <form onSubmit={handleAddRegistry} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8]">Authentic Serial Registry ({registry.length})</div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
              <input
                value={regSerial}
                onChange={(e) => setRegSerial(e.target.value)}
                placeholder="Authentic serial code"
                className="min-h-[38px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
                required
              />
              <input
                value={regLabel}
                onChange={(e) => setRegLabel(e.target.value)}
                placeholder="Product / batch label"
                className="min-h-[38px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
                required
              />
              <button type="submit" className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] text-white text-xs font-bold">
                Add
              </button>
            </div>
            <div className="space-y-1.5">
              {registry.map((item) => (
                <div key={item.serial} className="flex items-center justify-between text-xs bg-[#111118] rounded-lg px-3 py-2 border border-[#262634]">
                  <div>
                    <span className="font-mono text-[#FACC15]">{item.serial}</span> · <span className="text-[#A6A3B8]">{item.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void vaultFetch(`/api/super-admin/tools/product/registry/${encodeURIComponent(item.serial)}`, {
                        method: 'DELETE',
                      }).then(loadVaultData)
                    }
                    className="text-rose-300 hover:text-rose-200 p-1"
                    aria-label="Remove serial"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </form>
        </div>
      )}

      {tab === 'banknote' && (
        <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#FACC15]" /> Fake Banknote Checker (Optical Screening Indicator)
            </div>
            <p className="text-[11px] text-[#A6A3B8]">
              Analyzes print sharpness, color balance, glare, and aspect ratio on-device in RAM only. Photos are wiped instantly and never uploaded or stored. Always verify watermark, UV thread, and raised ink manually — this is not central-bank certified.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={bankCurrency}
              onChange={(e) => setBankCurrency(e.target.value)}
              className="min-h-[38px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
            >
              {Object.entries(BANKNOTE_ASPECT_RATIOS).map(([code, meta]) => (
                <option key={code} value={code}>
                  {meta.label}
                </option>
              ))}
            </select>
            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void handleStartBanknoteCamera()}
                className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] text-white text-xs font-bold"
              >
                Start Camera
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleBanknoteCapture()}
                className="min-h-[38px] px-4 rounded-xl bg-[#FACC15] text-[#09090D] text-xs font-bold"
              >
                Capture &amp; Analyze
              </button>
            )}
            <label className="min-h-[38px] px-3 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-xs text-[#F4F3F8] inline-flex items-center cursor-pointer">
              <span>Or Pick Local Photo</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  e.target.value = '';
                  void handleBanknoteFile(f);
                }}
              />
            </label>
          </div>
          {cameraActive && (
            <video ref={videoRef} autoPlay muted playsInline className="w-full max-w-md rounded-xl border border-[#262634] bg-black" />
          )}
          {bankStatus && <p className="text-xs text-[#FACC15]">{bankStatus}</p>}
          {bankResult && (
            <div className="rounded-lg bg-[#111118] border border-[#262634] p-3 text-xs grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div>Overall Score: <strong className="text-[#FACC15]">{bankResult.overallScore}/100</strong></div>
              <div>Sharpness: <strong>{bankResult.sharpnessScore}/100</strong></div>
              <div>Color Balance: <strong>{bankResult.colorBalanceScore}/100</strong></div>
              <div>Proportion Match: <strong>{bankResult.aspectRatioMatch ? 'Yes' : 'No'}</strong></div>
              <div>Glare: <strong>{bankResult.glarePercent}%</strong></div>
              <div>Verdict: <strong className="text-emerald-400">{bankResult.verdict.replace(/_/g, ' ')}</strong></div>
            </div>
          )}
        </div>
      )}

      {tab === 'recovery' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {guides.map((g) => (
            <div key={g.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-2.5 text-xs">
              <div className="font-bold text-[#F4F3F8] flex items-center gap-2">
                <LifeBuoy className="w-4 h-4 text-[#FACC15]" /> {g.title}
              </div>
              <p className="text-[#A6A3B8]">{g.summary}</p>
              <ol className="list-decimal list-inside space-y-1 text-[#D6D3E2] text-[11px]">
                {g.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2 pt-1">
                {g.officialLinks.map((lnk) => (
                  <a
                    key={lnk.url}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A78BFA] hover:underline"
                  >
                    <span>{lnk.label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#FACC15]" /> Automatic Security Detector
            </div>
            <button
              type="button"
              onClick={() => void loadVaultData()}
              className="min-h-[32px] px-3 rounded-lg border border-[#262634] text-xs text-[#F4F3F8] inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          {lockouts.length > 0 && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2 text-xs">
              <div className="font-bold text-rose-200">Active Temporary Lockouts ({lockouts.length})</div>
              {lockouts.map((l) => (
                <div key={l.ipHash} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-rose-100">IP Hash: {l.ipHash} · until {new Date(l.until).toLocaleTimeString()}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void vaultFetch('/api/super-admin/security/unblock', {
                        method: 'POST',
                        body: JSON.stringify({ ipHash: l.ipHash }),
                      }).then(loadVaultData)
                    }
                    className="px-2.5 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2">
            {incidents.length === 0 ? (
              <p className="text-xs text-[#78748C]">No suspicious logins, spam bursts, or attack probes recorded.</p>
            ) : (
              incidents.slice(0, 30).map((inc) => (
                <div key={inc.id} className="rounded-xl bg-[#09090D] border border-[#262634] p-3 text-xs space-y-0.5">
                  <div className="font-semibold text-[#F4F3F8]">
                    {inc.reason} · <span className={inc.action === 'blocked' || inc.action === 'lockout' ? 'text-rose-400' : 'text-[#FACC15]'}>{inc.action.toUpperCase()}</span>
                  </div>
                  <div className="text-[#A6A3B8]">{inc.summary}</div>
                  <div className="text-[11px] text-[#78748C] font-mono">
                    {inc.path} · hash:{inc.ipHash} · {new Date(inc.createdAt).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
          {checkLogs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#262634]">
              <div className="text-xs font-bold text-[#F4F3F8]">Masked Tool Verification Log</div>
              {checkLogs.slice(0, 20).map((c) => (
                <div key={c.id} className="rounded-lg bg-[#09090D] border border-[#262634] p-2.5 text-xs flex justify-between gap-2">
                  <span className="text-[#A6A3B8]"><strong className="text-[#F4F3F8] uppercase">{c.kind}</strong> · {c.maskedInput} · {c.note}</span>
                  <span className="font-mono text-[#FACC15] shrink-0">{c.verdict}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'network' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3">
              <div className="text-[#A6A3B8]">Signal Quality</div>
              <div
                className={`text-lg font-bold mt-1 ${
                  signal.color === 'emerald'
                    ? 'text-emerald-400'
                    : signal.color === 'amber'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {signal.rating}
              </div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3">
              <div className="text-[#A6A3B8]">Latency / RTT</div>
              <div className="text-lg font-bold text-[#F4F3F8] mt-1">{netInfo.measuredPingMs ?? netInfo.rtt ?? '—'} ms</div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3">
              <div className="text-[#A6A3B8]">Session Data</div>
              <div className="text-lg font-bold text-[#FACC15] mt-1">{netInfo.transferKb} KB</div>
            </div>
            <div className="rounded-xl bg-[#09090D] border border-[#262634] p-3">
              <div className="text-[#A6A3B8]">Network Type</div>
              <div className="text-lg font-bold text-[#A78BFA] mt-1 uppercase">{netInfo.effectiveType}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void refreshNetworkMetrics()}
            className="min-h-[36px] px-3.5 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-xs font-semibold text-[#F4F3F8] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Re-Test Signal &amp; Data Usage
          </button>

          <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3 text-xs">
            <div className="font-bold text-[#F4F3F8] flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#FACC15]" /> Owner Device Saved WiFi Vault (PIN + Consent Required)
            </div>
            <p className="text-[11px] text-[#A6A3B8]">
              Browsers never let websites silently read your phone or computer&apos;s saved WiFi passwords. On Android, view your own password in <strong>Settings → Network → Wi-Fi → Gear → Share</strong>. You may optionally store your own encrypted WiFi note here; revealing it requires explicit consent and your Super Admin PIN.
            </p>
            <label className="inline-flex items-center gap-2 text-xs text-[#D6D3E2] cursor-pointer">
              <input
                type="checkbox"
                checked={wifiConsent}
                onChange={(e) => setWifiConsent(e.target.checked)}
              />
              <span>I confirm this is my own authorized device and grant permission.</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={wifiSsid}
                onChange={(e) => setWifiSsid(e.target.value)}
                placeholder="WiFi Name (SSID)"
                className="min-h-[38px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
              />
              <input
                type="password"
                value={wifiPass}
                onChange={(e) => setWifiPass(e.target.value)}
                placeholder="WiFi Password"
                className="min-h-[38px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
              />
              <button
                type="button"
                disabled={!wifiConsent}
                onClick={async () => {
                  const res = await vaultFetch('/api/super-admin/wifi/save', {
                    method: 'POST',
                    body: JSON.stringify({ ssid: wifiSsid, password: wifiPass, notes: wifiNotes, ownerConsent: wifiConsent }),
                  });
                  const d = (await res.json().catch(() => ({}))) as { error?: string };
                  if (!res.ok) {
                    onToast(d.error || 'Could not save WiFi entry.', 'error');
                    return;
                  }
                  setWifiSsid('');
                  setWifiPass('');
                  setWifiNotes('');
                  onToast('Saved encrypted WiFi note.', 'success');
                  void loadVaultData();
                }}
                className="min-h-[38px] px-4 rounded-xl bg-[#7C3AED] disabled:opacity-40 text-white text-xs font-bold"
              >
                Save Encrypted
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                value={revealPin}
                onChange={(e) => setRevealPin(e.target.value.replace(/\D+/g, '').slice(0, 8))}
                placeholder="PIN to reveal"
                className="w-40 min-h-[34px] px-3 rounded-lg bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
              />
              {revealedWifi && (
                <div className="text-xs text-emerald-400 font-mono">
                  {revealedWifi.ssid}: <strong>{revealedWifi.password}</strong>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              {wifiItems.map((w) => (
                <div key={w.id} className="flex items-center justify-between bg-[#111118] border border-[#262634] rounded-lg px-3 py-2">
                  <span className="font-semibold text-[#F4F3F8]">{w.ssid}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!wifiConsent || !revealPin}
                      onClick={async () => {
                        const res = await vaultFetch('/api/super-admin/wifi/reveal', {
                          method: 'POST',
                          body: JSON.stringify({ id: w.id, pin: revealPin, ownerConsent: wifiConsent }),
                        });
                        const d = (await res.json().catch(() => ({}))) as { ssid?: string; password?: string; error?: string };
                        if (!res.ok || !d.password) {
                          onToast(d.error || 'Could not reveal.', 'error');
                          return;
                        }
                        setRevealedWifi({ id: w.id, ssid: d.ssid || w.ssid, password: d.password });
                        setRevealPin('');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#7C3AED]/60 text-[#A78BFA] text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                    >
                      <Eye className="w-3 h-3" /> Reveal
                    </button>
                    <button
                      type="button"
                      onClick={() => void vaultFetch(`/api/super-admin/wifi/${encodeURIComponent(w.id)}`, { method: 'DELETE' }).then(loadVaultData)}
                      className="text-rose-300 p-1"
                      aria-label="Delete WiFi note"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'pin' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form onSubmit={handleChangePin} className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-3">
            <div className="text-xs font-bold text-[#F4F3F8] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#FACC15]" /> Change Super Admin PIN
            </div>
            <p className="text-[11px] text-[#A6A3B8]">Current password confirmation is required before updating your hashed PIN.</p>
            <input
              type="password"
              required
              value={changePw}
              onChange={(e) => setChangePw(e.target.value)}
              placeholder="Confirm current password"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs text-[#F4F3F8]"
            />
            <input
              type="password"
              inputMode="numeric"
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D+/g, '').slice(0, 8))}
              placeholder="New 4–8 digit PIN"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
            />
            <input
              type="password"
              inputMode="numeric"
              required
              value={newPinConfirm}
              onChange={(e) => setNewPinConfirm(e.target.value.replace(/\D+/g, '').slice(0, 8))}
              placeholder="Confirm new PIN"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#111118] border border-[#262634] text-xs font-mono text-[#F4F3F8]"
            />
            <button
              type="submit"
              disabled={toolBusy || envOverride}
              className="min-h-[38px] px-4 rounded-xl bg-[#FACC15] disabled:opacity-50 text-[#09090D] text-xs font-bold"
            >
              {envOverride ? 'Managed by Env Var' : 'Update Hashed PIN'}
            </button>
          </form>

          <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-2 text-xs">
            <div className="font-bold text-[#F4F3F8]">Server API Key Status (env vars only)</div>
            <div className="space-y-1 text-[#A6A3B8]">
              <div>Gemini AI: <strong className={keyStatus?.geminiConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.geminiConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>Stripe: <strong className={keyStatus?.stripeConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.stripeConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>Flutterwave: <strong className={keyStatus?.flutterwaveConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.flutterwaveConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>Twilio OTP: <strong className={keyStatus?.twilioOtpConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.twilioOtpConfigured ? 'Configured' : 'Not set'}</strong></div>
              <div>IMEI API Provider: <strong className={keyStatus?.imeiProviderConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.imeiProviderConfigured ? 'Configured' : 'Local Luhn + TAC'}</strong></div>
              <div>PSN API Provider: <strong className={keyStatus?.psnProviderConfigured ? 'text-emerald-400' : 'text-amber-300'}>{keyStatus?.psnProviderConfigured ? 'Configured' : 'Local Format Check'}</strong></div>
            </div>
            <p className="text-[11px] text-[#78748C] pt-1">
              Secrets never appear in frontend code or to normal users.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
