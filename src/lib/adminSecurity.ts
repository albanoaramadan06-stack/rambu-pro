import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  sanitizeActivitySummary,
  type AdminPermissionKey,
  type AdminRoleName,
  type AdminRoleStatus,
} from '../utils/appIntlSecurity';

export interface StoredAdminRole {
  id: string;
  uid: string;
  email: string;
  role: AdminRoleName;
  status: AdminRoleStatus;
  permissions: Partial<Record<AdminPermissionKey, boolean>>;
  approved_by: string;
  created_at?: string;
  updated_at?: string;
}

export interface StoredActivityLog {
  id: string;
  actor_uid: string;
  actor_email: string;
  action: string;
  target: string;
  summary: string;
  created_at?: string;
}

export interface StoredFeatureSetting {
  id: string;
  app_id: string;
  otp_enabled: boolean;
  stripe_enabled: boolean;
  flutterwave_enabled: boolean;
  ocr_enabled: boolean;
  face_enabled: boolean;
  analytics_enabled: boolean;
  updated_by: string;
  updated_at?: string;
}

export interface LiveAnalyticsResponse {
  liveVisitors: number;
  totalUsers: number;
  byCountry: Array<{ label: string; count: number }>;
  byCity: Array<{ label: string; count: number }>;
  byDevice: Array<{ label: string; count: number }>;
  byOs: Array<{ label: string; count: number }>;
  byBrowser: Array<{ label: string; count: number }>;
  byApp: Array<{ label: string; count: number }>;
  recent: Array<{
    appSlug: string;
    country: string;
    city: string;
    deviceType: string;
    os: string;
    browser: string;
    lastSeenAt: number;
  }>;
}

export interface LiveVerificationItem {
  id: string;
  appSlug: string;
  userId: string;
  userEmailMasked: string;
  type: 'phone_otp' | 'id_ocr' | 'passport_ocr' | 'face_detection';
  status: 'pending' | 'approved' | 'rejected';
  maskedValue: string;
  country: string;
  confidence: number;
  summary: Record<string, string | number | boolean>;
  reviewedBy: string;
  reviewNote: string;
  createdAt: number;
}

export interface ProviderKeyStatus {
  stripeConfigured: boolean;
  flutterwaveConfigured: boolean;
  otpConfigured: boolean;
  ocrMode: string;
  faceMode: string;
  note?: string;
}

function toIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function logAdminActivity(input: {
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  summary: string;
}): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'adminActivityLogs', logId), {
      actor_uid: input.actorUid,
      actor_email: input.actorEmail,
      action: input.action.slice(0, 64),
      target: input.target.slice(0, 128),
      summary: sanitizeActivitySummary(input.summary),
      created_at: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err instanceof Error ? err.message : err);
  }
}

export async function listAdminRoles(): Promise<StoredAdminRole[]> {
  try {
    const snap = await getDocs(query(collection(db, 'adminRoles'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid ?? d.id),
        email: String(data.email ?? ''),
        role: (data.role as AdminRoleName) || 'analyst',
        status: (data.status as AdminRoleStatus) || 'pending',
        permissions: (data.permissions as Partial<Record<AdminPermissionKey, boolean>>) || {},
        approved_by: String(data.approved_by ?? ''),
        created_at: toIso(data.created_at),
        updated_at: toIso(data.updated_at),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminRoles');
  }
}

export async function saveAdminRole(input: {
  uid: string;
  email: string;
  role: AdminRoleName;
  status: AdminRoleStatus;
  permissions: Partial<Record<AdminPermissionKey, boolean>>;
  approvedBy: string;
  actorUid: string;
  isNew: boolean;
}): Promise<void> {
  const safeUid = input.uid.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) throw new Error('Enter a valid Firebase User UID.');
  const safeEmail = input.email.trim().toLowerCase();
  if (!safeEmail.includes('@')) throw new Error('Enter a valid admin email.');
  const perms = {
    manage_payments: Boolean(input.permissions.manage_payments),
    view_verifications: Boolean(input.permissions.view_verifications),
    approve_verifications: Boolean(input.permissions.approve_verifications),
    view_analytics: Boolean(input.permissions.view_analytics),
    manage_otp: Boolean(input.permissions.manage_otp),
    manage_roles: false,
  };
  try {
    const ref = doc(db, 'adminRoles', safeUid);
    if (input.isNew) {
      await setDoc(ref, {
        uid: safeUid,
        email: safeEmail,
        role: input.role,
        status: input.status,
        permissions: perms,
        approved_by: input.approvedBy,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email: safeEmail,
        role: input.role,
        status: input.status,
        permissions: perms,
        approved_by: input.approvedBy,
        updated_at: serverTimestamp(),
      });
    }
    await logAdminActivity({
      actorUid: input.actorUid,
      actorEmail: input.approvedBy,
      action: input.isNew ? 'admin_role_created' : 'admin_role_updated',
      target: safeEmail,
      summary: `Role ${input.role} set to ${input.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, input.isNew ? OperationType.CREATE : OperationType.UPDATE, `adminRoles/${safeUid}`);
  }
}

export async function removeAdminRole(uid: string, email: string, actorUid: string, actorEmail: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'adminRoles', uid));
    await logAdminActivity({
      actorUid,
      actorEmail,
      action: 'admin_role_deleted',
      target: email || uid,
      summary: `Revoked and removed admin role for ${email || uid}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `adminRoles/${uid}`);
  }
}

export async function listActivityLogs(): Promise<StoredActivityLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'adminActivityLogs'), orderBy('created_at', 'desc'), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actor_uid: String(data.actor_uid ?? ''),
        actor_email: String(data.actor_email ?? ''),
        action: String(data.action ?? ''),
        target: String(data.target ?? ''),
        summary: String(data.summary ?? ''),
        created_at: toIso(data.created_at),
      };
    });
  } catch {
    return [];
  }
}

