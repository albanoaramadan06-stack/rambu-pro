export interface FirebaseFullConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket: string;
  messagingSenderId: string;
  measurementId?: string;
}

export type GeneratedItemKind = 'post' | 'message' | 'item' | 'comment' | 'note' | 'order';

export interface InjectFirebaseOptions {
  appId: string;
  appName: string;
  prompt: string;
  firebaseConfig: FirebaseFullConfig;
  kind?: GeneratedItemKind;
  includeStorage?: boolean;
}

export function sanitizeFirebaseAppId(raw: string): string {
  const cleaned = String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || 'rambu-app';
}

export function inferItemKind(prompt: string): GeneratedItemKind {
  const p = String(prompt ?? '').toLowerCase();
  if (/\b(chat|message|messenger|dm|inbox|whatsapp|slack|conversation)\b/.test(p)) {
    return 'message';
  }
  if (/\b(social|feed|post|community|stories|instagram|followers?|likes?)\b/.test(p)) {
    return 'post';
  }
  if (/\b(order|booking|checkout|cart|shop|store|ecommerce|e-commerce|product)\b/.test(p)) {
    return 'order';
  }
  if (/\b(comment|review|feedback)\b/.test(p)) {
    return 'comment';
  }
  if (/\b(wallet|budget|football|soccer|score|note|habit|todo|task|checklist)\b/.test(p)) {
    return 'note';
  }
  return 'item';
}

export function shouldIncludeStorage(prompt: string, html = ''): boolean {
  const combined = `${prompt ?? ''} ${html ?? ''}`.toLowerCase();
  return /\b(photo|image|avatar|upload|file|gallery|media|camera|picture|social|feed|community|chat|shop|store|product|profile|post)\b/.test(
    combined
  );
}

