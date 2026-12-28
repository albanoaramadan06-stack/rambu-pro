import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import type {
  ChatMessageRecord,
  GeminiModelId,
  ProjectRecord,
  ProjectVersionRecord,
  UserProfile,
} from '../types';
import { generateSlug } from '../utils/slug';

/* -------------------------------------------------------------------------- */
/* Helpers & Payload Constraints (Synced with firebase-blueprint.json)        */
/* -------------------------------------------------------------------------- */

const MAX_NAME_LEN = 80;
const MAX_EMAIL_LEN = 254;
const MAX_PROMPT_LEN = 20000;
const MAX_HTML_LEN = 500000;
const MAX_CONTENT_LEN = 20000;
const MAX_SLUG_LEN = 100;

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

function clampString(value: unknown, max: number): string {
  return String(value ?? '').slice(0, max);
}

function sanitizeDisplayName(value: unknown, fallback = 'Builder'): string {
  const trimmed = clampString(value, MAX_NAME_LEN).trim();
  return trimmed || fallback;
}

function sanitizeSlug(raw: string): string {
  const cleaned = generateSlug(raw, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LEN);
  return cleaned || `app-${Date.now().toString(36)}`;
}

function normalizeModel(val: unknown): GeminiModelId {
  return val === 'gemini-2.5-flash' ? 'gemini-2.5-flash' : 'gemini-2.5-pro';
}

function extractReadableError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return 'Firestore daily free quota exceeded. Quota resets tomorrow at midnight Pacific.';
      }
      return parsed.error;
    }
  } catch {
    // plain message
  }
  if (raw.toLowerCase().includes('quota exceeded')) {
    return 'Firestore daily free quota exceeded. Quota resets tomorrow at midnight Pacific.';
  }
  return raw || fallback;
}

function requireUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

/* -------------------------------------------------------------------------- */
/* Auth API (Firebase Google Sign-In)                                         */
/* -------------------------------------------------------------------------- */

export function subscribeToAuth(
  onReady: (profile: UserProfile | null) => void
): () => void {
  return onAuthStateChanged(auth, async (firebaseUser) => {
    if (!firebaseUser) {
      onReady(null);
      return;
    }
    try {
      const profile = await ensureProfile(firebaseUser);
      onReady(profile);
    } catch (err) {
      console.error('Failed to load profile after auth state change:', err);
      onReady(null);
    }
  });
}

export async function getCurrentSession(): Promise<UserProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return await ensureProfile(user);
}

export async function signInWithGoogle(): Promise<{ profile?: UserProfile; error?: string }> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    const profile = await ensureProfile(credential.user);
    return { profile };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { error: 'Sign-in window was closed before completing.' };
    }
    if (code === 'auth/popup-blocked') {
      return { error: 'Your browser blocked the sign-in popup. Please allow popups and try again.' };
    }
    return { error: extractReadableError(err, 'Could not sign in with Google.') };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/* -------------------------------------------------------------------------- */
/* Profiles API (/profiles/{userId})                                          */
/* -------------------------------------------------------------------------- */