export async function saveFeatureSetting(input: {
  appId: string;
  otp_enabled: boolean;
  stripe_enabled: boolean;
  flutterwave_enabled: boolean;
  ocr_enabled: boolean;
  face_enabled: boolean;
  analytics_enabled: boolean;
  actorUid: string;
  actorEmail: string;
}): Promise<void> {
  const safeAppId = input.appId.trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  try {
    await setDoc(doc(db, 'intlFeatureSettings', safeAppId), {
      app_id: safeAppId,
      otp_enabled: Boolean(input.otp_enabled),
      stripe_enabled: Boolean(input.stripe_enabled),
      flutterwave_enabled: Boolean(input.flutterwave_enabled),
      ocr_enabled: Boolean(input.ocr_enabled),
      face_enabled: Boolean(input.face_enabled),
      analytics_enabled: Boolean(input.analytics_enabled),
      updated_by: input.actorEmail,
      updated_at: serverTimestamp(),
    });
    await logAdminActivity({
      actorUid: input.actorUid,
      actorEmail: input.actorEmail,
      action: 'feature_settings_updated',
      target: safeAppId,
      summary: `Updated toggles (OTP:${input.otp_enabled}, Stripe:${input.stripe_enabled}, FLW:${input.flutterwave_enabled}, OCR:${input.ocr_enabled}, Face:${input.face_enabled})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `intlFeatureSettings/${safeAppId}`);
  }
}

export async function listFeatureSettings(): Promise<StoredFeatureSetting[]> {
  try {
    const snap = await getDocs(query(collection(db, 'intlFeatureSettings'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        app_id: String(data.app_id ?? d.id),
        otp_enabled: Boolean(data.otp_enabled),
        stripe_enabled: Boolean(data.stripe_enabled),
        flutterwave_enabled: Boolean(data.flutterwave_enabled),
        ocr_enabled: Boolean(data.ocr_enabled),
        face_enabled: Boolean(data.face_enabled),
        analytics_enabled: Boolean(data.analytics_enabled),
        updated_by: String(data.updated_by ?? ''),
        updated_at: toIso(data.updated_at),
      };
    });
  } catch {
    return [];
  }
}

export async function fetchLiveAnalytics(): Promise<LiveAnalyticsResponse | null> {
  const res = await fetch('/api/intl/admin/analytics', { headers: await getBearerHeaders() });
  if (!res.ok) return null;
  return (await res.json()) as LiveAnalyticsResponse;
}

export async function fetchServerVerifications(): Promise<LiveVerificationItem[]> {
  const res = await fetch('/api/intl/admin/verifications', { headers: await getBearerHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as { verifications?: LiveVerificationItem[] };
  return Array.isArray(data.verifications) ? data.verifications : [];
}

export async function decideServerVerification(
  id: string,
  status: 'approved' | 'rejected',
  note: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`/api/intl/admin/verifications/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    headers: await getBearerHeaders(),
    body: JSON.stringify({ status, note }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
  return { ok: true };
}

export async function fetchProviderKeyStatus(): Promise<ProviderKeyStatus | null> {
  const res = await fetch('/api/intl/admin/keys-status', { headers: await getBearerHeaders() });
  if (!res.ok) return null;
  return (await res.json()) as ProviderKeyStatus;
}

export async function fetchServerActivityLogs(): Promise<
  Array<{ id: string; actorEmail: string; action: string; target: string; summary: string; createdAt: number }>
> {
  const res = await fetch('/api/intl/admin/activity', { headers: await getBearerHeaders() });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    logs?: Array<{ id: string; actorEmail: string; action: string; target: string; summary: string; createdAt: number }>;
  };
  return Array.isArray(data.logs) ? data.logs : [];
}
