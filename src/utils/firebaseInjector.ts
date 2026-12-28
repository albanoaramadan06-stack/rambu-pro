import { injectPwaAndGpsRuntime } from './appPwaRuntime.ts';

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
    if (!file) return '';
    if (file.size > 10 * 1024 * 1024) throw new Error('File must be under 10 MB.');
    if (!currentUser) {
      if (file.size > 2 * 1024 * 1024) throw new Error('Guest uploads must be under 2 MB.');
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof onProgress === 'function') onProgress(100);
          resolve(typeof reader.result === 'string' ? reader.result : '');
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
    }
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
    throw new Error('File uploads are not enabled for this app.');
  }`;

  const styleBlock = `<style data-rambu-firebase="true">
  .rfb-backdrop {
    position: fixed;
    inset: 0;
    z-index: 100000;
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(4px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .rfb-backdrop.open { display: flex; }
  .rfb-panel {
    width: 100%;
    max-width: 380px;
    background: #111118;
    color: #f4f3f8;
    border: 1px solid #262634;
    border-radius: 18px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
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
  .rfb-sub { font-size: 12px; color: #a6a3b8; margin-top: 2px; }
  .rfb-close {
    min-width: 34px; min-height: 34px; border-radius: 10px; border: 1px solid #262634;
    background: #181822; color: #f4f3f8; cursor: pointer; font-size: 16px;
  }
  .rfb-body { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .rfb-err {
    padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(244, 63, 94, 0.4);
    background: rgba(244, 63, 94, 0.12); color: #fecdd3; font-size: 12px; line-height: 1.4;
  }
  .rfb-ok {
    padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(52, 211, 153, 0.35);
    background: rgba(52, 211, 153, 0.1); color: #a7f3d0; font-size: 12px;
  }
  .rfb-input {
    width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px;
    border: 1px solid #262634; background: #09090d; color: #f4f3f8; font-size: 13px;
    font-family: inherit;
  }
  .rfb-input:focus { outline: none; border-color: #7c3aed; }
  .rfb-btn {
    min-height: 42px; padding: 0 14px; border-radius: 10px; border: 1px solid #262634;
    background: #181822; color: #f4f3f8; font-size: 13px; font-weight: 600; cursor: pointer;
    width: 100%;
  }
  .rfb-btn-primary { background: #facc15; color: #09090d; border-color: #facc15; font-weight: 700; }
  .rfb-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .rfb-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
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
    increment,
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

  const GUEST_ITEMS_KEY = 'rambu_guest_items_' + APP_ID;
  const GUEST_ORDERS_KEY = 'rambu_guest_orders_' + APP_ID;

  function loadGuestList(key) {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveGuestList(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list.slice(0, 100)));
    } catch (_) {}
  }

  async function createItem(input) {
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
    if (!currentUser) {
      const guestItem = {
        id: 'guest_' + Date.now() + '_' + Math.random().toString(16).slice(2, 7),
        app_id: APP_ID,
        kind: ITEM_KIND,
        user_id: 'guest',
        author_name: 'Guest',
        title,
        body,
        media_url: (input && typeof input.mediaUrl === 'string' && input.mediaUrl.indexOf('data:image/') === 0) ? input.mediaUrl : mediaUrl,
        meta_json: metaJson,
        created_at: { seconds: Math.floor(Date.now() / 1000) },
        updated_at: { seconds: Math.floor(Date.now() / 1000) }
      };
      const list = loadGuestList(GUEST_ITEMS_KEY);
      list.unshift(guestItem);
      saveGuestList(GUEST_ITEMS_KEY, list);
      items = list;
      notifyItems(null);
      return { id: guestItem.id };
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
    if (!currentUser) {
      const list = loadGuestList(GUEST_ITEMS_KEY).map((it) => {
        if (it.id !== String(itemId)) return it;
        const next = Object.assign({}, it);
        if (patch && patch.title !== undefined) next.title = String(patch.title).slice(0, 140);
        if (patch && patch.body !== undefined) next.body = String(patch.body).slice(0, 4000);
        if (patch && patch.mediaUrl !== undefined) next.media_url = safeUrl(patch.mediaUrl);
        if (patch && patch.meta !== undefined) next.meta_json = JSON.stringify(patch.meta || {}).slice(0, 2000);
        next.updated_at = { seconds: Math.floor(Date.now() / 1000) };
        return next;
      });
      saveGuestList(GUEST_ITEMS_KEY, list);
      items = list;
      notifyItems(null);
      return;
    }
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
    if (!currentUser) {
      const list = loadGuestList(GUEST_ITEMS_KEY).filter((it) => it.id !== String(itemId));
      saveGuestList(GUEST_ITEMS_KEY, list);
      items = list;
      notifyItems(null);
      return;
    }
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
      items = loadGuestList(GUEST_ITEMS_KEY);
      cloudError = '';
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
        cloudError = err && err.message ? err.message : '';
        items = loadGuestList(GUEST_ITEMS_KEY);
        notifyItems(null);
        renderCloudUI();
      }
    );
  }

  async function signInWithGoogleFn() {
    if (IS_OPAQUE_ORIGIN) {
      throw new Error('Optional sign-in is unavailable here. You can keep using the app as a guest.');
    }
    return signInWithPopup(auth, googleProvider);
  }

  async function signUpWithEmailFn(email, password, displayName) {
    if (IS_OPAQUE_ORIGIN) {
      throw new Error('Optional sign-in is unavailable here. You can keep using the app as a guest.');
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
      throw new Error('Optional sign-in is unavailable here. You can keep using the app as a guest.');
    }
    return signInWithEmailAndPassword(auth, String(email).trim(), String(password));
  }

  // Optional sign-in dialog only
  const backdrop = document.createElement('div');
  backdrop.className = 'rfb-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Optional sign in');

  const panel = document.createElement('div');
  panel.className = 'rfb-panel';

  const head = document.createElement('div');
  head.className = 'rfb-head';
  const headLeft = document.createElement('div');
  const headTitle = document.createElement('div');
  headTitle.className = 'rfb-title';
  headTitle.textContent = 'Sign in (optional)';
  const headSub = document.createElement('div');
  headSub.className = 'rfb-sub';
  headSub.textContent = 'Keep using ' + APP_NAME + ' as a guest or sign in to sync.';
  headLeft.appendChild(headTitle);
  headLeft.appendChild(headSub);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'rfb-close';
  closeBtn.setAttribute('aria-label', 'Close sign in dialog');
  closeBtn.textContent = '×';
  head.appendChild(headLeft);
  head.appendChild(closeBtn);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'rfb-body';

  panel.appendChild(head);
  panel.appendChild(bodyEl);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  let authMode = 'login';
  let statusErr = '';
  let statusOk = '';
  let cloudError = '';
  let myOrders = loadGuestList(GUEST_ORDERS_KEY);
  let ordersLoaded = false;

  function openModal(tab) {
    // Only optional end-user sign-in is exposed; developer/admin panels stay hidden from normal users
    if (tab && tab !== 'auth') {
      return;
    }
    statusErr = '';
    statusOk = '';
    backdrop.classList.add('open');
    renderCloudUI();
  }

  function closeModal() {
    backdrop.classList.remove('open');
  }

  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });

  function makeMsg(cls, text) {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    return el;
  }

  function renderCloudUI() {
    if (!backdrop.classList.contains('open')) return;
    bodyEl.textContent = '';

    if (statusErr) bodyEl.appendChild(makeMsg('rfb-err', statusErr));
    if (statusOk) bodyEl.appendChild(makeMsg('rfb-ok', statusOk));

    if (currentUser) {
      bodyEl.appendChild(makeMsg('rfb-ok', 'Signed in as ' + safeDisplayName(currentUser)));
      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'rfb-btn';
      outBtn.textContent = 'Sign Out';
      outBtn.onclick = async () => {
        outBtn.disabled = true;
        try {
          await signOut(auth);
          closeModal();
        } catch (err) {
          statusErr = err && err.message ? err.message : 'Could not sign out.';
          renderCloudUI();
        }
      };
      bodyEl.appendChild(outBtn);
      return;
    }

    const googleBtn = document.createElement('button');
    googleBtn.type = 'button';
    googleBtn.className = 'rfb-btn rfb-btn-primary';
    googleBtn.textContent = 'Continue with Google';
    googleBtn.onclick = async () => {
      statusErr = '';
      googleBtn.disabled = true;
      try {
        await signInWithGoogleFn();
        closeModal();
      } catch (err) {
        statusErr = err && err.message ? err.message : 'Could not sign in right now.';
        renderCloudUI();
      } finally {
        googleBtn.disabled = false;
      }
    };
    bodyEl.appendChild(googleBtn);

    const form = document.createElement('form');
    form.style.display = 'flex';
    form.style.flexDirection = 'column';
    form.style.gap = '8px';

    let nameIn = null;
    if (authMode === 'signup') {
      nameIn = document.createElement('input');
      nameIn.className = 'rfb-input';
      nameIn.type = 'text';
      nameIn.placeholder = 'Your name';
      nameIn.required = true;
      form.appendChild(nameIn);
    }

    const emailIn = document.createElement('input');
    emailIn.className = 'rfb-input';
    emailIn.type = 'email';
    emailIn.placeholder = 'Email address';
    emailIn.required = true;
    form.appendChild(emailIn);

    const passIn = document.createElement('input');
    passIn.className = 'rfb-input';
    passIn.type = 'password';
    passIn.placeholder = 'Password';
    passIn.minLength = 6;
    passIn.required = true;
    form.appendChild(passIn);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'rfb-btn';
    submitBtn.textContent = authMode === 'signup' ? 'Create Account' : 'Sign in with Email';
    form.appendChild(submitBtn);

    form.onsubmit = async (e) => {
      e.preventDefault();
      statusErr = '';
      submitBtn.disabled = true;
      try {
        if (authMode === 'signup') {
          await signUpWithEmailFn(emailIn.value, passIn.value, nameIn ? nameIn.value : '');
        } else {
          await signInWithEmailFn(emailIn.value, passIn.value);
        }
        closeModal();
      } catch (err) {
        statusErr = err && err.message ? err.message : 'Sign-in failed.';
        renderCloudUI();
      } finally {
        submitBtn.disabled = false;
      }
    };
    bodyEl.appendChild(form);

    const row = document.createElement('div');
    row.className = 'rfb-row';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'rfb-btn';
    toggleBtn.textContent = authMode === 'signup' ? 'Have an account?' : 'Create account';
    toggleBtn.onclick = () => {
      authMode = authMode === 'signup' ? 'login' : 'signup';
      statusErr = '';
      renderCloudUI();
    };
    const guestBtn = document.createElement('button');
    guestBtn.type = 'button';
    guestBtn.className = 'rfb-btn';
    guestBtn.textContent = 'Continue as Guest';
    guestBtn.onclick = closeModal;
    row.appendChild(toggleBtn);
    row.appendChild(guestBtn);
    bodyEl.appendChild(row);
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
    const itemTitle = String((input && input.itemTitle) || '').trim().slice(0, 140);
    const mobileMoneyPhone = String((input && input.mobileMoneyPhone) || '').trim().slice(0, 40);
    if (!itemTitle) throw new Error('Enter an item name for checkout.');
    if (mobileMoneyPhone.length < 5) throw new Error('Enter a valid Mobile Money phone number.');
    const amount = Number((input && input.amount) != null ? input.amount : 0);
    if (!isFinite(amount) || amount < 0) throw new Error('Enter a valid order amount.');
    const currency = String((input && input.currency) || 'USD').trim().toUpperCase().slice(0, 12) || 'USD';
    const transactionRef = String((input && input.transactionRef) || '').trim().slice(0, 80);
    const customerName = String((input && input.customerName) || (currentUser ? safeDisplayName(currentUser) : 'Guest')).trim().slice(0, 100) || 'Guest';
    if (!currentUser) {
      const guestOrder = {
        id: 'guest_order_' + Date.now(),
        app_id: APP_ID,
        user_id: 'guest',
        customer_name: customerName,
        item_title: itemTitle,
        amount,
        currency,
        mobile_money_phone: mobileMoneyPhone,
        transaction_ref: transactionRef,
        status: 'pending',
        created_at: { seconds: Math.floor(Date.now() / 1000) }
      };
      const list = loadGuestList(GUEST_ORDERS_KEY);
      list.unshift(guestOrder);
      saveGuestList(GUEST_ORDERS_KEY, list);
      myOrders = list;
      return { id: guestOrder.id };
    }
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
      myOrders = loadGuestList(GUEST_ORDERS_KEY);
      ordersLoaded = true;
      return myOrders;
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
    const detail = {
      itemTitle: String((opts && opts.itemTitle) || APP_NAME + ' Order').slice(0, 140),
      amount: Number((opts && opts.amount) != null ? opts.amount : 5),
      currency: String((opts && opts.currency) || 'USD').toUpperCase().slice(0, 12)
    };
    window.dispatchEvent(new CustomEvent('rambu:checkout', { detail }));
  }

  // ---------------------------------------------------------------------------
  // Real WebRTC Live Streaming (Host + Guest/Signed-in Viewer + Co-Host)
  // Signaling paths:
  //   lives/{liveId}/viewers/{viewerId}/(hostCandidates|viewerCandidates)
  //   lives/{liveId}/cohost/main/(hostCandidates|cohostCandidates)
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
  let viewerActiveId = '';
  let viewerPc = null;
  let viewerDocUnsub = null;
  let viewerLiveUnsub = null;
  let viewerIceUnsub = null;
  let viewerRemoteSet = false;
  let viewerSessionMs = 0;
  let viewerReconnectTimer = null;
  const viewerPendingIce = [];
  let lastViewerOpts = null;

  // Co-host WebRTC state (side-by-side)
  let cohostPc = null;
  let cohostLocalStream = null;
  let cohostDocUnsub = null;
  let cohostIceUnsub = null;
  let cohostLiveId = '';
  let cohostRole = ''; // 'host' | 'cohost'

  function getGuestViewerId() {
    const key = 'rambu_guest_viewer_id_v1';
    try {
      let existing = sessionStorage.getItem(key);
      if (existing && /^guest_[a-zA-Z0-9_-]{8,40}$/.test(existing)) return existing;
      const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      existing = 'guest_' + rand.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 28);
      sessionStorage.setItem(key, existing);
      return existing;
    } catch (_) {
      return 'guest_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
  }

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

  async function cleanupCohostSession(markEnded) {
    const liveId = cohostLiveId;
    const role = cohostRole;
    cohostLiveId = '';
    cohostRole = '';
    if (cohostDocUnsub) { try { cohostDocUnsub(); } catch (_) {} cohostDocUnsub = null; }
    if (cohostIceUnsub) { try { cohostIceUnsub(); } catch (_) {} cohostIceUnsub = null; }
    if (cohostPc) { try { cohostPc.close(); } catch (_) {} cohostPc = null; }
    if (cohostLocalStream) {
      cohostLocalStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
      cohostLocalStream = null;
    }
    if (markEnded && liveId && currentUser) {
      try {
        await updateDoc(doc(db, 'lives', liveId, 'cohost', 'main'), {
          status: 'ended',
          updated_at: serverTimestamp()
        });
      } catch (_) {}
      if (role === 'host') {
        try {
          await updateDoc(doc(db, 'lives', liveId), {
            cohost_status: 'none',
            cohost_uid: '',
            cohost_name: '',
            cohost_username: '',
            cohost_photo: '',
            updated_at: serverTimestamp()
          });
        } catch (_) {}
      }
    }
  }

  async function endHostLive() {
    const liveId = hostLiveId;
    hostLiveId = '';
    await cleanupCohostSession(false);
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
        await updateDoc(doc(db, 'lives', liveId), {
          status: 'ended',
          viewer_count: 0,
          updated_at: serverTimestamp()
        });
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

    const hostProf = mySocialProfile || {};
    const liveRef = doc(db, 'lives', liveId);
    try {
      const existingSnap = await getDoc(liveRef);
      if (existingSnap.exists() && existingSnap.data().host_uid === currentUser.uid) {
        await deleteDoc(liveRef);
      }
    } catch (_) {}

    await setDoc(liveRef, {
      host_uid: currentUser.uid,
      host_name: String(hostProf.name || safeDisplayName(currentUser)).slice(0, 80),
      host_username: String(hostProf.username || '').slice(0, 30),
      host_photo: safeUrl(hostProf.photo_url || currentUser.photoURL || ''),
      title,
      category,
      app_id: APP_ID,
      status: 'live',
      viewer_count: 0,
      heart_count: 0,
      cohost_status: 'none',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });

    onState('LIVE');

    // Notify real followers that host went live (fire-and-forget)
    notifyFollowersLive(liveId, title).catch(() => {});

    const viewersCol = collection(db, 'lives', liveId, 'viewers');
    let lastViewerCount = -1;
    hostViewersUnsub = onSnapshot(viewersCol, (snap) => {
      onViewerCount(snap.size);
      if (snap.size !== lastViewerCount && hostLiveId === liveId) {
        lastViewerCount = snap.size;
        updateDoc(liveRef, { viewer_count: snap.size, updated_at: serverTimestamp() }).catch(() => {});
      }
      const activeIds = new Set();
      snap.forEach((vDoc) => {
        const vid = vDoc.id;
        const vData = vDoc.data() || {};
        activeIds.add(vid);
        const existingEntry = hostPeers.get(vid);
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
    const vid = viewerActiveId;
    viewerLiveId = '';
    viewerActiveId = '';
    if (viewerDocUnsub) { try { viewerDocUnsub(); } catch (_) {} viewerDocUnsub = null; }
    if (viewerLiveUnsub) { try { viewerLiveUnsub(); } catch (_) {} viewerLiveUnsub = null; }
    if (viewerIceUnsub) { try { viewerIceUnsub(); } catch (_) {} viewerIceUnsub = null; }
    if (viewerPc) { try { viewerPc.close(); } catch (_) {} viewerPc = null; }
    viewerRemoteSet = false;
    viewerPendingIce.length = 0;
    if (liveId && vid) {
      await clearCandidateCol(collection(db, 'lives', liveId, 'viewers', vid, 'viewerCandidates'));
      try {
        await deleteDoc(doc(db, 'lives', liveId, 'viewers', vid));
      } catch (_) {}
    }
  }

  async function joinLive(opts) {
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

    // Guest-friendly: guests can watch live without login, OTP, PIN, or password.
    const activeViewerId = currentUser ? currentUser.uid : getGuestViewerId();
    const activeViewerName = currentUser
      ? String((mySocialProfile && mySocialProfile.name) || safeDisplayName(currentUser)).slice(0, 80)
      : 'Guest';

    viewerLiveId = liveId;
    viewerActiveId = activeViewerId;
    viewerSessionMs = Date.now() - 3000;
    onState('Connecting to host...');

    const liveRef = doc(db, 'lives', liveId);
    const liveSnap = await getDoc(liveRef);
    let sawLiveDoc = liveSnap.exists();
    if (liveSnap.exists() && liveSnap.data().status === 'ended') {
      viewerLiveId = '';
      viewerActiveId = '';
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

    const viewerRef = doc(db, 'lives', liveId, 'viewers', activeViewerId);
    const viewerCandCol = collection(db, 'lives', liveId, 'viewers', activeViewerId, 'viewerCandidates');
    const hostCandCol = collection(db, 'lives', liveId, 'viewers', activeViewerId, 'hostCandidates');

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
      viewer_uid: activeViewerId,
      viewer_name: activeViewerName,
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

    return { liveId, isGuest: !currentUser };
  }

  async function reconnectLive() {
    if (lastViewerOpts) {
      return joinLive(lastViewerOpts);
    }
    return null;
  }

  // Public Live Now list: works for BOTH guests and signed-in users.
  function listActiveLives(cb, errCb) {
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

  function subscribeLiveDoc(liveId, cb) {
    if (!liveId) return () => {};
    return onSnapshot(doc(db, 'lives', sanitizeLiveId(liveId)), (snap) => {
      if (typeof cb === 'function') cb(snap.exists() ? Object.assign({ id: snap.id }, snap.data()) : null);
    });
  }

  // Live comments (guests can read, login required to post)
  function subscribeLiveComments(liveId, cb) {
    if (!liveId) return () => {};
    const q = query(collection(db, 'lives', sanitizeLiveId(liveId), 'comments'), limit(100));
    return onSnapshot(q, (snap) => {
      const list = [];
      snap.forEach((d) => list.push(Object.assign({ id: d.id }, d.data())));
      list.sort((a, b) => timestampMs(a.created_at) - timestampMs(b.created_at));
      if (typeof cb === 'function') cb(list);
    });
  }

  async function sendLiveComment(liveId, text) {
    if (!currentUser) throw new Error('Sign in to comment on this live.');
    const clean = String(text || '').trim().slice(0, 400);
    if (!clean) return null;
    const p = mySocialProfile || {};
    return addDoc(collection(db, 'lives', sanitizeLiveId(liveId), 'comments'), {
      user_uid: currentUser.uid,
      username: String(p.username || '').slice(0, 30),
      name: String(p.name || safeDisplayName(currentUser)).slice(0, 80),
      photo_url: safeUrl(p.photo_url || currentUser.photoURL || ''),
      text: clean,
      created_at: serverTimestamp()
    });
  }

  async function sendLiveHeart(liveId) {
    if (!currentUser) throw new Error('Sign in to send hearts.');
    return updateDoc(doc(db, 'lives', sanitizeLiveId(liveId)), {
      heart_count: increment(1),
      updated_at: serverTimestamp()
    });
  }

  // Co-host WebRTC invite & side-by-side connection
  async function inviteCohost(liveId, targetProfile, remoteVideoEl, onState) {
    if (!currentUser) throw new Error('Sign in first.');
    const id = sanitizeLiveId(liveId || hostLiveId);
    if (!id || !targetProfile || !targetProfile.uid) throw new Error('Select a follower to invite.');
    if (targetProfile.uid === currentUser.uid) throw new Error('You cannot invite yourself.');
    await cleanupCohostSession(false);
    const cohostRef = doc(db, 'lives', id, 'cohost', 'main');
    const hostCandCol = collection(db, 'lives', id, 'cohost', 'main', 'hostCandidates');
    const cohostCandCol = collection(db, 'lives', id, 'cohost', 'main', 'cohostCandidates');
    await clearCandidateCol(hostCandCol);
    await clearCandidateCol(cohostCandCol);
    await setDoc(cohostRef, {
      host_uid: currentUser.uid,
      cohost_uid: String(targetProfile.uid),
      cohost_name: String(targetProfile.name || 'Co-host').slice(0, 80),
      cohost_username: String(targetProfile.username || '').slice(0, 30),
      cohost_photo: safeUrl(targetProfile.photo_url || ''),
      status: 'invited',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    });
    await updateDoc(doc(db, 'lives', id), {
      cohost_uid: String(targetProfile.uid),
      cohost_name: String(targetProfile.name || 'Co-host').slice(0, 80),
      cohost_username: String(targetProfile.username || '').slice(0, 30),
      cohost_photo: safeUrl(targetProfile.photo_url || ''),
      cohost_status: 'invited',
      updated_at: serverTimestamp()
    });
    const hostP = mySocialProfile || {};
    await addDoc(collection(db, 'socialNotifications'), {
      target_uid: String(targetProfile.uid),
      from_uid: currentUser.uid,
      from_name: String(hostP.name || safeDisplayName(currentUser)).slice(0, 80),
      from_username: String(hostP.username || '').slice(0, 30),
      from_photo: safeUrl(hostP.photo_url || currentUser.photoURL || ''),
      type: 'cohost_invite',
      live_id: id,
      live_title: 'Co-host invite',
      read: false,
      app_id: APP_ID,
      created_at: serverTimestamp()
    }).catch(() => {});

    startHostCohostListener(id, remoteVideoEl, onState);
    if (typeof onState === 'function') onState('Invite sent to ' + (targetProfile.name || '@' + targetProfile.username));
    return { invited: true };
  }

  function startHostCohostListener(liveId, remoteVideoEl, onState) {
    cohostLiveId = liveId;
    cohostRole = 'host';
    const cohostRef = doc(db, 'lives', liveId, 'cohost', 'main');
    const hostCandCol = collection(db, 'lives', liveId, 'cohost', 'main', 'hostCandidates');
    const cohostCandCol = collection(db, 'lives', liveId, 'cohost', 'main', 'cohostCandidates');
    let offerSent = false;
    let remoteSet = false;
    const pendingIce = [];

    cohostDocUnsub = onSnapshot(cohostRef, async (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      if (data.status === 'declined') {
        if (typeof onState === 'function') onState('Co-host declined');
        await cleanupCohostSession(false);
        return;
      }
      if (data.status === 'ended') {
        if (typeof onState === 'function') onState('Co-host left');
        await cleanupCohostSession(false);
        return;
      }
      if (data.status === 'accepted' && !offerSent && hostStream) {
        offerSent = true;
        try {
          const pc = new RTCPeerConnection(RTC_CONFIG);
          cohostPc = pc;
          hostStream.getTracks().forEach((t) => pc.addTrack(t, hostStream));
          pc.ontrack = (ev) => {
            const rs = (ev.streams && ev.streams[0]) ? ev.streams[0] : new MediaStream([ev.track]);
            if (remoteVideoEl) {
              remoteVideoEl.srcObject = rs;
              if (typeof remoteVideoEl.play === 'function') remoteVideoEl.play().catch(() => {});
            }
            if (typeof onState === 'function') onState('Co-host live');
          };
          pc.onicecandidate = (ev) => {
            if (ev.candidate) {
              addDoc(hostCandCol, {
                candidate: JSON.stringify(ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate),
                created_at: serverTimestamp()
              }).catch(() => {});
            }
          };
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await updateDoc(cohostRef, {
            offer: JSON.stringify({ type: offer.type, sdp: offer.sdp }),
            status: 'offer',
            updated_at: serverTimestamp()
          });
          cohostIceUnsub = onSnapshot(cohostCandCol, (iSnap) => {
            iSnap.docChanges().forEach((chg) => {
              if (chg.type !== 'added') return;
              try {
                const c = JSON.parse(chg.doc.data().candidate);
                if (remoteSet) pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
                else pendingIce.push(c);
              } catch (_) {}
            });
          });
        } catch (_) {}
      }
      if (data.answer && cohostPc && !remoteSet) {
        try {
          const ans = typeof data.answer === 'string' ? JSON.parse(data.answer) : data.answer;
          await cohostPc.setRemoteDescription(new RTCSessionDescription(ans));
          remoteSet = true;
          while (pendingIce.length) {
            await cohostPc.addIceCandidate(new RTCIceCandidate(pendingIce.shift())).catch(() => {});
          }
          await updateDoc(cohostRef, { status: 'connected', updated_at: serverTimestamp() }).catch(() => {});
        } catch (_) {}
      }
    });
  }

  async function acceptCohostInvite(liveId, localVideoEl, remoteVideoEl, onState) {
    if (!currentUser) throw new Error('Sign in to join as co-host.');
    const id = sanitizeLiveId(liveId);
    await cleanupCohostSession(false);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
    } catch (_) {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    cohostLocalStream = stream;
    cohostLiveId = id;
    cohostRole = 'cohost';
    if (localVideoEl) {
      localVideoEl.srcObject = stream;
      localVideoEl.muted = true;
      if (typeof localVideoEl.play === 'function') localVideoEl.play().catch(() => {});
    }
    const cohostRef = doc(db, 'lives', id, 'cohost', 'main');
    const hostCandCol = collection(db, 'lives', id, 'cohost', 'main', 'hostCandidates');
    const cohostCandCol = collection(db, 'lives', id, 'cohost', 'main', 'cohostCandidates');
    await clearCandidateCol(cohostCandCol);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    cohostPc = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    let remoteSet = false;
    let answered = false;
    const pendingIce = [];

    pc.ontrack = (ev) => {
      const rs = (ev.streams && ev.streams[0]) ? ev.streams[0] : new MediaStream([ev.track]);
      if (remoteVideoEl) {
        remoteVideoEl.srcObject = rs;
        if (typeof remoteVideoEl.play === 'function') remoteVideoEl.play().catch(() => {});
      }
      if (typeof onState === 'function') onState('Connected as Co-host');
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        addDoc(cohostCandCol, {
          candidate: JSON.stringify(ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate),
          created_at: serverTimestamp()
        }).catch(() => {});
      }
    };

    await updateDoc(cohostRef, { status: 'accepted', updated_at: serverTimestamp() });
    await updateDoc(doc(db, 'lives', id), { cohost_status: 'accepted', updated_at: serverTimestamp() }).catch(() => {});

    cohostDocUnsub = onSnapshot(cohostRef, async (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      if (data.status === 'ended') {
        if (typeof onState === 'function') onState('Co-host session ended');
        await cleanupCohostSession(false);
        return;
      }
      if (data.offer && !answered) {
        answered = true;
        try {
          const off = typeof data.offer === 'string' ? JSON.parse(data.offer) : data.offer;
          await pc.setRemoteDescription(new RTCSessionDescription(off));
          remoteSet = true;
          while (pendingIce.length) {
            await pc.addIceCandidate(new RTCIceCandidate(pendingIce.shift())).catch(() => {});
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await updateDoc(cohostRef, {
            answer: JSON.stringify({ type: answer.type, sdp: answer.sdp }),
            status: 'connected',
            updated_at: serverTimestamp()
          });
        } catch (_) {}
      }
    });

    cohostIceUnsub = onSnapshot(hostCandCol, (iSnap) => {
      iSnap.docChanges().forEach((chg) => {
        if (chg.type !== 'added') return;
        try {
          const c = JSON.parse(chg.doc.data().candidate);
          if (remoteSet) pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
          else pendingIce.push(c);
        } catch (_) {}
      });
    });

    if (typeof onState === 'function') onState('Joining as Co-host...');
    return { joined: true };
  }

  async function declineCohostInvite(liveId) {
    if (!currentUser) return;
    const id = sanitizeLiveId(liveId);
    await updateDoc(doc(db, 'lives', id, 'cohost', 'main'), { status: 'declined', updated_at: serverTimestamp() }).catch(() => {});
    await updateDoc(doc(db, 'lives', id), { cohost_status: 'declined', updated_at: serverTimestamp() }).catch(() => {});
  }

  function subscribeCohost(liveId, cb) {
    if (!liveId) return () => {};
    return onSnapshot(doc(db, 'lives', sanitizeLiveId(liveId), 'cohost', 'main'), (snap) => {
      if (typeof cb === 'function') cb(snap.exists() ? Object.assign({ id: snap.id }, snap.data()) : null);
    });
  }

  // ---------------------------------------------------------------------------
  // Real Social System (Unique Username, Profiles, Presence, Search, Follows, Notifications)
  // Uses dedicated public-readable collections (zero email/PII stored in socialProfiles).
  // ---------------------------------------------------------------------------
  let mySocialProfile = null;
  let presenceTimer = null;
  let socialNotifUnsub = null;
  let socialFollowingUnsub = null;
  const profileListeners = new Set();

  function normalizeUsername(raw) {
    return String(raw || '').toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 30);
  }

  function notifyProfileListeners() {
    profileListeners.forEach((fn) => {
      try { fn(mySocialProfile); } catch (_) {}
    });
  }

  async function setPresence(online) {
    if (!currentUser || !mySocialProfile) return;
    try {
      await updateDoc(doc(db, 'socialProfiles', currentUser.uid), {
        online: !!online,
        last_seen: serverTimestamp(),
        updated_at: serverTimestamp()
      });
    } catch (_) {}
  }

  function stopPresenceHeartbeat() {
    if (presenceTimer) { clearInterval(presenceTimer); presenceTimer = null; }
  }

  function startPresenceHeartbeat() {
    stopPresenceHeartbeat();
    setPresence(true);
    presenceTimer = setInterval(() => {
      if (currentUser && mySocialProfile && document.visibilityState !== 'hidden') {
        setPresence(true);
      }
    }, 45000);
  }

  async function ensureSocialProfile(user) {
    if (!user) {
      mySocialProfile = null;
      stopPresenceHeartbeat();
      notifyProfileListeners();
      return null;
    }
    const ref = doc(db, 'socialProfiles', user.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        mySocialProfile = Object.assign({ id: snap.id }, snap.data());
        startPresenceHeartbeat();
        notifyProfileListeners();
        return mySocialProfile;
      }
    } catch (_) {}

    // Create default unique username on first sign-in
    const baseName = safeDisplayName(user);
    const stem = normalizeUsername(baseName) || 'user';
    const suffix = String(user.uid || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(-5) || String(Date.now()).slice(-5);
    const candidate = (stem.slice(0, 22) + '_' + suffix).slice(0, 30);
    const finalUsername = candidate.length >= 3 ? candidate : ('user_' + suffix);

    try {
      await setDoc(doc(db, 'usernames', finalUsername), {
        uid: user.uid,
        created_at: serverTimestamp()
      });
    } catch (_) {}

    const profileData = {
      uid: user.uid,
      name: baseName.slice(0, 80),
      username: finalUsername,
      photo_url: safeUrl(user.photoURL || ''),
      bio: '',
      online: true,
      last_seen: serverTimestamp(),
      app_id: APP_ID,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp()
    };
    try {
      await setDoc(ref, profileData);
      mySocialProfile = Object.assign({ id: user.uid }, profileData);
      startPresenceHeartbeat();
      notifyProfileListeners();
    } catch (_) {}
    return mySocialProfile;
  }

  async function saveSocialProfile(input) {
    if (!currentUser) throw new Error('Sign in first to save your profile.');
    const name = String((input && input.name) || safeDisplayName(currentUser)).trim().slice(0, 80);
    const username = normalizeUsername(input && input.username);
    const photoUrl = safeUrl(input && input.photoUrl ? String(input.photoUrl).trim() : (mySocialProfile ? mySocialProfile.photo_url : currentUser.photoURL || ''));
    const bio = String((input && input.bio) || '').trim().slice(0, 240);
    if (name.length < 1) throw new Error('Display name is required.');
    if (username.length < 3) throw new Error('Username must be at least 3 letters or numbers.');

    const oldUsername = mySocialProfile ? mySocialProfile.username : '';
    if (username !== oldUsername) {
      const unameRef = doc(db, 'usernames', username);
      const existingClaim = await getDoc(unameRef);
      if (existingClaim.exists() && existingClaim.data().uid !== currentUser.uid) {
        throw new Error('That @username is already taken. Try another one.');
      }
      if (!existingClaim.exists()) {
        await setDoc(unameRef, { uid: currentUser.uid, created_at: serverTimestamp() });
      }
      if (oldUsername && oldUsername !== username) {
        try { await deleteDoc(doc(db, 'usernames', oldUsername)); } catch (_) {}
      }
    }

    const ref = doc(db, 'socialProfiles', currentUser.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name,
        username,
        photo_url: photoUrl,
        bio,
        online: true,
        last_seen: serverTimestamp(),
        app_id: APP_ID,
        updated_at: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        uid: currentUser.uid,
        name,
        username,
        photo_url: photoUrl,
        bio,
        online: true,
        last_seen: serverTimestamp(),
        app_id: APP_ID,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });
    }
    try { await updateProfile(currentUser, { displayName: name, photoURL: photoUrl || null }); } catch (_) {}
    mySocialProfile = Object.assign({}, mySocialProfile || {}, {
      id: currentUser.uid,
      uid: currentUser.uid,
      name,
      username,
      photo_url: photoUrl,
      bio,
      online: true,
      app_id: APP_ID
    });
    startPresenceHeartbeat();
    notifyProfileListeners();
    return mySocialProfile;
  }

  function isRecentlyOnline(profile) {
    if (!profile || !profile.online) return false;
    const ms = timestampMs(profile.last_seen);
    if (!ms) return false;
    return (Date.now() - ms) < 3 * 60 * 1000;
  }

  function subscribeOnlineUsers(cb) {
    const q = query(collection(db, 'socialProfiles'), where('online', '==', true), limit(50));
    return onSnapshot(q, (snap) => {
      const list = [];
      snap.forEach((d) => {
        const data = d.data() || {};
        if (isRecentlyOnline(data)) {
          list.push(Object.assign({ id: d.id }, data));
        }
      });
      list.sort((a, b) => timestampMs(b.last_seen) - timestampMs(a.last_seen));
      if (typeof cb === 'function') cb(list);
    }, () => { if (typeof cb === 'function') cb([]); });
  }

  async function searchPeople(queryText) {
    const qStr = String(queryText || '').trim().toLowerCase().replace(/^@+/, '');
    const snap = await getDocs(query(collection(db, 'socialProfiles'), limit(80)));
    const list = [];
    snap.forEach((d) => {
      const data = Object.assign({ id: d.id }, d.data() || {});
      const hay = (String(data.name || '') + ' ' + String(data.username || '')).toLowerCase();
      if (!qStr || hay.includes(qStr)) {
        data.isOnlineNow = isRecentlyOnline(data);
        list.push(data);
      }
    });
    list.sort((a, b) => (b.isOnlineNow ? 1 : 0) - (a.isOnlineNow ? 1 : 0));
    return list;
  }

  async function followUser(targetProfile) {
    if (!currentUser) throw new Error('Sign in to follow people.');
    if (!targetProfile || !targetProfile.uid) throw new Error('User profile unavailable.');
    if (targetProfile.uid === currentUser.uid) throw new Error('You cannot follow yourself.');
    if (!mySocialProfile) await ensureSocialProfile(currentUser);
    const me = mySocialProfile || { name: safeDisplayName(currentUser), username: '' };
    const followId = currentUser.uid + '_' + targetProfile.uid;
    await setDoc(doc(db, 'follows', followId), {
      follower_uid: currentUser.uid,
      target_uid: String(targetProfile.uid),
      follower_name: String(me.name || safeDisplayName(currentUser)).slice(0, 80),
      follower_username: String(me.username || '').slice(0, 30),
      target_name: String(targetProfile.name || 'User').slice(0, 80),
      target_username: String(targetProfile.username || '').slice(0, 30),
      app_id: APP_ID,
      created_at: serverTimestamp()
    });
    addDoc(collection(db, 'socialNotifications'), {
      target_uid: String(targetProfile.uid),
      from_uid: currentUser.uid,
      from_name: String(me.name || safeDisplayName(currentUser)).slice(0, 80),
      from_username: String(me.username || '').slice(0, 30),
      from_photo: safeUrl(me.photo_url || currentUser.photoURL || ''),
      type: 'new_follower',
      live_id: '',
      live_title: '',
      read: false,
      app_id: APP_ID,
      created_at: serverTimestamp()
    }).catch(() => {});
    return true;
  }

  async function unfollowUser(targetUid) {
    if (!currentUser) throw new Error('Sign in first.');
    const followId = currentUser.uid + '_' + String(targetUid);
    await deleteDoc(doc(db, 'follows', followId));
    return true;
  }

  function subscribeFollowing(cb) {
    if (!currentUser) {
      if (typeof cb === 'function') cb([]);
      return () => {};
    }
    const q = query(collection(db, 'follows'), where('follower_uid', '==', currentUser.uid), limit(100));
    return onSnapshot(q, (snap) => {
      const list = [];
      snap.forEach((d) => list.push(Object.assign({ id: d.id }, d.data())));
      if (typeof cb === 'function') cb(list);
    }, () => { if (typeof cb === 'function') cb([]); });
  }

  function subscribeFollowers(targetUid, cb) {
    if (!targetUid) {
      if (typeof cb === 'function') cb([]);
      return () => {};
    }
    const q = query(collection(db, 'follows'), where('target_uid', '==', String(targetUid)), limit(100));
    return onSnapshot(q, (snap) => {
      const list = [];
      snap.forEach((d) => list.push(Object.assign({ id: d.id }, d.data())));
      if (typeof cb === 'function') cb(list);
    }, () => { if (typeof cb === 'function') cb([]); });
  }

  async function notifyFollowersLive(liveId, liveTitle) {
    if (!currentUser) return;
    const snap = await getDocs(query(collection(db, 'follows'), where('target_uid', '==', currentUser.uid), limit(50)));
    const me = mySocialProfile || { name: safeDisplayName(currentUser), username: '', photo_url: currentUser.photoURL || '' };
    const tasks = [];
    snap.forEach((d) => {
      const f = d.data() || {};
      if (!f.follower_uid || f.follower_uid === currentUser.uid) return;
      tasks.push(
        addDoc(collection(db, 'socialNotifications'), {
          target_uid: String(f.follower_uid),
          from_uid: currentUser.uid,
          from_name: String(me.name || safeDisplayName(currentUser)).slice(0, 80),
          from_username: String(me.username || '').slice(0, 30),
          from_photo: safeUrl(me.photo_url || currentUser.photoURL || ''),
          type: 'live_started',
          live_id: String(liveId).slice(0, 128),
          live_title: String(liveTitle || 'Live Stream').slice(0, 140),
          read: false,
          app_id: APP_ID,
          created_at: serverTimestamp()
        }).catch(() => {})
      );
    });
    await Promise.all(tasks);
  }

  function subscribeNotifications(cb) {
    if (!currentUser) {
      if (typeof cb === 'function') cb([]);
      return () => {};
    }
    const q = query(collection(db, 'socialNotifications'), where('target_uid', '==', currentUser.uid), limit(40));
    return onSnapshot(q, (snap) => {
      const list = [];
      snap.forEach((d) => list.push(Object.assign({ id: d.id }, d.data())));
      list.sort((a, b) => timestampMs(b.created_at) - timestampMs(a.created_at));
      if (typeof cb === 'function') cb(list);
    }, () => { if (typeof cb === 'function') cb([]); });
  }

  async function markNotificationRead(notifId) {
    if (!currentUser || !notifId) return;
    await updateDoc(doc(db, 'socialNotifications', String(notifId)), { read: true }).catch(() => {});
  }

  // ---------------------------------------------------------------------------
  // Trust & Sharing (WhatsApp, Facebook, TikTok, YouTube, Copy Link)
  // ---------------------------------------------------------------------------
  async function copyShareText(text) {
    const val = String(text || window.location.href);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(val);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      return true;
    } catch (_) {
      return false;
    }
  }

  function shareWhatsApp(opts) {
    const url = String((opts && opts.url) || window.location.href);
    const title = String((opts && opts.title) || APP_NAME);
    const text = String((opts && opts.text) || ('Watch live on ' + title));
    window.open('https://wa.me/?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener,noreferrer');
  }

  function shareFacebook(opts) {
    const url = String((opts && opts.url) || window.location.href);
    window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener,noreferrer');
  }

  async function shareTikTok(opts) {
    const url = String((opts && opts.url) || window.location.href);
    const text = String((opts && opts.text) || APP_NAME);
    await copyShareText(text + ' ' + url);
    window.open('https://www.tiktok.com/upload', '_blank', 'noopener,noreferrer');
    return 'Link copied — paste it into your TikTok caption or bio.';
  }

  async function shareYouTube(opts) {
    const url = String((opts && opts.url) || window.location.href);
    const text = String((opts && opts.text) || APP_NAME);
    await copyShareText(text + ' ' + url);
    window.open('https://www.youtube.com/', '_blank', 'noopener,noreferrer');
    return 'Link copied — paste it into your YouTube description or post.';
  }

  async function copyLink(url) {
    return copyShareText(url || window.location.href);
  }

  document.addEventListener('visibilitychange', () => {
    if (!currentUser || !mySocialProfile) return;
    setPresence(document.visibilityState !== 'hidden');
  });

  onAuthStateChanged(auth, (user) => {
    currentUser = user || null;
    ordersLoaded = false;
    myOrders = [];
    if (socialNotifUnsub) { try { socialNotifUnsub(); } catch (_) {} socialNotifUnsub = null; }
    if (socialFollowingUnsub) { try { socialFollowingUnsub(); } catch (_) {} socialFollowingUnsub = null; }
    notifyAuth();
    startItemsListener();
    ensureSocialProfile(currentUser).catch(() => {});
    renderCloudUI();
  });

  window.addEventListener('pagehide', () => {
    if (currentUser && mySocialProfile) setPresence(false);
  });

  window.addEventListener('beforeunload', () => {
    stopPresenceHeartbeat();
    stopItemsListener();
    if (currentUser && mySocialProfile) setPresence(false);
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
    listActiveLives,
    subscribeLiveDoc,
    subscribeLiveComments,
    sendLiveComment,
    sendLiveHeart,
    inviteCohost,
    acceptCohostInvite,
    declineCohostInvite,
    endCohost: () => cleanupCohostSession(true),
    subscribeCohost
  };

  window.RAMBU_SOCIAL = {
    ready: true,
    getProfile: () => mySocialProfile,
    onProfile: (fn) => {
      profileListeners.add(fn);
      try { fn(mySocialProfile); } catch (_) {}
      return () => profileListeners.delete(fn);
    },
    normalizeUsername,
    saveProfile: saveSocialProfile,
    ensureProfile: () => ensureSocialProfile(currentUser),
    subscribeOnlineUsers,
    searchPeople,
    followUser,
    unfollowUser,
    subscribeFollowing,
    subscribeFollowers,
    subscribeNotifications,
    markNotificationRead,
    isRecentlyOnline
  };

  window.RAMBU_SHARE = {
    ready: true,
    shareWhatsApp,
    shareFacebook,
    shareTikTok,
    shareYouTube,
    copyLink
  };

  window.RAMBU_FIREBASE = {
    ready: true,
    appId: APP_ID,
    kind: ITEM_KIND,
    projectId: FIREBASE_CONFIG.projectId,
    databaseId: FIRESTORE_DB_ID,
    hasStorage: HAS_STORAGE,
    getUser: () => currentUser,
    getIdToken: () => (currentUser && typeof currentUser.getIdToken === 'function' ? currentUser.getIdToken() : Promise.resolve('')),
    getItems: () => items.slice(),
    signInWithGoogle: signInWithGoogleFn,
    signUpWithEmail: signUpWithEmailFn,
    signInWithEmail: signInWithEmailFn,
    signOut: async () => {
      if (currentUser && mySocialProfile) await setPresence(false);
      stopPresenceHeartbeat();
      return signOut(auth);
    },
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

  return injectPwaAndGpsRuntime(html, {
    appName: options.appName,
    prompt: options.prompt,
  });
}