async function ensureProfile(user: User): Promise<UserProfile> {
  const path = `profiles/${user.uid}`;
  const ref = doc(db, 'profiles', user.uid);
  const email = clampString(user.email || '', MAX_EMAIL_LEN).trim();
  const fallbackName = sanitizeDisplayName(
    user.displayName || email.split('@')[0] || 'Builder'
  );

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: user.uid,
        email: clampString(data.email || email, MAX_EMAIL_LEN),
        full_name: sanitizeDisplayName(data.full_name, fallbackName),
        default_model: normalizeModel(data.default_model),
        created_at: toIsoString(data.created_at),
        updated_at: toIsoString(data.updated_at),
      };
    }

    await setDoc(ref, {
      user_id: user.uid,
      email,
      full_name: fallbackName,
      default_model: 'gemini-2.5-pro',
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    const nowIso = new Date().toISOString();
    return {
      id: user.uid,
      email,
      full_name: fallbackName,
      default_model: 'gemini-2.5-pro',
      created_at: nowIso,
      updated_at: nowIso,
    };
  } catch (err) {
    const errStr = err instanceof Error ? err.message : String(err);
    if (
      errStr.toLowerCase().includes('offline') ||
      errStr.toLowerCase().includes('unavailable') ||
      errStr.toLowerCase().includes('deadline exceeded') ||
      errStr.toLowerCase().includes('network')
    ) {
      console.warn('Firestore offline during ensureProfile, using local profile fallback:', errStr);
      const nowIso = new Date().toISOString();
      return {
        id: user.uid,
        email,
        full_name: fallbackName,
        default_model: 'gemini-2.5-pro',
        created_at: nowIso,
        updated_at: nowIso,
      };
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  userId: string,
  updates: { full_name: string; default_model: GeminiModelId }
): Promise<{ profile?: UserProfile; error?: string }> {
  const uid = requireUid();
  if (!uid || uid !== userId) {
    return { error: 'You must be signed in to update your profile.' };
  }

  const cleanName = sanitizeDisplayName(updates.full_name, '');
  if (!cleanName) {
    return { error: 'Display name cannot be empty.' };
  }
  const cleanModel = normalizeModel(updates.default_model);
  const path = `profiles/${userId}`;

  try {
    const ref = doc(db, 'profiles', userId);
    await updateDoc(ref, {
      full_name: cleanName,
      default_model: cleanModel,
      updated_at: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    const data = snap.data();
    return {
      profile: {
        id: userId,
        email: clampString(data?.email ?? auth.currentUser?.email ?? '', MAX_EMAIL_LEN),
        full_name: cleanName,
        default_model: cleanModel,
        created_at: toIsoString(data?.created_at),
        updated_at: toIsoString(data?.updated_at),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not update profile.') };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Projects API (/projects/{projectId})                                       */
/* -------------------------------------------------------------------------- */

function mapProjectDoc(id: string, data: Record<string, unknown>): ProjectRecord {
  return {
    id,
    user_id: String(data.user_id ?? ''),
    name: sanitizeDisplayName(data.name, 'Untitled App'),
    prompt: clampString(data.prompt ?? '', MAX_PROMPT_LEN),
    code_html: clampString(data.code_html ?? '', MAX_HTML_LEN),
    is_published: Boolean(data.is_published),
    slug: typeof data.slug === 'string' && data.slug.trim() ? data.slug.trim() : null,
    created_at: toIsoString(data.created_at),
    updated_at: toIsoString(data.updated_at),
  };
}

export async function listProjects(
  userId: string
): Promise<{ projects: ProjectRecord[]; error?: string }> {
  const uid = requireUid();
  if (!uid || uid !== userId) {
    return { projects: [] };
  }

  const path = 'projects';
  try {
    const q = query(
      collection(db, path),
      where('user_id', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const projects = snap.docs
      .map((d) => mapProjectDoc(d.id, d.data()))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
    return { projects };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      return { projects: [], error: extractReadableError(wrapped, 'Could not load projects.') };
    }
  }
}

export async function getPublishedProjectBySlug(
  slug: string
): Promise<{ project: ProjectRecord | null; error?: string }> {
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) return { project: null };

  const path = `published_apps/${cleanSlug}`;
  try {
    const snap = await getDoc(doc(db, 'published_apps', cleanSlug));
    if (!snap.exists()) {
      return { project: null };
    }
    const data = snap.data();
    return {
      project: {
        id: String(data.project_id ?? snap.id),
        user_id: String(data.user_id ?? ''),
        name: sanitizeDisplayName(data.name, 'Published App'),
        prompt: '',
        code_html: clampString(data.code_html ?? '', MAX_HTML_LEN),
        is_published: true,
        slug: cleanSlug,
        created_at: toIsoString(data.published_at),
        updated_at: toIsoString(data.updated_at),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, path);
    } catch (wrapped) {
      return { project: null, error: extractReadableError(wrapped, 'Could not load published app.') };
    }
  }
}

export async function createProject(input: {
  userId: string;
  name: string;
  prompt?: string;
  code_html?: string;
}): Promise<{ project?: ProjectRecord; error?: string }> {
  const uid = requireUid();
  if (!uid || uid !== input.userId) {
    return { error: 'You must be signed in to create a project.' };
  }

  const projectRef = doc(collection(db, 'projects'));
  const path = `projects/${projectRef.id}`;
  const cleanName = sanitizeDisplayName(input.name, 'Untitled App');
  const cleanPrompt = clampString((input.prompt ?? '').trim(), MAX_PROMPT_LEN);
  const cleanHtml = clampString(input.code_html ?? '', MAX_HTML_LEN);

  try {
    await setDoc(projectRef, {
      user_id: uid,
      name: cleanName,
      prompt: cleanPrompt,
      code_html: cleanHtml,
      is_published: false,
      slug: null,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      project: {
        id: projectRef.id,
        user_id: uid,
        name: cleanName,
        prompt: cleanPrompt,
        code_html: cleanHtml,
        is_published: false,
        slug: null,
        created_at: nowIso,
        updated_at: nowIso,
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, path);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not create project.') };
    }
  }
}

export async function updateProject(
  projectId: string,
  updates: Partial<Pick<ProjectRecord, 'name' | 'prompt' | 'code_html' | 'is_published' | 'slug'>>
): Promise<{ project?: ProjectRecord; error?: string }> {
  const uid = requireUid();
  if (!uid) return { error: 'You must be signed in to update a project.' };

  const path = `projects/${projectId}`;
  const ref = doc(db, 'projects', projectId);

  try {
    const payload: Record<string, unknown> = {
      updated_at: serverTimestamp(),
    };
    if (updates.name !== undefined) {
      payload.name = sanitizeDisplayName(updates.name, 'Untitled App');
    }
    if (updates.prompt !== undefined) {
      payload.prompt = clampString(updates.prompt, MAX_PROMPT_LEN);
    }
    if (updates.code_html !== undefined) {
      payload.code_html = clampString(updates.code_html, MAX_HTML_LEN);
    }
    if (updates.is_published !== undefined) {
      payload.is_published = Boolean(updates.is_published);
    }
    if (updates.slug !== undefined) {
      payload.slug = updates.slug ? sanitizeSlug(updates.slug) : null;
    }

    await updateDoc(ref, payload);
    const snap = await getDoc(ref);
    if (!snap.exists()) return { error: 'Project not found.' };
    const updated = mapProjectDoc(snap.id, snap.data());

    // Keep public snapshot synchronized if project is already published
    if (
      updated.is_published &&
      updated.slug &&
      updated.code_html.trim().length > 0 &&
      (updates.name !== undefined || updates.code_html !== undefined)
    ) {
      const pubRef = doc(db, 'published_apps', updated.slug);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && pubSnap.data().user_id === uid) {
        await updateDoc(pubRef, {
          name: updated.name,
          code_html: updated.code_html,
          updated_at: serverTimestamp(),
        });
      }
    }

    return { project: updated };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not update project.') };
    }
  }
}

export async function duplicateProject(
  source: ProjectRecord
): Promise<{ project?: ProjectRecord; error?: string }> {
  const created = await createProject({
    userId: source.user_id,
    name: `${source.name} Copy`.slice(0, MAX_NAME_LEN),
    prompt: source.prompt,
    code_html: source.code_html,
  });
  if (created.error || !created.project) return created;

  if (source.code_html.trim()) {
    await createProjectVersion({
      project_id: created.project.id,
      code_html: source.code_html,
      prompt: source.prompt || 'Duplicated snapshot',
    });
  }
  return created;
}

export async function deleteProject(projectId: string): Promise<{ error?: string }> {
  const uid = requireUid();
  if (!uid) return { error: 'You must be signed in to delete a project.' };

  const projectPath = `projects/${projectId}`;
  const projectRef = doc(db, 'projects', projectId);

  try {
    const projectSnap = await getDoc(projectRef);
    const projectData = projectSnap.exists() ? projectSnap.data() : null;
    const slug = typeof projectData?.slug === 'string' ? projectData.slug.trim() : '';

    // Delete bounded subcollections first while parent project doc still exists for rules gate
    const [versionsSnap, messagesSnap] = await Promise.all([
      getDocs(query(collection(db, `projects/${projectId}/versions`), where('user_id', '==', uid), limit(100))),
      getDocs(query(collection(db, `projects/${projectId}/messages`), where('user_id', '==', uid), limit(100))),
    ]);

    const refsToDelete = [
      ...versionsSnap.docs.map((d) => d.ref),
      ...messagesSnap.docs.map((d) => d.ref),
    ];

    // Commit subcollection deletes in batches of 400
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    const finalBatch = writeBatch(db);
    if (slug) {
      finalBatch.delete(doc(db, 'published_apps', slug));
    }
    finalBatch.delete(projectRef);
    await finalBatch.commit();
    return {};
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, projectPath);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not delete project.') };
    }
  }
}

async function pickAvailableSlug(baseName: string, currentProjectId: string): Promise<string> {
  const base = sanitizeSlug(baseName);
  for (let i = 0; i < 8; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`.slice(0, MAX_SLUG_LEN);
    const snap = await getDoc(doc(db, 'published_apps', candidate));
    if (!snap.exists() || snap.data().project_id === currentProjectId) {
      return candidate;
    }
  }
  return `${base.slice(0, 88)}-${Date.now().toString(36)}`;
}

export async function publishProject(
  project: ProjectRecord
): Promise<{ project?: ProjectRecord; error?: string }> {
  const uid = requireUid();
  if (!uid || uid !== project.user_id) {
    return { error: 'You must be signed in to publish this project.' };
  }
  const cleanHtml = clampString(project.code_html, MAX_HTML_LEN);
  if (!cleanHtml.trim()) {
    return { error: 'Generate an app before publishing.' };
  }

  const projectRef = doc(db, 'projects', project.id);
  const path = `projects/${project.id}`;

  try {
    const slug = project.slug?.trim()
      ? sanitizeSlug(project.slug)
      : await pickAvailableSlug(project.name, project.id);

    const pubRef = doc(db, 'published_apps', slug);
    const existingPub = await getDoc(pubRef);
    const batch = writeBatch(db);

    if (existingPub.exists() && existingPub.data().user_id === uid) {
      batch.update(pubRef, {
        name: sanitizeDisplayName(project.name, 'Published App'),
        code_html: cleanHtml,
        updated_at: serverTimestamp(),
      });
    } else {
      batch.set(pubRef, {
        project_id: project.id,
        user_id: uid,
        slug,
        name: sanitizeDisplayName(project.name, 'Published App'),
        code_html: cleanHtml,
        published_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }

    batch.update(projectRef, {
      is_published: true,
      slug,
      updated_at: serverTimestamp(),
    });

    await batch.commit();
    return {
      project: {
        ...project,
        is_published: true,
        slug,
        updated_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not publish project.') };
    }
  }
}

export async function unpublishProject(
  projectId: string
): Promise<{ project?: ProjectRecord; error?: string }> {
  const uid = requireUid();
  if (!uid) return { error: 'You must be signed in to unpublish.' };

  const projectRef = doc(db, 'projects', projectId);
  const path = `projects/${projectId}`;

  try {
    const snap = await getDoc(projectRef);
    if (!snap.exists()) return { error: 'Project not found.' };
    const current = mapProjectDoc(snap.id, snap.data());

    const batch = writeBatch(db);
    if (current.slug) {
      batch.delete(doc(db, 'published_apps', current.slug));
    }
    batch.update(projectRef, {
      is_published: false,
      updated_at: serverTimestamp(),
    });
    await batch.commit();

    return {
      project: {
        ...current,
        is_published: false,
        updated_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not unpublish project.') };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Versions API (/projects/{projectId}/versions/{versionId})                  */
/* -------------------------------------------------------------------------- */

export async function listProjectVersions(
  projectId: string
): Promise<{ versions: ProjectVersionRecord[]; error?: string }> {
  const uid = requireUid();
  if (!uid) return { versions: [] };

  const path = `projects/${projectId}/versions`;
  try {
    const q = query(
      collection(db, path),
      where('user_id', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const versions: ProjectVersionRecord[] = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          project_id: String(data.project_id ?? projectId),
          code_html: clampString(data.code_html ?? '', MAX_HTML_LEN),
          prompt: clampString(data.prompt ?? '', MAX_PROMPT_LEN),
          created_at: toIsoString(data.created_at),
        };
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return { versions };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      return { versions: [], error: extractReadableError(wrapped, 'Could not load versions.') };
    }
  }
}

export async function createProjectVersion(input: {
  project_id: string;
  code_html: string;
  prompt: string;
}): Promise<{ version?: ProjectVersionRecord; error?: string }> {
  const uid = requireUid();
  if (!uid) return { error: 'You must be signed in to save a version.' };

  const colPath = `projects/${input.project_id}/versions`;
  const ref = doc(collection(db, colPath));
  const cleanHtml = clampString(input.code_html, MAX_HTML_LEN);
  const cleanPrompt = clampString(input.prompt, MAX_PROMPT_LEN);

  try {
    await setDoc(ref, {
      project_id: input.project_id,
      user_id: uid,
      prompt: cleanPrompt,
      code_html: cleanHtml,
      created_at: serverTimestamp(),
    });
    return {
      version: {
        id: ref.id,
        project_id: input.project_id,
        code_html: cleanHtml,
        prompt: cleanPrompt,
        created_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, `${colPath}/${ref.id}`);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not save version backup.') };
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Chat Messages API (/projects/{projectId}/messages/{messageId})             */
/* -------------------------------------------------------------------------- */

export async function listChatMessages(
  projectId: string
): Promise<{ messages: ChatMessageRecord[]; error?: string }> {
  const uid = requireUid();
  if (!uid) return { messages: [] };

  const path = `projects/${projectId}/messages`;
  try {
    const q = query(
      collection(db, path),
      where('user_id', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const messages: ChatMessageRecord[] = snap.docs
      .map((d) => {
        const data = d.data();
        const role =
          data.role === 'user' || data.role === 'assistant' || data.role === 'system'
            ? data.role
            : 'assistant';
        return {
          id: d.id,
          project_id: String(data.project_id ?? projectId),
          role,
          content: clampString(data.content ?? '', MAX_CONTENT_LEN),
          created_at: toIsoString(data.created_at),
        };
      })
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    return { messages };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch (wrapped) {
      return { messages: [], error: extractReadableError(wrapped, 'Could not load chat history.') };
    }
  }
}

export async function addChatMessage(input: {
  project_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
}): Promise<{ message?: ChatMessageRecord; error?: string }> {
  const uid = requireUid();
  if (!uid) return { error: 'You must be signed in to send messages.' };

  const colPath = `projects/${input.project_id}/messages`;
  const ref = doc(collection(db, colPath));
  const cleanContent = clampString(input.content.trim(), MAX_CONTENT_LEN);
  if (!cleanContent) return { error: 'Message content cannot be empty.' };

  try {
    await setDoc(ref, {
      project_id: input.project_id,
      user_id: uid,
      role: input.role,
      content: cleanContent,
      created_at: serverTimestamp(),
    });
    return {
      message: {
        id: ref.id,
        project_id: input.project_id,
        role: input.role,
        content: cleanContent,
        created_at: new Date().toISOString(),
      },
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.CREATE, `${colPath}/${ref.id}`);
    } catch (wrapped) {
      return { error: extractReadableError(wrapped, 'Could not save message.') };
    }
  }
}
