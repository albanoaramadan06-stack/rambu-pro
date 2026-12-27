import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppRoute,
  ProjectRecord,
  UserBillingRecord,
  UserProfile,
} from '../types';
import {
  createProject,
  createProjectVersion,
  deleteProject,
  publishProject,
  unpublishProject,
  updateProject,
} from '../lib/repository';
import { generateAppHtml } from '../lib/generator';
import {
  adminApprovePaymentRequest,
  adminListPaymentRequests,
  adminRejectPaymentRequest,
  recordGenerationUsage,
} from '../lib/billing';
import {
  clearAgentHistory,
  loadAgentMemory,
  saveAgentMessage,
  saveAgentPreferences,
  updateAgentMessageActions,
} from '../lib/rambuAgentStore';
import {
  FREE_DAILY_LIMIT,
  canGenerateApp,
  getRemainingFreeGenerations,
  isAdminEmail,
  isProActive,
} from '../utils/billing';
import { analyzeProjectReadiness } from '../utils/projectStatus';
import { generateSlug } from '../utils/slug';
import { countCodeLines } from '../utils/html';
import { downloadApkReadyPwaZip } from '../utils/pwaPackager';
import {
  DEFAULT_AGENT_PREFERENCES,
  formatAgentContextSummary,
  normalizeIncomingAction,
  sanitizeHttpUrl,
  type AgentAction,
  type AgentChatMessage,
  type AgentPreferences,
  type AgentSource,
  type AgentTone,
} from '../utils/rambuAgent';
import firebaseConfig from '../../firebase-applet-config.json';

