import type { ProjectRecord } from '../types';

export interface FirebaseClientConfigSummary {
  projectId: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
}

export type ReadinessState = 'ready' | 'needs_action' | 'missing';

export interface ProjectCheckItem {
  id:
    | 'workspace_firebase'
    | 'auth'
    | 'firestore_realtime'
    | 'storage'
    | 'payments'
    | 'api'
    | 'pwa_apk'
    | 'hosting';
  label: string;
  state: ReadinessState;
  detail: string;
}

export interface ProjectReadinessReport {
  workspaceConnected: boolean;
  readyCount: number;
  totalCount: number;
  checks: ProjectCheckItem[];
}

export function analyzeProjectReadiness(
  project: Pick<ProjectRecord, 'code_html' | 'is_published' | 'slug'>,
  firebaseConfig: FirebaseClientConfigSummary
): ProjectReadinessReport {
  const html = (project.code_html ?? '').toLowerCase();
  const hasHtml = html.trim().length > 0;
  const workspaceConnected = Boolean(
    firebaseConfig.projectId &&
      firebaseConfig.authDomain &&
      firebaseConfig.firestoreDatabaseId
  );

  const hasGoogleAuth = /googleauthprovider|signinwithpopup/.test(html);
  const hasEmailAuth = /createuserwithemailandpassword|signinwithemailandpassword/.test(html);
  const hasFirestore = /firebase\/firestore|getfirestore|collection\(|setdoc\(|adddoc\(/.test(html);
  const hasRealtime = /onsnapshot\(/.test(html);
  const hasStorage = /firebase\/storage|getstorage|uploadbytes/.test(html);
  const hasRealFetch = /fetch\s*\(/.test(html);
  const hasExternalHttpsApi =
    /https:\/\/(api\.open-meteo\.com|open\.er-api\.com|site\.api\.espn\.com|hn\.algolia\.com|api\.|[^\s'"`]+\/api\/)/.test(
      html
    ) || /fetch\s*\(\s*['"`]https:\/\//.test(html);
  const hasApi = hasRealFetch && hasExternalHttpsApi;
  const hasPayments =
    (/mobile\s*money|mpesa|m-pesa|flutterwave|checkout/.test(html) &&
      /(collection\s*\(\s*db\s*,\s*['"`](orders|paymentrequests)['"`]\)|createorder\(|rambu_payments)/.test(
        html
      ));
  const hasViewport = /name=["']viewport["']/.test(html);
  const hasSwOrManifest = /manifest\.json|serviceworker/.test(html);
  const isPublished = Boolean(project.is_published && project.slug);

  const checks: ProjectCheckItem[] = [
    {
      id: 'workspace_firebase',
      label: 'Workspace Firebase',
      state: workspaceConnected ? 'ready' : 'missing',
      detail: workspaceConnected
        ? `Connected to ${firebaseConfig.projectId} (${firebaseConfig.firestoreDatabaseId})`
        : 'Firebase config not found in firebase-applet-config.json.',
    },
    {
      id: 'hosting',
      label: 'Public Hosting Link',
      state: isPublished ? 'ready' : hasHtml ? 'needs_action' : 'missing',
      detail: isPublished
        ? `Live at /p/${project.slug}`
        : hasHtml
          ? 'Ready to publish — click Publish to create a public /p/:slug URL.'
          : 'Generate your app first to publish online.',
    },
    {
      id: 'auth',
      label: 'Auth (Google & Email)',
      state: hasGoogleAuth && hasEmailAuth
        ? 'ready'
        : hasGoogleAuth || hasEmailAuth
          ? 'needs_action'
          : 'missing',
      detail:
        hasGoogleAuth && hasEmailAuth
          ? 'Google Sign-In and Email/Password flows detected in build.'
          : hasGoogleAuth || hasEmailAuth
            ? 'Partial auth detected. Regenerate or enable missing provider in Firebase Console.'
            : 'No Firebase Auth handlers detected in generated HTML yet.',
    },
    {
      id: 'firestore_realtime',
      label: 'Firestore & Realtime',
      state: hasFirestore && hasRealtime
        ? 'ready'
        : hasFirestore
          ? 'needs_action'
          : 'missing',
      detail:
        hasFirestore && hasRealtime
          ? 'Firestore database with live onSnapshot sync detected.'
          : hasFirestore
            ? 'Firestore detected without live onSnapshot listeners.'
            : 'No Firestore database calls detected in this build yet.',
    },
    {
      id: 'storage',
      label: 'Firebase Storage',
      state: hasStorage ? 'ready' : hasHtml ? 'needs_action' : 'missing',
      detail: hasStorage
        ? 'Firebase Storage upload logic detected.'
        : hasHtml
          ? 'Include photo/file upload in your prompt if this app needs Storage.'
          : 'Generate an app to enable file and photo uploads.',
    },
    {
      id: 'api',
      label: 'External APIs',
      state: hasApi ? 'ready' : hasHtml ? 'needs_action' : 'missing',
      detail: hasApi
        ? 'Real external HTTPS fetch() API helpers detected (weather, FX, news, football).'
        : hasHtml
          ? 'No real external HTTPS fetch() API calls detected yet.'
          : 'Generate an app to connect live APIs.',
    },
    {
      id: 'payments',
      label: 'Payments Hook',
      state: hasPayments ? 'ready' : hasHtml ? 'needs_action' : 'missing',
      detail: hasPayments
        ? 'Mobile Money checkout hook saving orders to Firestore detected.'
        : hasHtml
          ? 'Regenerate to include the Mobile Money checkout & Firestore orders hook.'
          : 'Generate an app to add payment flows.',
    },
    {
      id: 'pwa_apk',
      label: 'APK / PWA Export',
      state: hasHtml && hasViewport
        ? 'ready'
        : hasHtml && hasSwOrManifest
          ? 'ready'
          : 'missing',
      detail: hasHtml
        ? 'Export adds manifest.json, sw.js, PNG icons, splash.svg, offline.html, Capacitor & Firebase rules.'
        : 'Generate your app first to download APK-ready PWA files.',
    },
  ];

  const readyCount = checks.filter((c) => c.state === 'ready').length;
  return {
    workspaceConnected,
    readyCount,
    totalCount: checks.length,
    checks,
  };
}
