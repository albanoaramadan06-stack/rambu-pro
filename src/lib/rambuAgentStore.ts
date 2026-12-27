import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_AGENT_PREFERENCES,
  clampAgentJson,
  safeParseAgentArray,
  type AgentAction,
  type AgentChatMessage,
  type AgentPreferences,
  type AgentSource,
  type AgentTone,
} from '../utils/rambuAgent';

const MAX_CONTENT_LEN = 12000;
const MAX_ACTIONS_JSON_LEN = 16000;
const MAX_SOURCES_JSON_LEN = 8000;
const MAX_LANG_LEN = 60;
const MAX_NOTES_LEN = 1000;
const PREF_DOC_ID = 'default';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function normalizeTone(val: unknown): AgentTone {
  if (val === 'normal' || val === 'technical') return val;
  return 'simple';
}

export async function loadAgentMemory(userId: string): Promise<{
  messages: AgentChatMessage[];
  preferences: AgentPreferences;
}> {
  const messagesPath = `users/${userId}/ai_messages`;
  const prefPath = `users/${userId}/ai_preferences/${PREF_DOC_ID}`;
  let messages: AgentChatMessage[] = [];
  let preferences: AgentPreferences = { ...DEFAULT_AGENT_PREFERENCES };

  try {
    const q = query(
      collection(db, 'users', userId, 'ai_messages'),
      orderBy('created_at', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    messages = snap.docs
      .map((d) => {
        const data = d.data();
        const role: 'user' | 'assistant' = data.role === 'user' ? 'user' : 'assistant';
        return {
          id: d.id,
          role,
          content: String(data.content ?? ''),
          actions: safeParseAgentArray<AgentAction>(data.actions_json),
          sources: safeParseAgentArray<AgentSource>(data.sources_json),
          created_at: toIso(data.created_at),
        };
      })
      .reverse();
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, messagesPath);
    } catch (wrapped) {
      console.warn('[RAMBU AI] Could not load chat history:', wrapped);
    }
  }

  try {
    const prefSnap = await getDoc(doc(db, 'users', userId, 'ai_preferences', PREF_DOC_ID));
    if (prefSnap.exists()) {
      const data = prefSnap.data();
      preferences = {
        preferred_language: String(data.preferred_language ?? '').slice(0, MAX_LANG_LEN),
        tone: normalizeTone(data.tone),
        notes: String(data.notes ?? '').slice(0, MAX_NOTES_LEN),
        updated_at: toIso(data.updated_at),
      };
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, prefPath);
    } catch (wrapped) {
      console.warn('[RAMBU AI] Could not load preferences:', wrapped);
    }
  }

  return { messages, preferences };
}

export async function saveAgentMessage(
  userId: string,
  msg: Omit<AgentChatMessage, 'id' | 'created_at'>
): Promise<AgentChatMessage> {
  const path = `users/${userId}/ai_messages`;
  const cleanContent = (String(msg.content ?? '').trim() || '...').slice(0, MAX_CONTENT_LEN);
  const actionsJson = clampAgentJson(msg.actions ?? [], MAX_ACTIONS_JSON_LEN);
  const sourcesJson = clampAgentJson(msg.sources ?? [], MAX_SOURCES_JSON_LEN);

  try {
    const ref = await addDoc(collection(db, 'users', userId, 'ai_messages'), {
      user_id: userId,
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: cleanContent,
      actions_json: actionsJson,
      sources_json: sourcesJson,
      created_at: serverTimestamp(),
    });
    return {
      id: ref.id,
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: cleanContent,
      actions: msg.actions ?? [],
      sources: msg.sources ?? [],
      created_at: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateAgentMessageActions(
  userId: string,
  messageId: string,
  actions: AgentAction[]
): Promise<void> {
  if (!messageId || messageId.startsWith('local-')) return;
  const path = `users/${userId}/ai_messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'ai_messages', messageId), {
      actions_json: clampAgentJson(actions, MAX_ACTIONS_JSON_LEN),
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } catch (wrapped) {
      console.warn('[RAMBU AI] Could not update action status:', wrapped);
    }
  }
}

export async function saveAgentPreferences(
  userId: string,
  prefs: AgentPreferences
): Promise<AgentPreferences> {
  const path = `users/${userId}/ai_preferences/${PREF_DOC_ID}`;
  const clean: AgentPreferences = {
    preferred_language: String(prefs.preferred_language ?? '').trim().slice(0, MAX_LANG_LEN),
    tone: normalizeTone(prefs.tone),
    notes: String(prefs.notes ?? '').trim().slice(0, MAX_NOTES_LEN),
    updated_at: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'ai_preferences', PREF_DOC_ID), {
      user_id: userId,
      preferred_language: clean.preferred_language,
      tone: clean.tone,
      notes: clean.notes,
      updated_at: serverTimestamp(),
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function clearAgentHistory(userId: string): Promise<void> {
  const path = `users/${userId}/ai_messages`;
  try {
    const q = query(collection(db, 'users', userId, 'ai_messages'), limit(100));
    const snap = await getDocs(q);
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