function getKindLabels(kind: GeneratedItemKind): { singular: string; plural: string } {
  switch (kind) {
    case 'post':
      return { singular: 'Post', plural: 'Posts' };
    case 'message':
      return { singular: 'Message', plural: 'Messages' };
    case 'order':
      return { singular: 'Order', plural: 'Orders' };
    case 'comment':
      return { singular: 'Comment', plural: 'Comments' };
    case 'note':
      return { singular: 'Note', plural: 'Notes' };
    default:
      return { singular: 'Item', plural: 'Items' };
  }
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeAttr(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Strips any previously injected RAMBU Firebase block so repeated calls are idempotent.
 */
function stripExistingInjection(html: string): string {
  return html
    .replace(/\s*<style[^>]*data-rambu-firebase="true"[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/\s*<div[^>]*data-rambu-firebase="true"[^>]*>[\s\S]*?<\/div>\s*/gi, '')
    .replace(/\s*<script[^>]*data-rambu-firebase="true"[^>]*>[\s\S]*?<\/script>/gi, '');
}

export function buildFirebaseInjectionBlock(options: InjectFirebaseOptions): {
  styleBlock: string;
  scriptBlock: string;
} {
  const appId = sanitizeFirebaseAppId(options.appId);
  const kind = options.kind ?? inferItemKind(options.prompt);
  const labels = getKindLabels(kind);
  const includeStorage = options.includeStorage ?? shouldIncludeStorage(options.prompt);
  const safeAppName = (options.appName || 'RAMBU App').trim().slice(0, 60);

  const clientConfig = {
    apiKey: options.firebaseConfig.apiKey,
    authDomain: options.firebaseConfig.authDomain,
    projectId: options.firebaseConfig.projectId,
    storageBucket: options.firebaseConfig.storageBucket,
    messagingSenderId: options.firebaseConfig.messagingSenderId,
    appId: options.firebaseConfig.appId,
  };
  const dbId = options.firebaseConfig.firestoreDatabaseId;

  const storageImport = includeStorage
    ? `import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';`
    : '';

  const storageInit = includeStorage
    ? `const storage = getStorage(fbApp);`
    : `const storage = null;`;

  const uploadFnBody = includeStorage
    ? `async function uploadFile(file, onProgress) {
    if (!currentUser) throw new Error('Sign in first to upload files.');
    if (!file) return '';
    if (file.size > 10 * 1024 * 1024) throw new Error('File must be under 10 MB.');
    const safeName = String(file.name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const path = 'users/' + currentUser.uid + '/' + APP_ID + '/' + Date.now() + '-' + safeName;
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, file);
    return new Promise((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          if (typeof onProgress === 'function' && snap.totalBytes > 0) {
            onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        (err) => reject(err),
        async () => {
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (e) {
            reject(e);
          }
        }
      );
    });
  }`
    : `async function uploadFile() {
    throw new Error('Enable Storage in your prompt (photos/files) to upload attachments.');
  }`;

  const styleBlock = `<style data-rambu-firebase="true">
  .rfb-fab {
    position: fixed;
    right: 12px;
    bottom: 78px;
    z-index: 9990;
    min-height: 40px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid rgba(124, 58, 237, 0.55);
    background: rgba(17, 17, 24, 0.94);
    color: #f4f3f8;
    font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(8px);
  }
  .rfb-fab:hover { border-color: #facc15; }
  .rfb-dot { width: 8px; height: 8px; border-radius: 999px; background: #facc15; flex-shrink: 0; }
  .rfb-dot.on { background: #34d399; }
  .rfb-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9995;
    background: rgba(0, 0, 0, 0.78);
    backdrop-filter: blur(4px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 14px;
  }
  .rfb-backdrop.open { display: flex; }
  .rfb-panel {
    width: 100%;
    max-width: 440px;
    max-height: 86vh;
    background: #111118;
    color: #f4f3f8;
    border: 1px solid #262634;
    border-radius: 18px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
  }
  .rfb-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px;
    border-bottom: 1px solid #262634;
  }
  .rfb-title { font-size: 15px; font-weight: 700; margin: 0; }
  .rfb-sub { font-size: 11px; color: #a6a3b8; margin-top: 2px; }
  .rfb-close {
    min-width: 34px; min-height: 34px; border-radius: 10px; border: 1px solid #262634;
    background: #181822; color: #f4f3f8; cursor: pointer; font-size: 16px;
  }
  .rfb-tabs { display: grid; grid-template-columns: repeat(4, 1fr); border-bottom: 1px solid #262634; }
  .rfb-tab {
    min-height: 40px; border: 0; background: transparent; color: #a6a3b8; font-size: 11px;
    font-weight: 600; cursor: pointer; border-bottom: 2px solid transparent; padding: 0 4px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .rfb-tab.active { color: #f4f3f8; border-bottom-color: #facc15; }
  .rfb-body { padding: 14px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
  .rfb-note {
    padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(250, 204, 21, 0.35);
    background: rgba(250, 204, 21, 0.08); color: #fde68a; font-size: 12px; line-height: 1.45;
  }
  .rfb-err {
    padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(244, 63, 94, 0.45);
    background: rgba(244, 63, 94, 0.12); color: #fecdd3; font-size: 12px; line-height: 1.4;
  }
  .rfb-ok {
    padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(52, 211, 153, 0.4);
    background: rgba(52, 211, 153, 0.1); color: #a7f3d0; font-size: 12px;
  }
  .rfb-input, .rfb-textarea {
    width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px;
    border: 1px solid #262634; background: #09090d; color: #f4f3f8; font-size: 13px;
    font-family: inherit;
  }
  .rfb-textarea { min-height: 76px; resize: vertical; }
  .rfb-input:focus, .rfb-textarea:focus { outline: none; border-color: #7c3aed; }
  .rfb-btn {
    min-height: 42px; padding: 0 14px; border-radius: 10px; border: 1px solid #262634;
    background: #181822; color: #f4f3f8; font-size: 13px; font-weight: 600; cursor: pointer;
    width: 100%;
  }
  .rfb-btn-primary { background: #facc15; color: #09090d; border-color: #facc15; font-weight: 700; }
  .rfb-btn-purple { background: #221836; border-color: rgba(124, 58, 237, 0.55); color: #f4f3f8; }
  .rfb-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .rfb-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .rfb-list { display: flex; flex-direction: column; gap: 10px; }
  .rfb-card {
    border: 1px solid #262634; background: #0d0d14; border-radius: 12px; padding: 12px;
    display: flex; flex-direction: column; gap: 6px;
  }
  .rfb-card-meta { font-size: 11px; color: #a6a3b8; }
  .rfb-card-title { font-size: 13px; font-weight: 700; color: #f4f3f8; }
  .rfb-card-body { font-size: 13px; color: #d6d3e2; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
  .rfb-card-img { width: 100%; max-height: 220px; object-fit: cover; border-radius: 8px; border: 1px solid #262634; }
  .rfb-del {
    min-height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid rgba(244, 63, 94, 0.4);
    background: transparent; color: #fda4af; font-size: 11px; font-weight: 600; cursor: pointer;
  }
  .rfb-progress { height: 6px; border-radius: 999px; background: #1e1e2b; overflow: hidden; }
  .rfb-progress > div { height: 100%; background: #facc15; width: 0%; transition: width 0.15s; }
  .rfb-file-label { font-size: 11px; color: #a6a3b8; display: block; margin-bottom: 4px; }
</style>`;

  const scriptBlock = `<script type="module" data-rambu-firebase="true" data-app-id="${escapeAttr(appId)}">
  import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
  import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile,
    signOut,
    onAuthStateChanged
  } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
  import {
    getFirestore,
    collection,
    query,
    where,
    addDoc,
    setDoc,
    getDoc,
    getDocs,
    updateDoc,
    deleteDoc,
    doc,
    onSnapshot,
    serverTimestamp,
    limit
  } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
  ${storageImport}

  const FIREBASE_CONFIG = ${safeJsonForScript(clientConfig)};
  const FIRESTORE_DB_ID = ${safeJsonForScript(dbId)};
  const APP_ID = ${safeJsonForScript(appId)};
  const APP_NAME = ${safeJsonForScript(safeAppName)};
  const ITEM_KIND = ${safeJsonForScript(kind)};
  const LABEL_SINGULAR = ${safeJsonForScript(labels.singular)};
  const LABEL_PLURAL = ${safeJsonForScript(labels.plural)};
  const HAS_STORAGE = ${includeStorage ? 'true' : 'false'};
  const originStr = String(window.location.origin || '').toLowerCase();
  const IS_OPAQUE_ORIGIN = originStr.indexOf('http://') !== 0 && originStr.indexOf('https://') !== 0;

  const fbApp = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  const auth = getAuth(fbApp);
  const db = getFirestore(fbApp, FIRESTORE_DB_ID);
  const googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
  ${storageInit}

  let currentUser = null;
  let items = [];
  let unsubscribeItems = null;
  const authListeners = new Set();
  const itemListeners = new Set();

  function safeDisplayName(user) {
    if (!user) return 'Guest';
    const emailStr = String(user.email || '').trim();
    const emailPrefix = emailStr.includes('@') ? ((emailStr || '').split('@')[0] || '') : '';
    const raw = String(user.displayName || emailPrefix || 'Member').trim();
    return raw.slice(0, 80) || 'Member';
  }

  function safeUrl(url) {
    const u = String(url || '').trim();
    if (!u) return '';
    return u.indexOf('https://') === 0 ? u.slice(0, 1000) : '';
  }

  function timestampMs(ts) {
    if (!ts) return Date.now();
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
    return 0;
  }

  function formatAgo(ts) {
    const ms = timestampMs(ts);
    const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    return Math.floor(diff / 86400) + 'd ago';
  }

  function notifyAuth() {
    authListeners.forEach((fn) => { try { fn(currentUser); } catch (_) {} });
    window.dispatchEvent(new CustomEvent('rambu:auth', { detail: { user: currentUser } }));
  }

  function notifyItems(errMsg) {
    itemListeners.forEach((fn) => { try { fn(items.slice(), errMsg || null); } catch (_) {} });
    window.dispatchEvent(new CustomEvent('rambu:items', { detail: { items: items.slice(), error: errMsg || null } }));
  }

  ${uploadFnBody}

  async function createItem(input) {
    if (!currentUser) throw new Error('Please sign in first to save to Firestore.');
    const title = String(input && input.title != null ? input.title : '').trim().slice(0, 140);
    const body = String(input && input.body != null ? input.body : '').trim().slice(0, 4000);
    if (!title && !body) throw new Error('Enter a message or description.');
    const mediaUrl = safeUrl(input && input.mediaUrl);
    let metaJson = '{}';
    try {
      metaJson = JSON.stringify((input && input.meta) || {}).slice(0, 2000);
    } catch (_) {
      metaJson = '{}';
    }
    const colRef = collection(db, 'generated_apps', APP_ID, 'items');
    return addDoc(colRef, {
      app_id: APP_ID,
      kind: ITEM_KIND,
      user_id: currentUser.uid,
      author_name: safeDisplayName(currentUser),
      title,
      body,
      media_url: mediaUrl,
      meta_json: metaJson,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });
  }

  async function updateItem(itemId, patch) {
    if (!currentUser) throw new Error('Please sign in first.');
    const docRef = doc(db, 'generated_apps', APP_ID, 'items', String(itemId));
    const payload = {
      author_name: safeDisplayName(currentUser),
      updated_at: serverTimestamp()
    };
    if (patch && patch.title !== undefined) payload.title = String(patch.title).slice(0, 140);
    if (patch && patch.body !== undefined) payload.body = String(patch.body).slice(0, 4000);
    if (patch && patch.mediaUrl !== undefined) payload.media_url = safeUrl(patch.mediaUrl);
    if (patch && patch.meta !== undefined) {
      payload.meta_json = JSON.stringify(patch.meta || {}).slice(0, 2000);
    }
    return updateDoc(docRef, payload);
  }

  async function deleteItem(itemId) {
    if (!currentUser) throw new Error('Please sign in first.');
    const docRef = doc(db, 'generated_apps', APP_ID, 'items', String(itemId));
    return deleteDoc(docRef);
  }

  function stopItemsListener() {
    if (unsubscribeItems) {
      try { unsubscribeItems(); } catch (_) {}
      unsubscribeItems = null;
    }
  }

  function startItemsListener() {
    stopItemsListener();
    if (!currentUser) {
      items = [];
      notifyItems(null);
      renderCloudUI();
      return;
    }
    const q = query(
      collection(db, 'generated_apps', APP_ID, 'items'),
      where('app_id', '==', APP_ID),
      limit(60)
    );
    unsubscribeItems = onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((d) => {
          list.push(Object.assign({ id: d.id }, d.data()));
        });
        list.sort((a, b) => timestampMs(b.created_at) - timestampMs(a.created_at));
        items = list;
        cloudError = '';
        notifyItems(null);
        renderCloudUI();
      },
      (err) => {
        cloudError = err && err.message ? err.message : 'Could not sync Firestore data.';
        notifyItems(cloudError);
        renderCloudUI();
      }
    );
  }

  async function signInWithGoogleFn() {
    if (IS_OPAQUE_ORIGIN) {
      throw new Error('Google Sign-In is blocked inside this preview frame. Open the Published link or Download HTML to sign in.');
    }
    return signInWithPopup(auth, googleProvider);
  }

  async function signUpWithEmailFn(email, password, displayName) {
    if (IS_OPAQUE_ORIGIN) {
      throw new Error('Email Sign-Up is blocked inside this preview frame. Open the Published link or Download HTML to sign in.');
    }
    const cred = await createUserWithEmailAndPassword(auth, String(email).trim(), String(password));
    const cleanName = String(displayName || '').trim().slice(0, 80);
    if (cleanName && cred.user) {
      await updateProfile(cred.user, { displayName: cleanName });
    }
    return cred;
  }

  async function signInWithEmailFn(email, password) {
    if (IS_OPAQUE_ORIGIN) {
      throw new Error('Email Sign-In is blocked inside this preview frame. Open the Published link or Download HTML to sign in.');
    }
    return signInWithEmailAndPassword(auth, String(email).trim(), String(password));
  }

  // Mount sleek floating Cloud Auth & Firestore Dock
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'rfb-fab';
  fab.setAttribute('aria-label', 'Open Firebase account and cloud data');
  const fabDot = document.createElement('span');
  fabDot.className = 'rfb-dot';
  const fabText = document.createElement('span');
  fabText.textContent = 'Sign In';
  fab.appendChild(fabDot);
  fab.appendChild(fabText);

  const backdrop = document.createElement('div');
  backdrop.className = 'rfb-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', APP_NAME + ' Firebase Cloud');

  const panel = document.createElement('div');
  panel.className = 'rfb-panel';

  const head = document.createElement('div');
  head.className = 'rfb-head';
  const headLeft = document.createElement('div');
  const headTitle = document.createElement('div');
  headTitle.className = 'rfb-title';
  headTitle.textContent = APP_NAME + ' · Firebase Cloud';
  const headSub = document.createElement('div');
  headSub.className = 'rfb-sub';
  headSub.textContent = 'Realtime Firestore sync & Auth';
  headLeft.appendChild(headTitle);
  headLeft.appendChild(headSub);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'rfb-close';
  closeBtn.setAttribute('aria-label', 'Close cloud panel');
  closeBtn.textContent = '×';
  head.appendChild(headLeft);
  head.appendChild(closeBtn);

  const tabs = document.createElement('div');
  tabs.className = 'rfb-tabs';
  const tabAuth = document.createElement('button');
  tabAuth.type = 'button';
  tabAuth.className = 'rfb-tab active';
  tabAuth.textContent = 'Account';
  const tabData = document.createElement('button');
  tabData.type = 'button';
  tabData.className = 'rfb-tab';
  tabData.textContent = LABEL_PLURAL;
  const tabApis = document.createElement('button');
  tabApis.type = 'button';
  tabApis.className = 'rfb-tab';
  tabApis.textContent = 'APIs';
  const tabPay = document.createElement('button');
  tabPay.type = 'button';
  tabPay.className = 'rfb-tab';
  tabPay.textContent = 'Pay';
  tabs.appendChild(tabAuth);
  tabs.appendChild(tabData);
  tabs.appendChild(tabApis);
  tabs.appendChild(tabPay);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'rfb-body';

  panel.appendChild(head);
  panel.appendChild(tabs);
  panel.appendChild(bodyEl);
  backdrop.appendChild(panel);
  document.body.appendChild(fab);
  document.body.appendChild(backdrop);

  let activeTab = 'auth';
  let authMode = 'login';
  let statusErr = '';
  let statusOk = '';
  let cloudError = '';
  let uploadPct = 0;
  let apiLoading = false;
  let apiResultText = '';
  let apiErrorText = '';
  let checkoutDraft = { itemTitle: APP_NAME + ' Order', amount: 5, currency: 'USD' };
  let myOrders = [];
  let ordersLoaded = false;

  function openModal(tab) {
    if (tab === 'data' || tab === 'auth' || tab === 'apis' || tab === 'pay') activeTab = tab;
    backdrop.classList.add('open');
    if (activeTab === 'pay' && currentUser && !ordersLoaded) {
      refreshMyOrders().catch(() => {});
    }
    renderCloudUI();
  }

  function closeModal() {
    backdrop.classList.remove('open');
  }

  fab.addEventListener('click', () => openModal(currentUser ? 'data' : 'auth'));
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
  tabAuth.addEventListener('click', () => { activeTab = 'auth'; statusErr = ''; statusOk = ''; renderCloudUI(); });
  tabData.addEventListener('click', () => { activeTab = 'data'; statusErr = ''; statusOk = ''; renderCloudUI(); });
  tabApis.addEventListener('click', () => { activeTab = 'apis'; statusErr = ''; statusOk = ''; renderCloudUI(); });
  tabPay.addEventListener('click', () => {
    activeTab = 'pay';
    statusErr = '';
    statusOk = '';
    if (currentUser && !ordersLoaded) refreshMyOrders().catch(() => {});
    renderCloudUI();
  });

  function makeMsg(cls, text) {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    return el;
  }

  function renderCloudUI() {
    fabDot.className = currentUser ? 'rfb-dot on' : 'rfb-dot';
    fabText.textContent = currentUser
      ? safeDisplayName(currentUser).slice(0, 14) + ' · ' + items.length
      : 'Sign In';
    tabAuth.className = activeTab === 'auth' ? 'rfb-tab active' : 'rfb-tab';
    tabData.className = activeTab === 'data' ? 'rfb-tab active' : 'rfb-tab';
    tabApis.className = activeTab === 'apis' ? 'rfb-tab active' : 'rfb-tab';
    tabPay.className = activeTab === 'pay' ? 'rfb-tab active' : 'rfb-tab';
    tabData.textContent = LABEL_PLURAL + (currentUser ? ' (' + items.length + ')' : '');

    bodyEl.textContent = '';

    if (IS_OPAQUE_ORIGIN) {
      bodyEl.appendChild(
        makeMsg(
          'rfb-note',
          'Preview frame is isolated. Open the Published link (or Download HTML) to sign in with Google/Email and sync live data with Firestore.'
        )
      );
    }
    if (statusErr) bodyEl.appendChild(makeMsg('rfb-err', statusErr));
    if (statusOk) bodyEl.appendChild(makeMsg('rfb-ok', statusOk));

    if (activeTab === 'apis') {
      const intro = document.createElement('div');
      intro.className = 'rfb-card-meta';
      intro.textContent = 'Live external HTTPS APIs with loading and error states (no fake data, no private keys in client).';
      bodyEl.appendChild(intro);

      const grid = document.createElement('div');
      grid.style.display = 'grid';
      grid.style.gridTemplateColumns = '1fr 1fr';
      grid.style.gap = '8px';

      const runApi = async (label, fn) => {
        apiLoading = true;
        apiErrorText = '';
        apiResultText = 'Loading ' + label + '...';
        renderCloudUI();
        try {
          const data = await fn();
          apiResultText = JSON.stringify(data, null, 2).slice(0, 1200);
        } catch (err) {
          apiErrorText = label + ' failed: ' + (err && err.message ? err.message : 'Network error');
          apiResultText = '';
        } finally {
          apiLoading = false;
          renderCloudUI();
        }
      };

      const weatherBtn = document.createElement('button');
      weatherBtn.type = 'button';
      weatherBtn.className = 'rfb-btn rfb-btn-purple';
      weatherBtn.textContent = 'Weather (Open-Meteo)';
      weatherBtn.disabled = apiLoading;
      weatherBtn.onclick = () => runApi('Weather', () => fetchWeather(-6.7924, 39.2083));

      const fxBtn = document.createElement('button');
      fxBtn.type = 'button';
      fxBtn.className = 'rfb-btn rfb-btn-purple';
      fxBtn.textContent = 'Exchange Rates';
      fxBtn.disabled = apiLoading;
      fxBtn.onclick = () => runApi('Exchange Rates', () => fetchExchangeRates('USD'));

      const newsBtn = document.createElement('button');
      newsBtn.type = 'button';
      newsBtn.className = 'rfb-btn';
      newsBtn.textContent = 'Tech News';
      newsBtn.disabled = apiLoading;
      newsBtn.onclick = () => runApi('News', () => fetchNews('technology'));

      const scoresBtn = document.createElement('button');
      scoresBtn.type = 'button';
      scoresBtn.className = 'rfb-btn';
      scoresBtn.textContent = 'Football Scores';
      scoresBtn.disabled = apiLoading;
      scoresBtn.onclick = () => runApi('Football', () => fetchFootballScores('eng.1'));

      grid.appendChild(weatherBtn);
      grid.appendChild(fxBtn);
      grid.appendChild(newsBtn);
      grid.appendChild(scoresBtn);
      bodyEl.appendChild(grid);

      if (apiErrorText) bodyEl.appendChild(makeMsg('rfb-err', apiErrorText));
      if (apiResultText) {
        const pre = document.createElement('pre');
        pre.style.cssText = 'margin:0;padding:10px;border-radius:10px;background:#09090d;border:1px solid #262634;color:#d6d3e2;font-size:11px;overflow:auto;max-height:220px;white-space:pre-wrap;word-break:break-word;';
        pre.textContent = apiResultText;
        bodyEl.appendChild(pre);
      }
      return;
    }

    if (activeTab === 'pay') {
      if (!currentUser) {
        bodyEl.appendChild(makeMsg('rfb-note', 'Sign in on the Account tab to submit a Mobile Money checkout order saved in Firestore.'));
        const goAuthPay = document.createElement('button');
        goAuthPay.type = 'button';
        goAuthPay.className = 'rfb-btn rfb-btn-primary';
        goAuthPay.textContent = 'Go to Sign In';
        goAuthPay.onclick = () => { activeTab = 'auth'; renderCloudUI(); };
        bodyEl.appendChild(goAuthPay);
        return;
      }

      const payForm = document.createElement('form');
      payForm.style.display = 'flex';
      payForm.style.flexDirection = 'column';
      payForm.style.gap = '8px';

      const itemIn = document.createElement('input');
      itemIn.className = 'rfb-input';
      itemIn.type = 'text';
      itemIn.required = true;
      itemIn.placeholder = 'Item or order name';
      itemIn.value = checkoutDraft.itemTitle || '';

      const amtRow = document.createElement('div');
      amtRow.style.display = 'grid';
      amtRow.style.gridTemplateColumns = '2fr 1fr';
      amtRow.style.gap = '8px';

      const amtIn = document.createElement('input');
      amtIn.className = 'rfb-input';
      amtIn.type = 'number';
      amtIn.step = '0.01';
      amtIn.min = '0';
      amtIn.required = true;
      amtIn.placeholder = 'Amount';
      amtIn.value = String(checkoutDraft.amount != null ? checkoutDraft.amount : 5);

      const curIn = document.createElement('input');
      curIn.className = 'rfb-input';
      curIn.type = 'text';
      curIn.maxLength = 12;
      curIn.placeholder = 'USD';
      curIn.value = checkoutDraft.currency || 'USD';

      amtRow.appendChild(amtIn);
      amtRow.appendChild(curIn);

      const phoneIn = document.createElement('input');
      phoneIn.className = 'rfb-input';
      phoneIn.type = 'tel';
      phoneIn.required = true;
      phoneIn.placeholder = 'Mobile Money number (e.g. +255712345678)';

      const refIn = document.createElement('input');
      refIn.className = 'rfb-input';
      refIn.type = 'text';
      refIn.placeholder = 'Transaction reference (optional)';

      const payBtn = document.createElement('button');
      payBtn.type = 'submit';
      payBtn.className = 'rfb-btn rfb-btn-primary';
      payBtn.textContent = 'Checkout with Mobile Money';

      payForm.appendChild(itemIn);
      payForm.appendChild(amtRow);
      payForm.appendChild(phoneIn);
      payForm.appendChild(refIn);
      payForm.appendChild(payBtn);

      payForm.onsubmit = async (e) => {
        e.preventDefault();
        statusErr = '';
        statusOk = '';
        payBtn.disabled = true;
        try {
          await createOrder({
            itemTitle: itemIn.value,
            amount: Number(amtIn.value || 0),
            currency: curIn.value || 'USD',
            mobileMoneyPhone: phoneIn.value,
            transactionRef: refIn.value,
            customerName: safeDisplayName(currentUser)
          });
          statusOk = 'Order saved to Firestore (status: pending).';
          phoneIn.value = '';
          refIn.value = '';
          await refreshMyOrders();
        } catch (err) {
          statusErr = err && err.message ? err.message : 'Checkout failed.';
        } finally {
          payBtn.disabled = false;
          renderCloudUI();
        }
      };
      bodyEl.appendChild(payForm);

      const oList = document.createElement('div');
      oList.className = 'rfb-list';
      if (myOrders.length) {
        myOrders.forEach((ord) => {
          const card = document.createElement('div');
          card.className = 'rfb-card';
          const t = document.createElement('div');
          t.className = 'rfb-card-title';
          t.textContent = (ord.item_title || 'Order') + ' · ' + ord.amount + ' ' + (ord.currency || 'USD');
          const m = document.createElement('div');
          m.className = 'rfb-card-meta';
          m.textContent = (ord.mobile_money_phone || '') + ' · Status: ' + (ord.status || 'pending');
          card.appendChild(t);
          card.appendChild(m);
          oList.appendChild(card);
        });
      } else {
        const emptyO = document.createElement('div');
        emptyO.className = 'rfb-card-meta';
        emptyO.textContent = 'No Mobile Money orders placed yet.';
        oList.appendChild(emptyO);
      }
      bodyEl.appendChild(oList);
      return;
    }

    if (activeTab === 'auth') {
      if (currentUser) {
        const card = document.createElement('div');
        card.className = 'rfb-card';
        const nm = document.createElement('div');
        nm.className = 'rfb-card-title';
        nm.textContent = safeDisplayName(currentUser);
        const em = document.createElement('div');
        em.className = 'rfb-card-meta';
        em.textContent = currentUser.email || 'Signed in with Firebase Auth';
        const dbMeta = document.createElement('div');
        dbMeta.className = 'rfb-card-meta';
        dbMeta.textContent = 'Cloud DB: ' + FIREBASE_CONFIG.projectId + ' / ' + APP_ID;
        card.appendChild(nm);
        card.appendChild(em);
        card.appendChild(dbMeta);
        bodyEl.appendChild(card);

        const openDataBtn = document.createElement('button');
        openDataBtn.type = 'button';
        openDataBtn.className = 'rfb-btn rfb-btn-primary';
        openDataBtn.textContent = 'Open Live ' + LABEL_PLURAL;
        openDataBtn.onclick = () => { activeTab = 'data'; renderCloudUI(); };
        bodyEl.appendChild(openDataBtn);

        const outBtn = document.createElement('button');
        outBtn.type = 'button';
        outBtn.className = 'rfb-btn';
        outBtn.textContent = 'Sign Out';
        outBtn.onclick = async () => {
          try {
            await signOut(auth);
            statusOk = 'Signed out.';
            statusErr = '';
          } catch (e) {
            statusErr = e && e.message ? e.message : 'Sign-out failed.';
          }
          renderCloudUI();
        };
        bodyEl.appendChild(outBtn);
        return;
      }

      const gBtn = document.createElement('button');
      gBtn.type = 'button';
      gBtn.className = 'rfb-btn rfb-btn-purple';
      gBtn.textContent = 'Continue with Google';
      gBtn.onclick = async () => {
        statusErr = '';
        statusOk = '';
        gBtn.disabled = true;
        try {
          await signInWithGoogleFn();
          statusOk = 'Signed in with Google.';
          activeTab = 'data';
        } catch (e) {
          statusErr = e && e.message ? e.message : 'Google sign-in failed.';
        } finally {
          gBtn.disabled = false;
          renderCloudUI();
        }
      };
      bodyEl.appendChild(gBtn);

      const form = document.createElement('form');
      form.style.display = 'flex';
      form.style.flexDirection = 'column';
      form.style.gap = '8px';

      let nameInput = null;
      if (authMode === 'signup') {
        nameInput = document.createElement('input');
        nameInput.className = 'rfb-input';
        nameInput.type = 'text';
        nameInput.placeholder = 'Display name (optional)';
        form.appendChild(nameInput);
      }

      const emailInput = document.createElement('input');
      emailInput.className = 'rfb-input';
      emailInput.type = 'email';
      emailInput.required = true;
      emailInput.placeholder = 'Email address';

      const passInput = document.createElement('input');
      passInput.className = 'rfb-input';
      passInput.type = 'password';
      passInput.required = true;
      passInput.minLength = 6;
      passInput.placeholder = 'Password (min 6 characters)';

      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'rfb-btn rfb-btn-primary';
      submitBtn.textContent = authMode === 'signup' ? 'Create Account' : 'Sign In with Email';

      form.appendChild(emailInput);
      form.appendChild(passInput);
      form.appendChild(submitBtn);

      form.onsubmit = async (e) => {
        e.preventDefault();
        statusErr = '';
        statusOk = '';
        submitBtn.disabled = true;
        try {
          if (authMode === 'signup') {
            await signUpWithEmailFn(emailInput.value, passInput.value, nameInput ? nameInput.value : '');
            statusOk = 'Account created!';
          } else {
            await signInWithEmailFn(emailInput.value, passInput.value);
            statusOk = 'Signed in!';
          }
          activeTab = 'data';
        } catch (err) {
          statusErr = err && err.message ? err.message : 'Authentication failed.';
        } finally {
          submitBtn.disabled = false;
          renderCloudUI();
        }
      };
      bodyEl.appendChild(form);

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'rfb-btn';
      toggleBtn.textContent =
        authMode === 'signup' ? 'Already have an account? Sign In' : 'New here? Create Email Account';
      toggleBtn.onclick = () => {
        authMode = authMode === 'signup' ? 'login' : 'signup';
        statusErr = '';
        statusOk = '';
        renderCloudUI();
      };
      bodyEl.appendChild(toggleBtn);
      return;
    }

    // Live Firestore Data Tab
    if (!currentUser) {
      bodyEl.appendChild(
        makeMsg('rfb-note', 'Sign in on the Account tab to create and sync live ' + LABEL_PLURAL.toLowerCase() + ' in Firestore.')
      );
      const goAuth = document.createElement('button');
      goAuth.type = 'button';
      goAuth.className = 'rfb-btn rfb-btn-primary';
      goAuth.textContent = 'Go to Sign In';
      goAuth.onclick = () => { activeTab = 'auth'; renderCloudUI(); };
      bodyEl.appendChild(goAuth);
      return;
    }

    if (cloudError) {
      bodyEl.appendChild(makeMsg('rfb-err', cloudError));
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'rfb-btn';
      retryBtn.textContent = 'Retry Sync';
      retryBtn.onclick = () => startItemsListener();
      bodyEl.appendChild(retryBtn);
    }

    const createForm = document.createElement('form');
    createForm.style.display = 'flex';
    createForm.style.flexDirection = 'column';
    createForm.style.gap = '8px';

    const titleIn = document.createElement('input');
    titleIn.className = 'rfb-input';
    titleIn.type = 'text';
    titleIn.maxLength = 140;
    titleIn.placeholder = LABEL_SINGULAR + ' title or topic (optional)';

    const bodyIn = document.createElement('textarea');
    bodyIn.className = 'rfb-textarea';
    bodyIn.required = true;
    bodyIn.maxLength = 4000;
    bodyIn.placeholder = 'Write a new ' + LABEL_SINGULAR.toLowerCase() + ' saved to Firestore...';

    let fileIn = null;
    let progWrap = null;
    let progBar = null;
    if (HAS_STORAGE) {
      const fLabel = document.createElement('label');
      fLabel.className = 'rfb-file-label';
      fLabel.textContent = 'Attach photo or file (Firebase Storage, optional)';
      fileIn = document.createElement('input');
      fileIn.type = 'file';
      fileIn.accept = 'image/*,.pdf,.txt';
      fileIn.style.fontSize = '12px';
      fileIn.style.color = '#a6a3b8';
      progWrap = document.createElement('div');
      progWrap.className = 'rfb-progress';
      progWrap.style.display = 'none';
      progBar = document.createElement('div');
      progWrap.appendChild(progBar);
      createForm.appendChild(titleIn);
      createForm.appendChild(bodyIn);
      createForm.appendChild(fLabel);
      createForm.appendChild(fileIn);
      createForm.appendChild(progWrap);
    } else {
      createForm.appendChild(titleIn);
      createForm.appendChild(bodyIn);
    }

    const postBtn = document.createElement('button');
    postBtn.type = 'submit';
    postBtn.className = 'rfb-btn rfb-btn-primary';
    postBtn.textContent = 'Save ' + LABEL_SINGULAR + ' to Firestore';
    createForm.appendChild(postBtn);

    createForm.onsubmit = async (e) => {
      e.preventDefault();
      statusErr = '';
      statusOk = '';
      postBtn.disabled = true;
      try {
        let mediaUrl = '';
        if (fileIn && fileIn.files && fileIn.files[0]) {
          if (progWrap && progBar) {
            progWrap.style.display = 'block';
            progBar.style.width = '5%';
          }
          mediaUrl = await uploadFile(fileIn.files[0], (pct) => {
            uploadPct = pct;
            if (progBar) progBar.style.width = uploadPct + '%';
          });
        }
        await createItem({ title: titleIn.value, body: bodyIn.value, mediaUrl });
        statusOk = LABEL_SINGULAR + ' saved to Firestore!';
        titleIn.value = '';
        bodyIn.value = '';
        if (fileIn) fileIn.value = '';
        if (progWrap) progWrap.style.display = 'none';
      } catch (err) {
        statusErr = err && err.message ? err.message : 'Failed to save to Firestore.';
      } finally {
        postBtn.disabled = false;
        renderCloudUI();
      }
    };
    bodyEl.appendChild(createForm);

    const listEl = document.createElement('div');
    listEl.className = 'rfb-list';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'rfb-card';
      const emptyTxt = document.createElement('div');
      emptyTxt.className = 'rfb-card-meta';
      emptyTxt.textContent = 'No ' + LABEL_PLURAL.toLowerCase() + ' saved yet. Create the first one above.';
      empty.appendChild(emptyTxt);
      listEl.appendChild(empty);
    } else {
      items.forEach((it) => {
        const card = document.createElement('div');
        card.className = 'rfb-card';
        const top = document.createElement('div');
        top.className = 'rfb-row';
        const meta = document.createElement('span');
        meta.className = 'rfb-card-meta';
        meta.textContent = (it.author_name || 'Member') + ' · ' + formatAgo(it.created_at);
        top.appendChild(meta);
        if (currentUser && it.user_id === currentUser.uid) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'rfb-del';
          del.textContent = 'Delete';
          del.onclick = async () => {
            del.disabled = true;
            try {
              await deleteItem(it.id);
              statusOk = LABEL_SINGULAR + ' deleted.';
              statusErr = '';
            } catch (err) {
              statusErr = err && err.message ? err.message : 'Could not delete item.';
              renderCloudUI();
            }
          };
          top.appendChild(del);
        }
        card.appendChild(top);
        if (it.title) {
          const ttl = document.createElement('div');
          ttl.className = 'rfb-card-title';
          ttl.textContent = it.title;
          card.appendChild(ttl);
        }
        if (it.body) {
          const bd = document.createElement('div');
          bd.className = 'rfb-card-body';
          bd.textContent = it.body;
          card.appendChild(bd);
        }
        const safeImg = safeUrl(it.media_url);
        if (safeImg) {
          const img = document.createElement('img');
          img.className = 'rfb-card-img';
          img.src = safeImg;
          img.alt = it.title || LABEL_SINGULAR + ' attachment';
          img.loading = 'lazy';
          card.appendChild(img);
        }
        listEl.appendChild(card);
      });
    }
    bodyEl.appendChild(listEl);
  }

  // ---------------------------------------------------------------------------
  // Real External HTTPS API Helpers (loading/error safe, zero fake data)
  // ---------------------------------------------------------------------------
  async function fetchJsonStrict(url, options) {
    const res = await fetch(url, options);
    if (!res.ok) {
      throw new Error('HTTP ' + res.status + ' from ' + url);
    }
    return res.json();
  }

  async function fetchWeather(lat, lon) {
    const latitude = Number(lat != null ? lat : -6.7924);
    const longitude = Number(lon != null ? lon : 39.2083);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(latitude) + '&longitude=' + encodeURIComponent(longitude) + '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m';
    return fetchJsonStrict(url);
  }

  async function fetchExchangeRates(baseCurrency) {
    const base = String(baseCurrency || 'USD').trim().toUpperCase().slice(0, 6) || 'USD';
    const url = 'https://open.er-api.com/v6/latest/' + encodeURIComponent(base);
    return fetchJsonStrict(url);
  }

  async function fetchFootballScores(league) {
    const code = String(league || 'eng.1').trim() || 'eng.1';
    const url = 'https://site.api.espn.com/apis/site/v2/sports/soccer/' + encodeURIComponent(code) + '/scoreboard';
    return fetchJsonStrict(url);
  }

  async function fetchNews(searchQuery) {
    const q = String(searchQuery || 'technology').trim().slice(0, 80) || 'technology';
    const url = 'https://hn.algolia.com/api/v1/search?query=' + encodeURIComponent(q) + '&hitsPerPage=12';
    return fetchJsonStrict(url);
  }

  async function callGeminiAI(promptText, endpoint) {
    const url = String(endpoint || '/api/generate').trim();
    return fetchJsonStrict(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: String(promptText || ''), model: 'gemini-2.5-flash' })
    });
  }

  // ---------------------------------------------------------------------------
  // Mobile Money Payments Hook (saves real orders in Firestore /orders)
  // ---------------------------------------------------------------------------
  async function createOrder(input) {
    if (!currentUser) throw new Error('Sign in first to place a Mobile Money order.');
    const itemTitle = String((input && input.itemTitle) || '').trim().slice(0, 140);
    const mobileMoneyPhone = String((input && input.mobileMoneyPhone) || '').trim().slice(0, 40);
    if (!itemTitle) throw new Error('Enter an item name for checkout.');
    if (mobileMoneyPhone.length < 5) throw new Error('Enter a valid Mobile Money phone number.');
    const amount = Number((input && input.amount) != null ? input.amount : 0);
    if (!isFinite(amount) || amount < 0) throw new Error('Enter a valid order amount.');
    const currency = String((input && input.currency) || 'USD').trim().toUpperCase().slice(0, 12) || 'USD';
    const transactionRef = String((input && input.transactionRef) || '').trim().slice(0, 80);
    const customerName = String((input && input.customerName) || safeDisplayName(currentUser)).trim().slice(0, 100) || 'Member';
    return addDoc(collection(db, 'orders'), {
      app_id: APP_ID,
      user_id: currentUser.uid,
      customer_name: customerName,
      item_title: itemTitle,
      amount,
      currency,
      mobile_money_phone: mobileMoneyPhone,
      transaction_ref: transactionRef,
      status: 'pending',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });
  }

  async function refreshMyOrders() {
    if (!currentUser) {
      myOrders = [];
      ordersLoaded = false;
      return [];
    }
    const q = query(collection(db, 'orders'), where('user_id', '==', currentUser.uid), limit(30));
    const snap = await getDocs(q);
    const list = [];
    snap.forEach((d) => list.push(Object.assign({ id: d.id }, d.data())));
    list.sort((a, b) => timestampMs(b.created_at) - timestampMs(a.created_at));
    myOrders = list;
    ordersLoaded = true;
    return list;
  }

  function openCheckout(opts) {
    checkoutDraft = {
      itemTitle: String((opts && opts.itemTitle) || APP_NAME + ' Order').slice(0, 140),
      amount: Number((opts && opts.amount) != null ? opts.amount : 5),
      currency: String((opts && opts.currency) || 'USD').toUpperCase().slice(0, 12)
    };
    openModal('pay');
  }

  // ---------------------------------------------------------------------------
  // Real WebRTC Live Streaming (Host + Viewer via Firestore signaling)
  // Signaling paths: lives/{liveId}/viewers/{viewerId}/(hostCandidates|viewerCandidates)
  // ---------------------------------------------------------------------------
  const RTC_CONFIG = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
    ]
  };

  let hostLiveId = '';
  let hostStream = null;
  let hostMuted = false;
  let hostCamOff = false;
  let hostViewersUnsub = null;
  const hostPeers = new Map();

  let viewerLiveId = '';
  let viewerPc = null;
  let viewerDocUnsub = null;
  let viewerLiveUnsub = null;
  let viewerIceUnsub = null;
  let viewerRemoteSet = false;
  let viewerSessionMs = 0;
  let viewerReconnectTimer = null;
  const viewerPendingIce = [];
  let lastViewerOpts = null;

  function sanitizeLiveId(raw) {
    const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 96);
    return cleaned || ('live-' + Date.now());
  }

  async function clearCandidateCol(colRef) {
    try {
      const snap = await getDocs(query(colRef, limit(50)));
      for (const d of snap.docs) {
        try { await deleteDoc(d.ref); } catch (_) {}
      }
    } catch (_) {}
  }

  function clearViewerReconnectTimer() {
    if (viewerReconnectTimer) {
      clearTimeout(viewerReconnectTimer);
      viewerReconnectTimer = null;
    }
  }

  function cleanupHostPeer(viewerId) {
    const entry = hostPeers.get(viewerId);
    if (!entry) return;
    if (entry.docUnsub) { try { entry.docUnsub(); } catch (_) {} }
    if (entry.iceUnsub) { try { entry.iceUnsub(); } catch (_) {} }
    if (entry.pc) { try { entry.pc.close(); } catch (_) {} }
    hostPeers.delete(viewerId);
  }

  async function endHostLive() {
    const liveId = hostLiveId;
    hostLiveId = '';
    if (hostViewersUnsub) { try { hostViewersUnsub(); } catch (_) {} hostViewersUnsub = null; }
    Array.from(hostPeers.keys()).forEach((vid) => cleanupHostPeer(vid));
    if (hostStream) {
      hostStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
      hostStream = null;
    }
    hostMuted = false;
    hostCamOff = false;
    if (liveId && currentUser) {
      try {
        await updateDoc(doc(db, 'lives', liveId), { status: 'ended', updated_at: serverTimestamp() });
      } catch (_) {}
      try {
        const viewersSnap = await getDocs(query(collection(db, 'lives', liveId, 'viewers'), limit(50)));
        for (const vd of viewersSnap.docs) {
          await clearCandidateCol(collection(db, 'lives', liveId, 'viewers', vd.id, 'hostCandidates'));
          await clearCandidateCol(collection(db, 'lives', liveId, 'viewers', vd.id, 'viewerCandidates'));
          try { await deleteDoc(vd.ref); } catch (_) {}
        }
      } catch (_) {}
    }
  }

  async function startHostLive(opts) {
    if (!currentUser) throw new Error('Sign in first to go live.');
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC is not supported in this browser.');
    }
    await endHostLive();
    const liveId = sanitizeLiveId(opts && opts.liveId);
    const title = String((opts && opts.title) || 'Live Stream').trim().slice(0, 140) || 'Live Stream';
    const category = String((opts && opts.category) || 'General').trim().slice(0, 60) || 'General';
    const videoEl = opts && opts.videoEl ? opts.videoEl : null;
    const onState = opts && typeof opts.onState === 'function' ? opts.onState : () => {};
    const onViewerCount = opts && typeof opts.onViewerCount === 'function' ? opts.onViewerCount : () => {};

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      throw new Error('Camera access is not supported in this browser.');
    }

    onState('Starting camera...');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true
      });
    } catch (_) {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    hostStream = stream;
    hostLiveId = liveId;
    hostMuted = false;
    hostCamOff = false;

    if (videoEl) {
      videoEl.srcObject = stream;
      videoEl.muted = true;
      if (typeof videoEl.play === 'function') videoEl.play().catch(() => {});
    }

    const liveRef = doc(db, 'lives', liveId);
    try {
      const existingSnap = await getDoc(liveRef);
      if (existingSnap.exists() && existingSnap.data().host_uid === currentUser.uid) {
        await deleteDoc(liveRef);
      }
    } catch (_) {}

    await setDoc(liveRef, {
      host_uid: currentUser.uid,
      host_name: safeDisplayName(currentUser),
      host_photo: safeUrl(currentUser.photoURL || ''),
      title,
      category,
      app_id: APP_ID,
      status: 'live',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });

    onState('LIVE');

    const viewersCol = collection(db, 'lives', liveId, 'viewers');
    hostViewersUnsub = onSnapshot(viewersCol, (snap) => {
      onViewerCount(snap.size);
      const activeIds = new Set();
      snap.forEach((vDoc) => {
        const vid = vDoc.id;
        const vData = vDoc.data() || {};
        activeIds.add(vid);
        const existingEntry = hostPeers.get(vid);
        // If viewer reconnected and created a fresh joining doc, rebuild peer connection
        if (existingEntry && vData.status === 'joining' && existingEntry.offerSent) {
          cleanupHostPeer(vid);
        }
        if (!hostPeers.has(vid)) {
          connectHostToViewer(liveId, vid).catch(() => {});
        }
      });
      Array.from(hostPeers.keys()).forEach((vid) => {
        if (!activeIds.has(vid)) cleanupHostPeer(vid);
      });
    });

    return { liveId, stream };
  }

  async function connectHostToViewer(liveId, viewerId) {
    if (!hostStream || !hostLiveId || hostLiveId !== liveId) return;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const pendingIce = [];
    const sessionStartedMs = Date.now() - 3000;
    let remoteSet = false;

    hostStream.getTracks().forEach((track) => pc.addTrack(track, hostStream));

    const entry = { pc, docUnsub: null, iceUnsub: null, offerSent: false };
    hostPeers.set(viewerId, entry);

    const viewerRef = doc(db, 'lives', liveId, 'viewers', viewerId);
    const hostCandCol = collection(db, 'lives', liveId, 'viewers', viewerId, 'hostCandidates');
    const viewerCandCol = collection(db, 'lives', liveId, 'viewers', viewerId, 'viewerCandidates');

    // Remove stale host ICE candidates from any prior session for this viewer
    await clearCandidateCol(hostCandCol);
    if (!hostPeers.has(viewerId) || hostPeers.get(viewerId).pc !== pc || hostLiveId !== liveId) {
      try { pc.close(); } catch (_) {}
      return;
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate && hostLiveId === liveId && hostPeers.get(viewerId) && hostPeers.get(viewerId).pc === pc) {
        addDoc(hostCandCol, {
          candidate: JSON.stringify(ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate),
          created_at: serverTimestamp()
        }).catch(() => {});
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        try { if (typeof pc.restartIce === 'function') pc.restartIce(); } catch (_) {}
      } else if (pc.iceConnectionState === 'closed') {
        if (hostPeers.get(viewerId) && hostPeers.get(viewerId).pc === pc) {
          cleanupHostPeer(viewerId);
        }
      }
    };

    const offer = await pc.createOffer();
    if (!hostPeers.has(viewerId) || hostPeers.get(viewerId).pc !== pc || hostLiveId !== liveId) {
      try { pc.close(); } catch (_) {}
      return;
    }
    await pc.setLocalDescription(offer);
    entry.offerSent = true;

    try {
      await updateDoc(viewerRef, {
        offer: JSON.stringify({ type: offer.type, sdp: offer.sdp }),
        status: 'offer',
        updated_at: serverTimestamp()
      });
    } catch (_) {
      cleanupHostPeer(viewerId);
      return;
    }

    entry.docUnsub = onSnapshot(viewerRef, async (snap) => {
      if (!snap.exists()) {
        if (hostPeers.get(viewerId) && hostPeers.get(viewerId).pc === pc) {
          cleanupHostPeer(viewerId);
        }
        return;
      }
      const data = snap.data();
      if (!remoteSet && data && data.answer) {
        try {
          const ans = typeof data.answer === 'string' ? JSON.parse(data.answer) : data.answer;
          await pc.setRemoteDescription(new RTCSessionDescription(ans));
          remoteSet = true;
          while (pendingIce.length) {
            const c = pendingIce.shift();
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
        } catch (_) {}
      }
    });

    entry.iceUnsub = onSnapshot(viewerCandCol, (snap) => {
      snap.docChanges().forEach((chg) => {
        if (chg.type !== 'added') return;
        const cData = chg.doc.data() || {};
        const cTime = timestampMs(cData.created_at);
        if (cTime && cTime < sessionStartedMs) return;
        const raw = cData.candidate;
        if (!raw) return;
        try {
          const cand = JSON.parse(raw);
          if (remoteSet) {
            pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            pendingIce.push(cand);
          }
        } catch (_) {}
      });
    });
  }

  function toggleHostMute() {
    if (!hostStream) return false;
    hostMuted = !hostMuted;
    hostStream.getAudioTracks().forEach((t) => { t.enabled = !hostMuted; });
    return hostMuted;
  }

  function toggleHostCamera() {
    if (!hostStream) return false;
    hostCamOff = !hostCamOff;
    hostStream.getVideoTracks().forEach((t) => { t.enabled = !hostCamOff; });
    return hostCamOff;
  }

  async function leaveLive() {
    clearViewerReconnectTimer();
    const liveId = viewerLiveId;
    viewerLiveId = '';
    if (viewerDocUnsub) { try { viewerDocUnsub(); } catch (_) {} viewerDocUnsub = null; }
    if (viewerLiveUnsub) { try { viewerLiveUnsub(); } catch (_) {} viewerLiveUnsub = null; }
    if (viewerIceUnsub) { try { viewerIceUnsub(); } catch (_) {} viewerIceUnsub = null; }
    if (viewerPc) { try { viewerPc.close(); } catch (_) {} viewerPc = null; }
    viewerRemoteSet = false;
    viewerPendingIce.length = 0;
    if (liveId && currentUser) {
      await clearCandidateCol(collection(db, 'lives', liveId, 'viewers', currentUser.uid, 'viewerCandidates'));
      try {
        await deleteDoc(doc(db, 'lives', liveId, 'viewers', currentUser.uid));
      } catch (_) {}
    }
  }

  async function joinLive(opts) {
    if (!currentUser) throw new Error('Sign in first to watch this live stream.');
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC is not supported in this browser.');
    }
    await leaveLive();
    lastViewerOpts = opts;
    const liveId = sanitizeLiveId(opts && opts.liveId);
    const videoEl = opts && opts.videoEl ? opts.videoEl : null;
    const onState = opts && typeof opts.onState === 'function' ? opts.onState : () => {};
    const onEnded = opts && typeof opts.onEnded === 'function' ? opts.onEnded : () => {};
    const onAutoplayBlocked = opts && typeof opts.onAutoplayBlocked === 'function' ? opts.onAutoplayBlocked : null;

    viewerLiveId = liveId;
    viewerSessionMs = Date.now() - 3000;
    onState('Connecting to host...');

    const liveRef = doc(db, 'lives', liveId);
    const liveSnap = await getDoc(liveRef);
    let sawLiveDoc = liveSnap.exists();
    if (liveSnap.exists() && liveSnap.data().status === 'ended') {
      viewerLiveId = '';
      onState('Stream ended');
      onEnded();
      return { ended: true };
    }
    if (!sawLiveDoc) {
      onState('Waiting for host camera...');
    }

    viewerLiveUnsub = onSnapshot(liveRef, (snap) => {
      if (snap.exists()) {
        sawLiveDoc = true;
        if (snap.data().status === 'ended') {
          onState('Stream ended');
          leaveLive().catch(() => {});
          onEnded();
        }
      } else if (sawLiveDoc) {
        onState('Stream ended');
        leaveLive().catch(() => {});
        onEnded();
      }
    });

    const viewerRef = doc(db, 'lives', liveId, 'viewers', currentUser.uid);
    const viewerCandCol = collection(db, 'lives', liveId, 'viewers', currentUser.uid, 'viewerCandidates');
    const hostCandCol = collection(db, 'lives', liveId, 'viewers', currentUser.uid, 'hostCandidates');

    // Ensure clean create (never hits update rule on rejoin)
    await clearCandidateCol(viewerCandCol);
    try { await deleteDoc(viewerRef); } catch (_) {}
    if (viewerLiveId !== liveId) return { cancelled: true };

    const pc = new RTCPeerConnection(RTC_CONFIG);
    viewerPc = pc;
    viewerRemoteSet = false;
    viewerPendingIce.length = 0;

    pc.ontrack = (ev) => {
      const remoteStream = (ev.streams && ev.streams[0]) ? ev.streams[0] : new MediaStream([ev.track]);
      if (videoEl) {
        videoEl.srcObject = remoteStream;
        if (typeof videoEl.play === 'function') {
          videoEl.play().catch(() => {
            videoEl.muted = true;
            videoEl.play().catch(() => {});
            if (onAutoplayBlocked) onAutoplayBlocked();
          });
        }
      }
      onState('LIVE');
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && viewerLiveId === liveId && viewerPc === pc) {
        addDoc(viewerCandCol, {
          candidate: JSON.stringify(ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate),
          created_at: serverTimestamp()
        }).catch(() => {});
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (viewerPc !== pc) return;
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') {
        clearViewerReconnectTimer();
        onState('LIVE');
      } else if (st === 'disconnected') {
        onState('Reconnecting...');
        clearViewerReconnectTimer();
        viewerReconnectTimer = setTimeout(() => {
          if (viewerPc === pc && pc.iceConnectionState === 'disconnected') {
            reconnectLive().catch(() => {});
          }
        }, 5000);
      } else if (st === 'failed') {
        clearViewerReconnectTimer();
        onState('Connection lost — tap Reconnect');
      }
    };

    await setDoc(viewerRef, {
      viewer_uid: currentUser.uid,
      viewer_name: safeDisplayName(currentUser),
      status: 'joining',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });

    let answered = false;
    viewerDocUnsub = onSnapshot(viewerRef, async (snap) => {
      if (!snap.exists() || viewerPc !== pc) return;
      const data = snap.data();
      if (!answered && data && data.offer) {
        try {
          answered = true;
          const off = typeof data.offer === 'string' ? JSON.parse(data.offer) : data.offer;
          await pc.setRemoteDescription(new RTCSessionDescription(off));
          viewerRemoteSet = true;
          while (viewerPendingIce.length) {
            const c = viewerPendingIce.shift();
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          }
          const answer = await pc.createAnswer();
          if (viewerPc !== pc) return;
          await pc.setLocalDescription(answer);
          await updateDoc(viewerRef, {
            answer: JSON.stringify({ type: answer.type, sdp: answer.sdp }),
            status: 'connected',
            updated_at: serverTimestamp()
          });
        } catch (err) {
          onState('Negotiation failed — tap Reconnect');
        }
      }
    });

    viewerIceUnsub = onSnapshot(hostCandCol, (snap) => {
      snap.docChanges().forEach((chg) => {
        if (chg.type !== 'added' || viewerPc !== pc) return;
        const cData = chg.doc.data() || {};
        const cTime = timestampMs(cData.created_at);
        if (cTime && cTime < viewerSessionMs) return;
        const raw = cData.candidate;
        if (!raw) return;
        try {
          const cand = JSON.parse(raw);
          if (viewerRemoteSet) {
            pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          } else {
            viewerPendingIce.push(cand);
          }
        } catch (_) {}
      });
    });

    return { liveId };
  }

  async function reconnectLive() {
    if (lastViewerOpts) {
      return joinLive(lastViewerOpts);
    }
    return null;
  }

  function listActiveLives(cb, errCb) {
    if (!currentUser) {
      if (typeof cb === 'function') cb([]);
      return () => {};
    }
    const q = query(collection(db, 'lives'), where('status', '==', 'live'), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((d) => {
          const data = d.data() || {};
          if (!data.app_id || data.app_id === APP_ID) {
            list.push(Object.assign({ id: d.id }, data));
          }
        });
        list.sort((a, b) => timestampMs(b.created_at) - timestampMs(a.created_at));
        if (typeof cb === 'function') cb(list);
      },
      (err) => {
        if (typeof errCb === 'function') errCb(err);
      }
    );
  }

  onAuthStateChanged(auth, (user) => {
    currentUser = user || null;
    ordersLoaded = false;
    myOrders = [];
    notifyAuth();
    startItemsListener();
    renderCloudUI();
  });

  window.addEventListener('beforeunload', () => {
    stopItemsListener();
    if (hostLiveId) endHostLive().catch(() => {});
    if (viewerLiveId) leaveLive().catch(() => {});
  });

  window.RAMBU_APIS = {
    ready: true,
    fetchWeather,
    fetchExchangeRates,
    fetchFootballScores,
    fetchNews,
    callGeminiAI
  };

  window.RAMBU_PAYMENTS = {
    ready: true,
    createOrder,
    refreshMyOrders,
    getOrders: () => myOrders.slice(),
    openCheckout
  };

  window.RAMBU_WEBRTC = {
    ready: true,
    iceServers: RTC_CONFIG.iceServers,
    startHostLive,
    endHostLive,
    toggleMute: toggleHostMute,
    toggleCamera: toggleHostCamera,
    isMuted: () => hostMuted,
    isCameraOff: () => hostCamOff,
    getActiveLiveId: () => hostLiveId || viewerLiveId,
    joinLive,
    leaveLive,
    reconnectLive,
    listActiveLives
  };

  window.RAMBU_FIREBASE = {
    ready: true,
    appId: APP_ID,
    kind: ITEM_KIND,
    projectId: FIREBASE_CONFIG.projectId,
    databaseId: FIRESTORE_DB_ID,
    hasStorage: HAS_STORAGE,
    getUser: () => currentUser,
    getItems: () => items.slice(),
    signInWithGoogle: signInWithGoogleFn,
    signUpWithEmail: signUpWithEmailFn,
    signInWithEmail: signInWithEmailFn,
    signOut: () => signOut(auth),
    createItem,
    updateItem,
    deleteItem,
    uploadFile,
    openModal,
    closeModal,
    onAuth: (fn) => {
      authListeners.add(fn);
      try { fn(currentUser); } catch (_) {}
      return () => authListeners.delete(fn);
    },
    onItems: (fn) => {
      itemListeners.add(fn);
      try { fn(items.slice(), cloudError || null); } catch (_) {}
      return () => itemListeners.delete(fn);
    }
  };

  renderCloudUI();
</script>`;

  return { styleBlock, scriptBlock };
}

/**
 * Guarantees every generated HTML app includes the real Firebase SDK, RAMBU's
 * Firebase config, Google + Email Auth, Firestore CRUD + realtime onSnapshot,
 * and Firebase Storage uploads (when applicable). Safe and idempotent.
 */
export function injectFirebaseRuntime(rawHtml: string, options: InjectFirebaseOptions): string {
  const cleaned = stripExistingInjection(String(rawHtml ?? '').trim());
  if (!cleaned) return cleaned;

  const { styleBlock, scriptBlock } = buildFirebaseInjectionBlock(options);
  let html = cleaned;

  if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `${styleBlock}\n</head>`);
  } else {
    html = `${styleBlock}\n${html}`;
  }

  if (/<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `${scriptBlock}\n</body>`);
  } else {
    html = `${html}\n${scriptBlock}`;
  }

  return html;
}