interface RambuAgentWidgetProps {
  profile: UserProfile;
  billing: UserBillingRecord | null;
  route: AppRoute;
  projects: ProjectRecord[];
  activeProject: ProjectRecord | null;
  lastError: string | null;
  onNavigate: (route: AppRoute) => void;
  onProjectCreated: (project: ProjectRecord) => void;
  onProjectUpdated: (project: ProjectRecord) => void;
  onProjectDeleted: (projectId: string) => void;
  onBillingUpdated: (billing: UserBillingRecord) => void;
  onOpenUpgrade: () => void;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function RambuAgentWidget({
  profile,
  billing,
  route,
  projects,
  activeProject,
  lastError,
  onNavigate,
  onProjectCreated,
  onProjectUpdated,
  onProjectDeleted,
  onBillingUpdated,
  onOpenUpgrade,
  onToast,
}: RambuAgentWidgetProps) {
  const [open, setOpen] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [prefs, setPrefs] = useState<AgentPreferences>({ ...DEFAULT_AGENT_PREFERENCES });
  const [prefDraft, setPrefDraft] = useState<AgentPreferences>({ ...DEFAULT_AGENT_PREFERENCES });
  const [loadingMemory, setLoadingMemory] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const loadedUserRef = useRef<string | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const readiness = useMemo(
    () =>
      analyzeProjectReadiness(
        activeProject ?? { code_html: '', is_published: false, slug: null },
        firebaseConfig
      ),
    [activeProject?.code_html, activeProject?.is_published, activeProject?.slug]
  );

  // Load per-user saved RAMBU AI chat history & preferences from Firestore
  useEffect(() => {
    if (!profile.id || loadedUserRef.current === profile.id) return;
    loadedUserRef.current = profile.id;
    let cancelled = false;
    setLoadingMemory(true);
    loadAgentMemory(profile.id)
      .then((mem) => {
        if (cancelled) return;
        setMessages(mem.messages);
        setPrefs(mem.preferences);
        setPrefDraft(mem.preferences);
      })
      .finally(() => {
        if (!cancelled) setLoadingMemory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id]);

  // Reset memory when user switches or logs out
  useEffect(() => {
    if (loadedUserRef.current && loadedUserRef.current !== profile.id) {
      loadedUserRef.current = null;
      setMessages([]);
      setPrefs({ ...DEFAULT_AGENT_PREFERENCES });
    }
  }, [profile.id]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [open, messages.length, sending]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const patchAction = useCallback(
    async (messageId: string, actionId: string, patch: Partial<AgentAction>) => {
      let nextActions: AgentAction[] = [];
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const updated = m.actions.map((a) => (a.id === actionId ? { ...a, ...patch } : a));
          nextActions = updated;
          return { ...m, actions: updated };
        })
      );
      if (nextActions.length > 0) {
        await updateAgentMessageActions(profile.id, messageId, nextActions);
      }
    },
    [profile.id]
  );

  const findTargetProject = useCallback(
    (projectId?: string): ProjectRecord | null => {
      if (projectId) {
        const hit = projects.find((p) => p.id === projectId);
        if (hit) return hit;
      }
      return activeProject;
    },
    [projects, activeProject]
  );

  const downloadProjectHtmlFile = useCallback(
    (target: ProjectRecord) => {
      const baseName = generateSlug(target.name, '') || 'rambu-app';
      const fileName = `${baseName}.html`;
      const blob = new Blob([target.code_html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return fileName;
    },
    []
  );

  const executeAction = useCallback(
    async (messageId: string, action: AgentAction) => {
      await patchAction(messageId, action.id, {
        status: 'running',
        error: undefined,
        result: undefined,
        retryable: false,
      });

      const a = action.args;
      try {
        switch (action.type) {
          case 'create_project': {
            const name = String(a.name ?? '').trim() || 'New App';
            const promptText = String(a.prompt ?? '').trim() || name;
            const generateNow = a.generateNow !== false;
            const created = await createProject({
              userId: profile.id,
              name: name.slice(0, 80),
              prompt: promptText.slice(0, 20000),
            });
            if (created.error || !created.project) {
              throw new Error(created.error || 'Could not create project in Firestore.');
            }
            let finalProj = created.project;
            onProjectCreated(finalProj);
            onNavigate({ page: 'builder', projectId: finalProj.id });

            if (generateNow) {
              if (!canGenerateApp(billing)) {
                onOpenUpgrade();
                await patchAction(messageId, action.id, {
                  status: 'done',
                  result: `Created "${finalProj.name}". Daily free limit (${FREE_DAILY_LIMIT}/${FREE_DAILY_LIMIT}) reached — upgrade to Pro to generate its code.`,
                });
                return;
              }
              const gen = await generateAppHtml({
                prompt: promptText,
                model: profile.default_model,
                appId: finalProj.id,
                appName: finalProj.name,
              });
              await createProjectVersion({
                project_id: finalProj.id,
                code_html: gen.html,
                prompt: promptText,
              });
              const upd = await updateProject(finalProj.id, {
                prompt: promptText,
                code_html: gen.html,
              });
              if (upd.error || !upd.project) {
                throw new Error(upd.error || 'Failed to save generated app code.');
              }
              finalProj = upd.project;
              onProjectUpdated(finalProj);
              recordGenerationUsage(profile.id, profile.email, billing)
                .then(onBillingUpdated)
                .catch(() => {});
              await patchAction(messageId, action.id, {
                status: 'done',
                result: `Created & built "${finalProj.name}" (${countCodeLines(gen.html)} lines). Opened in Builder.`,
              });
            } else {
              await patchAction(messageId, action.id, {
                status: 'done',
                result: `Created "${finalProj.name}" and opened it in Builder.`,
              });
            }
            onToast(`Created "${finalProj.name}".`, 'success');
            return;
          }

          case 'edit_current_app':
          case 'regenerate_current_app':
          case 'fix_error': {
            if (!activeProject) {
              throw new Error('No project is open. Open a project first or ask me to create one.');
            }
            if (!canGenerateApp(billing)) {
              onOpenUpgrade();
              throw new Error(
                `Daily free limit (${FREE_DAILY_LIMIT}/${FREE_DAILY_LIMIT}) reached. Upgrade to Pro for unlimited generations.`
              );
            }
            const nextPrompt =
              action.type === 'edit_current_app'
                ? String(a.instruction ?? '').trim()
                : action.type === 'fix_error'
                  ? `Fix this error while keeping all working features intact: ${String(
                      a.errorDescription ?? ''
                    )}. Fix instructions: ${String(a.fixInstruction ?? '')}`
                  : String(a.prompt ?? activeProject.prompt ?? '').trim();

            if (!nextPrompt) {
              throw new Error('Missing prompt or edit instruction.');
            }

            const gen = await generateAppHtml({
              prompt: nextPrompt,
              model: profile.default_model,
              currentHtml: action.type === 'regenerate_current_app' ? '' : activeProject.code_html,
              appId: activeProject.id,
              appName: activeProject.name,
            });
            await createProjectVersion({
              project_id: activeProject.id,
              code_html: gen.html,
              prompt: nextPrompt,
            });
            const upd = await updateProject(activeProject.id, {
              prompt: nextPrompt,
              code_html: gen.html,
            });
            if (upd.error || !upd.project) {
              throw new Error(upd.error || 'Could not save updated app code.');
            }
            onProjectUpdated(upd.project);
            onNavigate({ page: 'builder', projectId: upd.project.id });
            recordGenerationUsage(profile.id, profile.email, billing)
              .then(onBillingUpdated)
              .catch(() => {});
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Updated "${upd.project.name}" (${countCodeLines(gen.html)} lines). Previous version is backed up.`,
            });
            onToast(`"${upd.project.name}" updated.`, 'success');
            return;
          }

          case 'publish_project': {
            const target = findTargetProject(
              typeof a.projectId === 'string' ? a.projectId : undefined
            );
            if (!target) throw new Error('No project selected to publish.');
            if (!target.code_html.trim()) {
              throw new Error(`"${target.name}" has no generated code yet. Build it first.`);
            }
            const res = await publishProject(target);
            if (res.error || !res.project) {
              throw new Error(res.error || 'Publish failed.');
            }
            onProjectUpdated(res.project);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Published live at /p/${res.project.slug}`,
            });
            onToast(`Published at /p/${res.project.slug}`, 'success');
            return;
          }

          case 'unpublish_project': {
            const target = findTargetProject(
              typeof a.projectId === 'string' ? a.projectId : undefined
            );
            if (!target) throw new Error('No project selected to unpublish.');
            const res = await unpublishProject(target.id);
            if (res.error || !res.project) {
              throw new Error(res.error || 'Unpublish failed.');
            }
            onProjectUpdated(res.project);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Unpublished "${res.project.name}".`,
            });
            onToast(`Unpublished "${res.project.name}".`, 'info');
            return;
          }

          case 'download_html': {
            const target = findTargetProject(
              typeof a.projectId === 'string' ? a.projectId : undefined
            );
            if (!target) throw new Error('No project selected to download.');
            if (!target.code_html.trim()) {
              throw new Error(`"${target.name}" has no generated HTML yet.`);
            }
            const fileName = downloadProjectHtmlFile(target);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Downloaded ${fileName}.`,
            });
            onToast(`Downloaded ${fileName}.`, 'success');
            return;
          }

          case 'download_pwa_zip': {
            const target = findTargetProject(
              typeof a.projectId === 'string' ? a.projectId : undefined
            );
            if (!target) throw new Error('No project selected to export.');
            if (!target.code_html.trim()) {
              throw new Error(`"${target.name}" has no generated code yet.`);
            }
            const fileName = await downloadApkReadyPwaZip(target, firebaseConfig);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Downloaded APK-ready package ${fileName}.`,
            });
            onToast(`Downloaded ${fileName}.`, 'success');
            return;
          }

          case 'open_project': {
            const pid = String(a.projectId ?? '').trim();
            const target = projects.find((p) => p.id === pid);
            if (!target) throw new Error('Project not found in your workspace.');
            onNavigate({ page: 'builder', projectId: target.id });
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Opened "${target.name}" in Builder.`,
            });
            return;
          }

          case 'navigate_page': {
            const page = String(a.page ?? 'dashboard');
            if (page === 'templates') onNavigate({ page: 'templates' });
            else if (page === 'settings') onNavigate({ page: 'settings' });
            else if (page === 'builder')
              onNavigate({ page: 'builder', projectId: activeProject?.id });
            else onNavigate({ page: 'dashboard' });
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Switched to ${page}.`,
            });
            return;
          }

          case 'rename_project': {
            const target = findTargetProject(
              typeof a.projectId === 'string' ? a.projectId : undefined
            );
            const newName = String(a.newName ?? '').trim().slice(0, 80);
            if (!target) throw new Error('No project selected to rename.');
            if (!newName) throw new Error('Please provide a valid new name.');
            const res = await updateProject(target.id, { name: newName });
            if (res.error || !res.project) {
              throw new Error(res.error || 'Rename failed.');
            }
            onProjectUpdated(res.project);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Renamed to "${res.project.name}".`,
            });
            onToast(`Renamed to "${res.project.name}".`, 'success');
            return;
          }

          case 'explain_code': {
            if (!activeProject || !activeProject.code_html.trim()) {
              throw new Error('No generated code in the active project to explain yet.');
            }
            const lines = countCodeLines(activeProject.code_html);
            const ready = readiness.checks
              .filter((c) => c.state === 'ready')
              .map((c) => c.label);
            const missing = readiness.checks
              .filter((c) => c.state !== 'ready')
              .map((c) => c.label);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `"${activeProject.name}" has ${lines} lines. Ready (${readiness.readyCount}/${readiness.totalCount}): ${
                ready.join(', ') || 'none'
              }.${missing.length ? ` Needs attention: ${missing.join(', ')}.` : ''}`,
            });
            return;
          }

          case 'delete_project': {
            const pid = String(a.projectId ?? '').trim();
            const target = projects.find((p) => p.id === pid);
            if (!target) throw new Error('Project not found.');
            const res = await deleteProject(target.id);
            if (res.error) throw new Error(res.error);
            onProjectDeleted(target.id);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Deleted "${target.name}".`,
            });
            onToast(`Deleted "${target.name}".`, 'info');
            return;
          }

          case 'list_payment_requests': {
            if (!isAdminEmail(profile.email)) {
              throw new Error('Only the RAMBU PRO admin can view all payment requests.');
            }
            const res = await adminListPaymentRequests();
            if (res.error) throw new Error(res.error);
            const pending = res.requests.filter((r) => r.status === 'pending');
            const summary =
              pending.length > 0
                ? pending
                    .slice(0, 6)
                    .map(
                      (r) =>
                        `${r.name} (${r.phone}, TX: ${r.transaction_id}, ID: ${r.id})`
                    )
                    .join(' | ')
                : 'No pending payment requests right now.';
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `${pending.length} pending: ${summary}`,
            });
            return;
          }

          case 'approve_payment_request': {
            if (!isAdminEmail(profile.email)) {
              throw new Error('Only the RAMBU PRO admin can approve payments.');
            }
            const requestId = String(a.requestId ?? '').trim();
            if (!requestId) throw new Error('Payment request ID is missing.');
            const note = String(a.note ?? 'Approved via RAMBU AI');
            const res = await adminApprovePaymentRequest(requestId, profile.id, note);
            if (res.error || !res.code) {
              throw new Error(res.error || 'Could not approve payment request.');
            }
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Approved! Pro code generated: ${res.code}`,
            });
            onToast(`Approved! Code: ${res.code}`, 'success');
            return;
          }

          case 'reject_payment_request': {
            if (!isAdminEmail(profile.email)) {
              throw new Error('Only the RAMBU PRO admin can reject payments.');
            }
            const requestId = String(a.requestId ?? '').trim();
            if (!requestId) throw new Error('Payment request ID is missing.');
            const note = String(a.note ?? 'Rejected via RAMBU AI');
            const res = await adminRejectPaymentRequest(requestId, note);
            if (res.error) throw new Error(res.error);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: `Rejected payment request ${requestId}.`,
            });
            onToast('Payment request rejected.', 'info');
            return;
          }

          case 'save_preference': {
            const nextPrefs: AgentPreferences = {
              preferred_language:
                typeof a.preferredLanguage === 'string'
                  ? a.preferredLanguage
                  : prefs.preferred_language,
              tone:
                a.tone === 'simple' || a.tone === 'normal' || a.tone === 'technical'
                  ? a.tone
                  : prefs.tone,
              notes: typeof a.notes === 'string' ? a.notes : prefs.notes,
            };
            const saved = await saveAgentPreferences(profile.id, nextPrefs);
            setPrefs(saved);
            setPrefDraft(saved);
            await patchAction(messageId, action.id, {
              status: 'done',
              result: 'Saved your preference.',
            });
            return;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Action failed unexpectedly.';
        await patchAction(messageId, action.id, {
          status: 'error',
          error: msg,
          retryable: true,
        });
      }
    },
    [
      activeProject,
      billing,
      downloadProjectHtmlFile,
      findTargetProject,
      onBillingUpdated,
      onNavigate,
      onOpenUpgrade,
      onProjectCreated,
      onProjectDeleted,
      onProjectUpdated,
      onToast,
      patchAction,
      prefs,
      profile.default_model,
      profile.email,
      profile.id,
      projects,
      readiness,
    ]
  );

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride ?? input).trim();
      if (!text || sending) return;
      setInput('');
      setSending(true);

      let userMsg: AgentChatMessage;
      try {
        userMsg = await saveAgentMessage(profile.id, {
          role: 'user',
          content: text,
          actions: [],
          sources: [],
        });
      } catch {
        userMsg = {
          id: `local-${Date.now()}`,
          role: 'user',
          content: text,
          actions: [],
          sources: [],
          created_at: new Date().toISOString(),
        };
      }
      setMessages((prev) => [...prev, userMsg]);

      try {
        const contextSummary = formatAgentContextSummary({
          userName: profile.full_name,
          userEmail: profile.email,
          isAdmin: isAdminEmail(profile.email),
          isPro: isProActive(billing?.proUntil),
          remainingFreeToday: getRemainingFreeGenerations(billing),
          freeDailyLimit: FREE_DAILY_LIMIT,
          proUntil: billing?.proUntil ?? null,
          currentPage: route.page,
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            is_published: p.is_published,
            slug: p.slug,
            hasCode: Boolean(p.code_html.trim()),
            codeLength: p.code_html.length,
            updated_at: p.updated_at,
          })),
          activeProject: activeProject
            ? {
                id: activeProject.id,
                name: activeProject.name,
                prompt: activeProject.prompt,
                code_html: activeProject.code_html,
                is_published: activeProject.is_published,
                slug: activeProject.slug,
              }
            : null,
          readinessChecks: readiness.checks.map((c) => ({
            id: c.id,
            label: c.label,
            state: c.state,
            detail: c.detail,
          })),
          lastError,
          preferences: prefs,
        });

        const res = await fetch('/api/agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            context: contextSummary,
            history: messages.slice(-4).map((m) => ({
              role: m.role,
              content: m.content.slice(0, 300),
            })),
          }),
        });

        const rawText = await res.text();
        let data: {
          reply?: string;
          actions?: Array<{ id?: string; type?: string; args?: Record<string, unknown> }>;
          sources?: AgentSource[];
          error?: string;
        } | null = null;

        if (rawText.trim()) {
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              data = parsed as {
                reply?: string;
                actions?: Array<{ id?: string; type?: string; args?: Record<string, unknown> }>;
                sources?: AgentSource[];
                error?: string;
              };
            }
          } catch {
            data = null;
          }
        }

        if (!res.ok) {
          if (res.status === 429) {
            throw new Error('AI limit finished today, try tomorrow.');
          }
          if (data?.error) {
            throw new Error(String(data.error));
          }
          if (res.status === 503) {
            throw new Error(
              'GEMINI_API_KEY is missing. Add GEMINI_API_KEY in Vercel Settings -> Environment Variables and redeploy.'
            );
          }
          if (!data) {
            throw new Error(
              `RAMBU AI endpoint did not return JSON (HTTP ${res.status}). Make sure /api/agent is deployed and GEMINI_API_KEY is set.`
            );
          }
          throw new Error(`RAMBU AI request failed (HTTP ${res.status}).`);
        }

        if (!data) {
          throw new Error(
            'RAMBU AI endpoint returned an invalid response instead of JSON. Check that /api/agent is deployed properly.'
          );
        }

        const currentHasCode = Boolean(activeProject?.code_html?.trim());
        const normalizedActions: AgentAction[] = Array.isArray(data.actions)
          ? data.actions
              .map((raw, idx) => normalizeIncomingAction(raw, currentHasCode, idx))
              .filter((x): x is AgentAction => Boolean(x))
          : [];

        const cleanSources: AgentSource[] = [];
        if (Array.isArray(data.sources)) {
          for (const s of data.sources) {
            const safe = sanitizeHttpUrl(String(s?.url ?? ''));
            if (safe) {
              cleanSources.push(
                s?.title ? { url: safe, title: String(s.title) } : { url: safe }
              );
            }
          }
        }

        let assistantMsg: AgentChatMessage;
        try {
          assistantMsg = await saveAgentMessage(profile.id, {
            role: 'assistant',
            content: String(data.reply || 'Done.').trim(),
            actions: normalizedActions,
            sources: cleanSources,
          });
        } catch {
          assistantMsg = {
            id: `local-${Date.now() + 1}`,
            role: 'assistant',
            content: String(data.reply || 'Done.').trim(),
            actions: normalizedActions,
            sources: cleanSources,
            created_at: new Date().toISOString(),
          };
        }

        setMessages((prev) => [...prev, assistantMsg]);

        // Auto-execute ONLY non-destructive actions; destructive/sensitive ones wait for user confirmation
        for (const act of normalizedActions) {
          if (!act.requiresConfirmation) {
            void executeAction(assistantMsg.id, act);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'RAMBU AI could not respond.';
        const lower = msg.toLowerCase();
        const isQuota =
          lower.includes('429') ||
          lower.includes('quota') ||
          lower.includes('resource_exhausted') ||
          lower.includes('ai limit finished today');
        const isMissingKey = lower.includes('gemini_api_key');
        const errMsg: AgentChatMessage = {
          id: `local-err-${Date.now()}`,
          role: 'assistant',
          content: isQuota
            ? 'AI limit finished today, try tomorrow.'
            : isMissingKey
              ? msg
              : `I ran into a problem: ${msg}`,
          actions: [],
          sources: [],
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setSending(false);
      }
    },
    [
      activeProject,
      billing,
      executeAction,
      input,
      lastError,
      messages,
      prefs,
      profile.email,
      profile.full_name,
      profile.id,
      projects,
      readiness.checks,
      route.page,
      sending,
    ]
  );

  const toggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onToast('Voice input is not supported in this browser.', 'info');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = prefs.preferred_language.toLowerCase().includes('swahili')
        ? 'sw-TZ'
        : prefs.preferred_language.toLowerCase().includes('french')
          ? 'fr-FR'
          : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      onToast('Could not start voice microphone.', 'error');
    }
  };

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    try {
      const saved = await saveAgentPreferences(profile.id, prefDraft);
      setPrefs(saved);
      setPrefDraft(saved);
      setShowPrefs(false);
      onToast('RAMBU AI preferences saved.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleClearChat = async () => {
    setConfirmClear(false);
    try {
      await clearAgentHistory(profile.id);
      setMessages([]);
      onToast('RAMBU AI chat history cleared.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not clear history.', 'error');
    }
  };

  const quickPrompts = activeProject
    ? ['Explain my code', 'Fix any error', 'Publish my app', 'Download APK ZIP']
    : ['Create a shop app', 'Explain RAMBU Pro', 'Show my projects'];

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open RAMBU AI assistant"
          className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 inline-flex items-center gap-2 min-h-[46px] px-4 py-2.5 rounded-full bg-[#1D1530] hover:bg-[#271C42] border border-[#7C3AED]/70 text-[#F4F3F8] shadow-xl shadow-black/50 transition-all active:scale-95"
        >
          <Sparkles className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
          <span className="text-xs font-bold tracking-wide whitespace-nowrap">RAMBU AI</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="RAMBU AI Agent"
          className="fixed inset-x-0 bottom-0 top-14 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[410px] sm:h-[620px] sm:max-h-[calc(100vh-3rem)] z-50 flex flex-col bg-[#0D0D14] sm:rounded-2xl border-t sm:border border-[#262634] shadow-2xl shadow-black/70 overflow-hidden"
        >
          {/* Header */}
          <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 bg-[#111118] border-b border-[#262634]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#221836] border border-[#7C3AED]/50 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#FACC15]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#F4F3F8] leading-tight">RAMBU AI</h2>
                <p className="text-[11px] text-[#A6A3B8] truncate">
                  {activeProject
                    ? `${activeProject.name} · ${readiness.readyCount}/${readiness.totalCount} ready`
                    : `${projects.length} project${projects.length === 1 ? '' : 's'} · Ready`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowPrefs((v) => !v)}
                aria-label="RAMBU AI preferences"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close RAMBU AI"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Preferences Drawer */}
          {showPrefs && (
            <div className="shrink-0 p-4 bg-[#14141F] border-b border-[#262634] space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[#A6A3B8] font-medium">Language</span>
                  <input
                    type="text"
                    value={prefDraft.preferred_language}
                    onChange={(e) =>
                      setPrefDraft((p) => ({ ...p, preferred_language: e.target.value }))
                    }
                    placeholder="Auto (match me)"
                    className="w-full min-h-[36px] px-2.5 rounded-lg bg-[#09090D] border border-[#262634] text-[#F4F3F8] focus:outline-none focus:border-[#7C3AED]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#A6A3B8] font-medium">Style</span>
                  <select
                    value={prefDraft.tone}
                    onChange={(e) =>
                      setPrefDraft((p) => ({ ...p, tone: e.target.value as AgentTone }))
                    }
                    className="w-full min-h-[36px] px-2 rounded-lg bg-[#09090D] border border-[#262634] text-[#F4F3F8] focus:outline-none focus:border-[#7C3AED]"
                  >
                    <option value="simple">Simple</option>
                    <option value="normal">Normal</option>
                    <option value="technical">Technical</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[#A6A3B8] font-medium">Memory notes</span>
                <textarea
                  rows={2}
                  value={prefDraft.notes}
                  onChange={(e) => setPrefDraft((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="e.g. I prefer dark themes and mobile-first shops"
                  className="w-full px-2.5 py-2 rounded-lg bg-[#09090D] border border-[#262634] text-[#F4F3F8] focus:outline-none focus:border-[#7C3AED] resize-none"
                />
              </label>
              <div className="flex items-center justify-between gap-2">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-300 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear chat
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      Confirm clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-2 py-1.5 rounded-lg text-[#A6A3B8]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={handleSavePrefs}
                  className="min-h-[34px] px-3.5 rounded-lg bg-[#FACC15] text-[#09090D] font-bold"
                >
                  {savingPrefs ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3">
            {loadingMemory ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#A6A3B8]">
                <Loader2 className="w-4 h-4 animate-spin text-[#FACC15]" />
                Loading memory...
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-3 py-4">
                <div className="p-3.5 rounded-xl bg-[#181822] border border-[#262634] text-xs text-[#E4E2EE] leading-relaxed">
                  Hi <span className="font-semibold text-[#FACC15]">{profile.full_name}</span>! I
                  can answer questions using live Google Search and take real actions in RAMBU PRO
                  — build apps, fix errors, publish live, download APK files, explain code, or
                  manage payments (with your confirmation first).
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      onClick={() => void sendMessage(qp)}
                      className="px-3 py-1.5 rounded-full bg-[#181822] hover:bg-[#221836] border border-[#262634] hover:border-[#7C3AED]/60 text-[11px] font-medium text-[#E4E2EE] transition-colors"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1.5 ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words ${
                      m.role === 'user'
                        ? 'bg-[#221836] border border-[#7C3AED]/45 text-[#F4F3F8]'
                        : 'bg-[#181822] border border-[#262634] text-[#E4E2EE]'
                    }`}
                  >
                    {m.content}
                  </div>

                  {/* Grounded Search Sources */}
                  {m.sources.length > 0 && (
                    <div className="max-w-[88%] flex flex-wrap gap-1.5">
                      {m.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#14141F] border border-[#262634] hover:border-[#7C3AED] text-[10px] text-[#A78BFA] max-w-full truncate"
                        >
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{src.title || src.url}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Executable Action Cards */}
                  {m.actions.map((act) => (
                    <div
                      key={act.id}
                      className="w-[92%] p-3 rounded-xl bg-[#13131E] border border-[#262634] text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#F4F3F8] truncate">{act.label}</span>
                        {act.status === 'running' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#FACC15] shrink-0">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Doing it...
                          </span>
                        )}
                        {act.status === 'done' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        {act.status === 'error' && (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        {act.status === 'pending_confirm' && (
                          <AlertTriangle className="w-4 h-4 text-[#FACC15] shrink-0" />
                        )}
                      </div>

                      {act.status === 'pending_confirm' && (
                        <div className="space-y-2">
                          <p className="text-[11px] text-[#A6A3B8] leading-snug">
                            {act.confirmationReason || 'Please confirm before I run this action.'}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void executeAction(m.id, act)}
                              className="min-h-[32px] px-3 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] font-bold text-[11px]"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void patchAction(m.id, act.id, { status: 'cancelled' })
                              }
                              className="min-h-[32px] px-3 rounded-lg border border-[#262634] text-[#A6A3B8] hover:text-[#F4F3F8] text-[11px]"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {act.status === 'done' && act.result && (
                        <p className="text-[11px] text-emerald-300 leading-snug break-words">
                          {act.result}
                        </p>
                      )}

                      {act.status === 'cancelled' && (
                        <p className="text-[11px] text-[#A6A3B8]">Cancelled — nothing changed.</p>
                      )}

                      {act.status === 'error' && (
                        <div className="space-y-2">
                          <p className="text-[11px] text-rose-300 leading-snug break-words">
                            {act.error}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void executeAction(m.id, act)}
                              className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-[#221836] border border-[#7C3AED]/50 text-[#F4F3F8] text-[11px] font-medium"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Retry
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void sendMessage(
                                  `Action "${act.label}" failed with error: ${act.error}. Please explain why and fix it.`
                                )
                              }
                              className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-[#181822] border border-[#262634] text-[#FACC15] text-[11px] font-medium"
                            >
                              <Wrench className="w-3 h-3" />
                              Fix this
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))
            )}

            {sending && (
              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#181822] border border-[#262634] text-xs text-[#A6A3B8]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FACC15]" />
                Thinking...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="shrink-0 p-3 bg-[#111118] border-t border-[#262634] flex items-end gap-2"
          >
            {speechSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center border shrink-0 transition-colors ${
                  listening
                    ? 'bg-rose-600/20 border-rose-500 text-rose-300 animate-pulse'
                    : 'bg-[#181822] border-[#262634] text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={listening ? 'Listening...' : 'Ask or tell RAMBU AI what to do...'}
              className="flex-1 min-h-[40px] max-h-28 px-3 py-2 rounded-xl bg-[#09090D] border border-[#262634] text-xs text-[#F4F3F8] placeholder-[#78748C] focus:outline-none focus:border-[#7C3AED] resize-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-40 text-[#09090D] flex items-center justify-center shrink-0 transition-colors"
            >
              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
