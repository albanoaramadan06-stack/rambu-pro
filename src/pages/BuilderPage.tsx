import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Smartphone,
  Monitor,
  Loader2,
  RotateCcw,
  History,
  MessageSquare,
  Globe,
  ExternalLink,
  AlertCircle,
  RefreshCw,
  ArrowUp,
  ChevronLeft,
  EyeOff,
  Check,
  Code2,
  Download,
  Database,
  Package,
  X,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Crown,
  Share2,
} from 'lucide-react';
import {
  MODEL_OPTIONS,
  type ChatMessageRecord,
  type GeminiModelId,
  type ProjectRecord,
  type ProjectVersionRecord,
  type UserBillingRecord,
  type UserProfile,
} from '../types';
import {
  addChatMessage,
  createProjectVersion,
  listChatMessages,
  listProjectVersions,
  publishProject,
  unpublishProject,
  updateProject,
} from '../lib/repository';
import { generateAppHtml } from '../lib/generator';
import { recordGenerationUsage } from '../lib/billing';
import {
  FREE_DAILY_LIMIT,
  canGenerateApp,
  getRemainingFreeGenerations,
  isProActive,
} from '../utils/billing';
import { countCodeLines } from '../utils/html';
import { formatByteSize, formatRelativeTime, generateSlug } from '../utils/slug';
import { safePublicPath, validatePrompt } from '../utils/validation';
import { analyzeProjectReadiness } from '../utils/projectStatus';
import { downloadApkReadyPwaZip } from '../utils/pwaPackager';
import firebaseConfig from '../../firebase-applet-config.json';

interface BuilderPageProps {
  project: ProjectRecord | null;
  profile: UserProfile;
  billing: UserBillingRecord | null;
  onBillingUpdated: (billing: UserBillingRecord) => void;
  onOpenUpgrade: () => void;
  defaultModel: GeminiModelId;
  onProjectUpdated: (project: ProjectRecord) => void;
  onBackToDashboard: () => void;
  onCreateProject: () => void;
  onErrorChange?: (error: string | null) => void;
  onToast: (message: string, kind?: 'success' | 'error' | 'info') => void;
}

type PanelTab = 'chat' | 'versions';

export function BuilderPage({
  project,
  profile,
  billing,
  onBillingUpdated,
  onOpenUpgrade,
  defaultModel,
  onProjectUpdated,
  onBackToDashboard,
  onCreateProject,
  onErrorChange,
  onToast,
}: BuilderPageProps) {
  const [prompt, setPrompt] = useState(project?.prompt ?? '');
  const [model, setModel] = useState<GeminiModelId>(defaultModel);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [versions, setVersions] = useState<ProjectVersionRecord[]>([]);
  const [previewMode, setPreviewMode] = useState<'phone' | 'desktop'>('phone');
  const [panelTab, setPanelTab] = useState<PanelTab>('chat');
  const [mobileShowPreview, setMobileShowPreview] = useState(false);
  const [showCodeModal, setShowCodeModal] = useState(false);
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [exportingPwa, setExportingPwa] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string>('');
  const [publishing, setPublishing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(project?.name ?? '');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setModel(defaultModel);
  }, [defaultModel]);

  useEffect(() => {
    if (!project) return;
    setPrompt(project.prompt || '');
    setNameDraft(project.name);
    setGenError(null);
    setLastFailedPrompt('');

    let cancelled = false;
    setLoadingMeta(true);
    Promise.all([listChatMessages(project.id), listProjectVersions(project.id)])
      .then(([msgRes, verRes]) => {
        if (cancelled) return;
        setMessages(msgRes.messages);
        setVersions(verRes.versions);
      })
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [project?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, generating]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!showFirebaseModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowFirebaseModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showFirebaseModal]);

  useEffect(() => {
    onErrorChange?.(genError);
  }, [genError, onErrorChange]);

  const readiness = useMemo(
    () =>
      analyzeProjectReadiness(
        project ?? { code_html: '', is_published: false, slug: null },
        firebaseConfig
      ),
    [project?.code_html, project?.is_published, project?.slug]
  );

  if (!project) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-6 py-16 space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#1D1530] border border-[#7C3AED]/40 flex items-center justify-center text-[#A78BFA]">
          <Code2 className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F3F8]">
            Select or create a project
          </h1>
          <p className="text-sm text-[#A6A3B8] leading-relaxed">
            Open an existing project from your dashboard or start a fresh one to launch the live
            builder and preview frame.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onCreateProject}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-sm font-semibold transition-colors"
          >
            Create New Project
          </button>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#262634] hover:border-[#7C3AED] text-sm font-medium text-[#F4F3F8] transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const handleRenameCommit = async () => {
    const trimmed = nameDraft.trim();
    setEditingName(false);
    if (!trimmed || trimmed === project.name) {
      setNameDraft(project.name);
      return;
    }
    const res = await updateProject(project.id, { name: trimmed });
    if (res.error) {
      onToast(res.error, 'error');
      setNameDraft(project.name);
      return;
    }
    if (res.project) {
      onProjectUpdated(res.project);
      onToast('Project renamed.', 'success');
    }
  };

  const runGenerate = async (promptText: string) => {
    const validationMsg = validatePrompt(promptText);
    if (validationMsg) {
      setGenError(validationMsg);
      return;
    }

    if (!canGenerateApp(billing)) {
      onToast(
        `Daily free limit (${FREE_DAILY_LIMIT}/${FREE_DAILY_LIMIT}) reached. Upgrade to Pro for unlimited generations.`,
        'error'
      );
      onOpenUpgrade();
      return;
    }

    setGenError(null);
    setLastFailedPrompt('');
    setGenerating(true);
    setStatusMessage(
      model === 'gemini-2.5-pro'
        ? 'Generating with Gemini 2.5 Pro...'
        : 'Generating with Gemini 2.5 Flash...'
    );

    // Cancel any previous in-flight generation
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    // Save user message to Supabase / workspace
    const userMsgRes = await addChatMessage({
      project_id: project.id,
      role: 'user',
      content: promptText.trim(),
    });
    if (userMsgRes.message) {
      setMessages((prev) => [...prev, userMsgRes.message!]);
    }

    try {
      const result = await generateAppHtml(
        {
          prompt: promptText.trim(),
          model,
          currentHtml: project.code_html,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
          appId: project.id,
          appName: project.name,
        },
        controller.signal
      );

      setStatusMessage('Saving project and backup version...');

      // Backup version first so regenerating never destroys old versions
      const verRes = await createProjectVersion({
        project_id: project.id,
        code_html: result.html,
        prompt: promptText.trim(),
      });
      if (verRes.version) {
        setVersions((prev) => [verRes.version!, ...prev]);
      }

      const updRes = await updateProject(project.id, {
        prompt: promptText.trim(),
        code_html: result.html,
      });
      if (updRes.error) {
        throw new Error(updRes.error);
      }
      if (updRes.project) {
        onProjectUpdated(updRes.project);
      }

      // Increment daily free usage count (no-op for Pro users)
      recordGenerationUsage(profile.id, profile.email, billing)
        .then((nextBilling) => onBillingUpdated(nextBilling))
        .catch(() => {});

      const assistantContent = `Generated complete self-contained HTML (${formatByteSize(
        result.html
      )}, ${countCodeLines(result.html)} lines) using ${
        result.model === 'gemini-2.5-pro' ? 'Gemini 2.5 Pro' : 'Gemini 2.5 Flash'
      }. Backup version saved.`;

      const assistantMsgRes = await addChatMessage({
        project_id: project.id,
        role: 'assistant',
        content: assistantContent,
      });
      if (assistantMsgRes.message) {
        setMessages((prev) => [...prev, assistantMsgRes.message!]);
      }

      setPrompt('');
      onToast('App generated and version backed up.', 'success');
      // On mobile switch straight to live preview so the result is immediately visible
      if (window.innerWidth < 1024) {
        setMobileShowPreview(true);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Generation failed. Please retry.';
      setGenError(msg);
      setLastFailedPrompt(promptText.trim());
      onToast('Generation failed. You can retry below.', 'error');
    } finally {
      setGenerating(false);
      setStatusMessage('');
    }
  };

  const handleRestoreVersion = async (version: ProjectVersionRecord) => {
    const res = await updateProject(project.id, {
      code_html: version.code_html,
      prompt: version.prompt || project.prompt,
    });
    if (res.error) {
      onToast(res.error, 'error');
      return;
    }
    if (res.project) {
      onProjectUpdated(res.project);
      onToast('Restored selected version without deleting newer builds.', 'success');
      if (window.innerWidth < 1024) {
        setMobileShowPreview(true);
      }
    }
  };

  const handlePublish = async () => {
    if (!project.code_html.trim()) {
      onToast('Generate an app before publishing.', 'error');
      return;
    }
    setPublishing(true);
    try {
      const res = await publishProject(project);
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      if (res.project) {
        onProjectUpdated(res.project);
        onToast(`Published at /p/${res.project.slug}`, 'success');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublish = async () => {
    setPublishing(true);
    try {
      const res = await unpublishProject(project.id);
      if (res.error) {
        onToast(res.error, 'error');
        return;
      }
      if (res.project) {
        onProjectUpdated(res.project);
        onToast('Project unpublished.', 'info');
      }
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyLink = async () => {
    if (!project.slug) return;
    const url = `${window.location.origin}${safePublicPath(project.slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      onToast('Public link copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast(`Share URL: ${url}`, 'info');
    }
  };

  const handleSharePlatform = async (platform: 'tiktok' | 'youtube') => {
    if (!project.slug) return;
    const url = `${window.location.origin}${safePublicPath(project.slug)}`;
    const text = `Check out ${project.name} on RAMBU PRO: ${url}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard errors
    }
    const label = platform === 'tiktok' ? 'TikTok' : 'YouTube';
    onToast(`Link copied — paste it into your ${label} caption or description.`, 'success');
    setShowShareMenu(false);
  };

  const handleDownloadHtml = () => {
    if (!project.code_html.trim()) {
      onToast('Generate an app before downloading.', 'error');
      return;
    }
    const baseName = generateSlug(project.name, '') || 'rambu-app';
    const fileName = `${baseName}.html`;
    const blob = new Blob([project.code_html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`Downloaded ${fileName}.`, 'success');
  };

  const handleDownloadPwaZip = async () => {
    if (!project.code_html.trim()) {
      onToast('Generate an app before exporting APK/PWA files.', 'error');
      return;
    }
    setExportingPwa(true);
    try {
      const fileName = await downloadApkReadyPwaZip(project, firebaseConfig);
      onToast(`Downloaded ${fileName} (PWA + Capacitor + Firebase rules).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to build APK-ready PWA package.';
      onToast(msg, 'error');
    } finally {
      setExportingPwa(false);
    }
  };

  const publicUrlPath = project.slug ? safePublicPath(project.slug) : null;
  const hasPreview = project.code_html.trim().length > 0;

  return (
    <div className="flex flex-col min-h-[calc(100svh-7.5rem)] pb-20 lg:pb-0 lg:h-[calc(100vh-4rem)] lg:min-h-0 bg-[#09090D]">
      {/* Builder Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-5 py-2.5 border-b border-[#262634] bg-[#111118]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToDashboard}
            aria-label="Back to dashboard"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 shrink-0 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          {editingName ? (
            <input
              type="text"
              autoFocus
              aria-label="Project title"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={handleRenameCommit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameCommit();
                if (e.key === 'Escape') {
                  setNameDraft(project.name);
                  setEditingName(false);
                }
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#09090D] border border-[#7C3AED] text-sm font-semibold text-[#F4F3F8] focus:outline-none w-44 sm:w-56"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              title="Click to rename"
              className="font-display text-base font-bold text-[#F4F3F8] hover:text-[#FACC15] truncate max-w-[160px] sm:max-w-[260px] transition-colors"
            >
              {project.name}
            </button>
          )}

          {project.is_published && publicUrlPath && (
            <span className="hidden sm:inline text-xs font-mono text-[#A6A3B8] truncate max-w-[180px]">
              · /p/{project.slug}
            </span>
          )}
        </div>

        {/* Firebase Status, Plan/Upgrade, Publish & Preview Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenUpgrade}
            aria-label={isProActive(billing?.proUntil) ? 'RAMBU PRO plan active' : 'Upgrade to RAMBU PRO'}
            className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors tabular-nums ${
              isProActive(billing?.proUntil)
                ? 'bg-[#221836] border-[#FACC15]/50 text-[#FACC15]'
                : 'bg-[#181822] hover:bg-[#221836] border-[#262634] hover:border-[#FACC15]/60 text-[#F4F3F8]'
            }`}
          >
            <Crown className="w-3.5 h-3.5 text-[#FACC15]" aria-hidden="true" />
            <span>
              {isProActive(billing?.proUntil)
                ? 'Pro'
                : `Free ${getRemainingFreeGenerations(billing)}/${FREE_DAILY_LIMIT}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowFirebaseModal(true)}
            aria-label={`Firebase setup status: ${readiness.readyCount} of ${readiness.totalCount} ready`}
            className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#181822] hover:bg-[#221836] border border-[#262634] hover:border-[#7C3AED]/60 text-xs font-medium text-[#F4F3F8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors tabular-nums"
          >
            <Database
              className={`w-3.5 h-3.5 ${
                readiness.workspaceConnected ? 'text-emerald-400' : 'text-rose-400'
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Firebase</span>
            <span className="font-mono text-[11px] text-[#A6A3B8]">
              {readiness.readyCount}/{readiness.totalCount}
            </span>
          </button>

          {project.is_published && publicUrlPath ? (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowShareMenu((v) => !v)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#181822] hover:bg-[#221836] border border-[#262634] text-xs font-medium text-[#F4F3F8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#FACC15]" aria-hidden="true" />
                  <span className="hidden sm:inline">Share</span>
                </button>
                {showShareMenu && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-lg bg-[#111118] border border-[#262634] shadow-xl p-1.5 z-50 flex flex-col gap-1">
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`Check out ${project.name}: ${window.location.origin}${publicUrlPath}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShowShareMenu(false)}
                      className="px-2.5 py-1.5 rounded-md text-xs text-[#F4F3F8] hover:bg-[#181822] transition-colors"
                    >
                      WhatsApp
                    </a>
                    <a
                      href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${window.location.origin}${publicUrlPath}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShowShareMenu(false)}
                      className="px-2.5 py-1.5 rounded-md text-xs text-[#F4F3F8] hover:bg-[#181822] transition-colors"
                    >
                      Facebook
                    </a>
                    <button
                      type="button"
                      onClick={() => handleSharePlatform('tiktok')}
                      className="text-left px-2.5 py-1.5 rounded-md text-xs text-[#F4F3F8] hover:bg-[#181822] transition-colors"
                    >
                      TikTok (copy link)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSharePlatform('youtube')}
                      className="text-left px-2.5 py-1.5 rounded-md text-xs text-[#F4F3F8] hover:bg-[#181822] transition-colors"
                    >
                      YouTube (copy link)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleCopyLink();
                        setShowShareMenu(false);
                      }}
                      className="text-left px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#FACC15] hover:bg-[#181822] transition-colors"
                    >
                      {copiedLink ? 'Copied!' : 'Copy Link'}
                    </button>
                  </div>
                )}
              </div>
              <a
                href={publicUrlPath}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#221836] hover:bg-[#2D2047] border border-[#7C3AED]/40 text-xs font-medium text-[#F4F3F8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Open</span>
              </a>
              <button
                type="button"
                disabled={publishing}
                onClick={handleUnpublish}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#262634] hover:border-rose-500/50 text-xs font-medium text-[#A6A3B8] hover:text-rose-300 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Unpublish</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={publishing || !hasPreview}
              onClick={handlePublish}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-45 disabled:cursor-not-allowed text-[#09090D] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{publishing ? 'Publishing...' : 'Publish'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile View Switcher (Prompt | Preview | Versions) */}
      <div
        role="tablist"
        aria-label="Builder view"
        className="lg:hidden shrink-0 grid grid-cols-3 border-b border-[#262634] bg-[#0D0D14]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!mobileShowPreview && panelTab === 'chat'}
          onClick={() => {
            setPanelTab('chat');
            setMobileShowPreview(false);
          }}
          className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            !mobileShowPreview && panelTab === 'chat'
              ? 'border-[#FACC15] text-[#F4F3F8]'
              : 'border-transparent text-[#A6A3B8]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Prompt</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileShowPreview}
          onClick={() => setMobileShowPreview(true)}
          className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
            mobileShowPreview
              ? 'border-[#FACC15] text-[#F4F3F8]'
              : 'border-transparent text-[#A6A3B8]'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Preview</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!mobileShowPreview && panelTab === 'versions'}
          onClick={() => {
            setPanelTab('versions');
            setMobileShowPreview(false);
          }}
          className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap tabular-nums ${
            !mobileShowPreview && panelTab === 'versions'
              ? 'border-[#FACC15] text-[#F4F3F8]'
              : 'border-transparent text-[#A6A3B8]'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Versions ({versions.length})</span>
        </button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 lg:min-h-0 lg:overflow-hidden">
        {/* Left Pane: Chat / Prompt / Versions */}
        <section
          aria-label="Builder controls"
          className={`lg:col-span-5 xl:col-span-4 lg:min-h-0 flex flex-col lg:border-r border-[#262634] bg-[#0D0D14] ${
            mobileShowPreview ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Desktop Left Sub-Tabs */}
          <div
            role="tablist"
            aria-label="Workspace panel"
            className="hidden lg:grid grid-cols-2 border-b border-[#262634] shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'chat'}
              onClick={() => setPanelTab('chat')}
              className={`min-h-[44px] flex items-center justify-center gap-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                panelTab === 'chat'
                  ? 'border-[#FACC15] text-[#F4F3F8]'
                  : 'border-transparent text-[#A6A3B8] hover:text-[#F4F3F8]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Chat</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={panelTab === 'versions'}
              onClick={() => setPanelTab('versions')}
              className={`min-h-[44px] flex items-center justify-center gap-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap tabular-nums ${
                panelTab === 'versions'
                  ? 'border-[#FACC15] text-[#F4F3F8]'
                  : 'border-transparent text-[#A6A3B8] hover:text-[#F4F3F8]'
              }`}
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Versions ({versions.length})</span>
            </button>
          </div>

          {/* Panel Body */}
          {panelTab === 'versions' ? (
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto p-4 space-y-3">
              {loadingMeta ? (
                <div className="py-12 flex items-center justify-center text-sm text-[#A6A3B8] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Loading versions...</span>
                </div>
              ) : versions.length === 0 ? (
                <div className="rounded-xl border border-[#262634] bg-[#111118] p-6 text-center space-y-2 mt-4">
                  <History className="w-6 h-6 text-[#78748C] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#F4F3F8]">No versions yet</p>
                  <p className="text-xs text-[#A6A3B8] leading-relaxed">
                    Each time you generate, a backup snapshot appears here so you can restore it at
                    any time.
                  </p>
                </div>
              ) : (
                versions.map((ver, idx) => {
                  const isCurrent = project.code_html === ver.code_html;
                  return (
                    <div
                      key={ver.id}
                      className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                        isCurrent
                          ? 'bg-[#1D1530] border-[#7C3AED]/60'
                          : 'bg-[#111118] border-[#262634]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#F4F3F8] tabular-nums">
                          Version {versions.length - idx}
                        </span>
                        <span className="text-[#A6A3B8] font-mono tabular-nums">
                          {formatRelativeTime(ver.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-[#A6A3B8] line-clamp-2 leading-relaxed">
                        {ver.prompt || 'Saved snapshot'}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-mono text-[#78748C] tabular-nums">
                          {formatByteSize(ver.code_html)} · {countCodeLines(ver.code_html)} lines
                        </span>
                        {isCurrent ? (
                          <span className="text-xs font-medium text-[#FACC15]">Active build</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(ver)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#181822] hover:bg-[#FACC15] text-[#F4F3F8] hover:text-[#09090D] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Restore</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <>
              {/* Chat History */}
              <div className="flex-1 lg:min-h-0 lg:overflow-y-auto p-4 space-y-3">
                {loadingMeta ? (
                  <div className="py-12 flex items-center justify-center text-sm text-[#A6A3B8] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Loading chat...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-8 px-2 space-y-3">
                    <h2 className="font-display text-lg font-bold text-[#F4F3F8]">
                      Describe what to build
                    </h2>
                    <p className="text-sm text-[#A6A3B8] leading-relaxed">
                      Ask for screens, tabs, color palettes, and interactive flows. RAMBU PRO builds
                      one self-contained mobile-first HTML app with plain JavaScript and inline CSS.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#221836] border border-[#7C3AED]/30 text-[#F4F3F8] ml-6'
                          : 'bg-[#111118] border border-[#262634] text-[#D6D3E2] mr-4'
                      }`}
                    >
                      <div className="text-[11px] text-[#78748C] mb-1 font-mono tabular-nums">
                        {msg.role === 'user' ? 'You' : 'RAMBU PRO'} · {formatRelativeTime(msg.created_at)}
                      </div>
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                  ))
                )}

                {generating && (
                  <div
                    role="status"
                    className="rounded-xl bg-[#111118] border border-[#7C3AED]/50 px-4 py-3 flex items-center gap-3 text-sm text-[#F4F3F8]"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-[#FACC15] shrink-0" aria-hidden="true" />
                    <span>{statusMessage || 'Building your app...'}</span>
                  </div>
                )}

                {genError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-4 py-3 space-y-2.5 text-xs text-rose-200"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="leading-relaxed">{genError}</span>
                    </div>
                    {lastFailedPrompt && (
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => runGenerate(lastFailedPrompt)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Prompt Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runGenerate(prompt);
                }}
                className="shrink-0 p-3.5 sm:p-4 border-t border-[#262634] bg-[#111118] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="builder-model-select" className="text-xs text-[#A6A3B8] shrink-0">
                    Model
                  </label>
                  <select
                    id="builder-model-select"
                    value={model}
                    onChange={(e) => setModel(e.target.value as GeminiModelId)}
                    className="min-h-[36px] pl-3 pr-7 py-1 rounded-lg bg-[#09090D] border border-[#262634] text-xs font-medium text-[#F4F3F8] focus:border-[#7C3AED] focus:outline-none"
                  >
                    {MODEL_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label htmlFor="builder-prompt-input" className="sr-only">
                  App prompt
                </label>
                <textarea
                  id="builder-prompt-input"
                  rows={5}
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    if (genError) setGenError(null);
                  }}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      runGenerate(prompt);
                    }
                  }}
                  placeholder={
                    hasPreview
                      ? 'Describe edits or new features to add...'
                      : 'Build a mobile-first wallet app with cards, goals, and transactions...'
                  }
                  className="w-full min-h-[120px] max-h-56 px-3.5 py-2.5 rounded-xl bg-[#09090D] border border-[#262634] text-sm text-[#F4F3F8] placeholder:text-[#78748C] focus:border-[#7C3AED] focus:outline-none resize-none overflow-y-auto leading-relaxed"
                />

                {/* Desktop Action Row: Generate, Download HTML, Publish */}
                <div className="hidden lg:flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={generating}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.99] whitespace-nowrap"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Generating...</span>
                      </>
                    ) : (
                      <>
                        <ArrowUp className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
                        <span>{hasPreview ? 'Regenerate & save version' : 'Generate app'}</span>
                      </>
                    )}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!hasPreview}
                      onClick={handleDownloadHtml}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#262634] bg-[#181822] hover:border-[#7C3AED] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Download HTML</span>
                    </button>
                    <button
                      type="button"
                      disabled={publishing || !hasPreview}
                      onClick={project.is_published && publicUrlPath ? handleCopyLink : handlePublish}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#262634] bg-[#221836] hover:bg-[#2D2047] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {project.is_published && publicUrlPath ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#FACC15]" aria-hidden="true" />
                          <span>Published</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{publishing ? 'Publishing...' : 'Publish'}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={exportingPwa || !hasPreview}
                    onClick={handleDownloadPwaZip}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#7C3AED]/40 bg-[#181228] hover:bg-[#221836] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {exportingPwa ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Packaging APK/PWA...</span>
                      </>
                    ) : (
                      <>
                        <Package className="w-3.5 h-3.5 text-[#A78BFA]" aria-hidden="true" />
                        <span>Download APK-ready PWA</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Right Pane: Live Preview Frame */}
        <section
          aria-label="Live app preview"
          className={`lg:col-span-7 xl:col-span-8 lg:min-h-0 flex flex-col bg-[#09090D] ${
            mobileShowPreview ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Preview Controls Bar */}
          <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 border-b border-[#262634] bg-[#0D0D14]">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#111118] border border-[#262634]">
              <button
                type="button"
                onClick={() => setPreviewMode('phone')}
                aria-pressed={previewMode === 'phone'}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  previewMode === 'phone'
                    ? 'bg-[#221836] text-[#F4F3F8]'
                    : 'text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Phone</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('desktop')}
                aria-pressed={previewMode === 'desktop'}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  previewMode === 'desktop'
                    ? 'bg-[#221836] text-[#F4F3F8]'
                    : 'text-[#A6A3B8] hover:text-[#F4F3F8]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Desktop</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {hasPreview && (
                <button
                  type="button"
                  onClick={() => setShowCodeModal(true)}
                  className="min-h-[34px] px-3 py-1 rounded-lg border border-[#262634] text-xs font-medium text-[#A6A3B8] hover:text-[#F4F3F8] hover:border-[#7C3AED] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>HTML</span>
                </button>
              )}
            </div>
          </div>

          {/* Stage */}
          <div className="flex-1 lg:min-h-0 lg:overflow-auto p-4 sm:p-6 flex items-center justify-center bg-[radial-gradient(circle_at_50%_0%,rgba(124,58,237,0.12),transparent_55%)]">
            {hasPreview ? (
              previewMode === 'phone' ? (
                <div className="w-full max-w-[390px] h-full max-h-[780px] min-h-[540px] rounded-[36px] border-[8px] border-[#1D1D28] bg-[#111118] shadow-2xl shadow-black/70 overflow-hidden flex flex-col">
                  <div
                    aria-hidden="true"
                    className="h-6 bg-[#111118] flex items-center justify-center shrink-0"
                  >
                    <span className="w-20 h-3.5 rounded-full bg-[#09090D]" />
                  </div>
                  <iframe
                    title={`${project.name} mobile preview`}
                    srcDoc={project.code_html}
                    sandbox="allow-scripts allow-forms allow-popups"
                    className="flex-1 w-full bg-white border-0"
                  />
                </div>
              ) : (
                <div className="w-full h-full min-h-[500px] rounded-2xl border border-[#262634] bg-[#111118] shadow-2xl shadow-black/60 overflow-hidden flex flex-col">
                  <div
                    aria-hidden="true"
                    className="h-9 bg-[#151520] border-b border-[#262634] px-3.5 flex items-center justify-between shrink-0"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E42]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E42]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2E2E42]" />
                    </div>
                    <span className="text-[11px] font-mono text-[#78748C] truncate">
                      {project.is_published && project.slug
                        ? `/p/${project.slug}`
                        : project.name.toLowerCase().replace(/\s+/g, '-')}
                    </span>
                    <span className="w-10" />
                  </div>
                  <iframe
                    title={`${project.name} desktop preview`}
                    srcDoc={project.code_html}
                    sandbox="allow-scripts allow-forms allow-popups"
                    className="flex-1 w-full bg-white border-0"
                  />
                </div>
              )
            ) : (
              <div className="max-w-sm text-center space-y-3 p-6">
                <div className="w-12 h-12 rounded-2xl bg-[#111118] border border-[#262634] flex items-center justify-center mx-auto text-[#A78BFA]">
                  <Smartphone className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-[#F4F3F8]">
                  Live preview awaits
                </h2>
                <p className="text-sm text-[#A6A3B8] leading-relaxed">
                  Write a prompt on the left and press Generate. Your interactive app renders right
                  here inside a sandboxed frame.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Mobile Fixed Action Bar always visible directly above bottom navigation */}
      <div
        role="group"
        aria-label="Builder quick actions"
        className="lg:hidden fixed left-0 right-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-30 border-t border-[#262634] bg-[#111118]/95 backdrop-blur-md px-2 py-2 flex items-center gap-1.5"
      >
        <button
          type="button"
          disabled={generating}
          onClick={() => runGenerate(prompt)}
          className="flex-[1.15] min-h-[44px] px-2 py-2 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-60 text-[#09090D] text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors active:scale-[0.98]"
        >
          {generating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>Build</span>
            </>
          ) : (
            <>
              <ArrowUp className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
              <span>Generate</span>
            </>
          )}
        </button>

        <button
          type="button"
          disabled={!hasPreview}
          onClick={handleDownloadHtml}
          aria-label="Download HTML"
          className="flex-1 min-h-[44px] px-2 py-2 rounded-xl border border-[#262634] bg-[#181822] hover:border-[#7C3AED] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors active:scale-[0.98]"
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>HTML</span>
        </button>

        <button
          type="button"
          disabled={exportingPwa || !hasPreview}
          onClick={handleDownloadPwaZip}
          aria-label="Download APK-ready PWA files"
          className="flex-1 min-h-[44px] px-2 py-2 rounded-xl border border-[#7C3AED]/40 bg-[#181228] hover:bg-[#221836] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors active:scale-[0.98]"
        >
          {exportingPwa ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Package className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" aria-hidden="true" />
          )}
          <span>PWA Zip</span>
        </button>

        <button
          type="button"
          disabled={publishing || !hasPreview}
          onClick={project.is_published && publicUrlPath ? handleCopyLink : handlePublish}
          className="flex-1 min-h-[44px] px-2 py-2 rounded-xl border border-[#262634] bg-[#221836] hover:bg-[#2D2047] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3F8] text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors active:scale-[0.98]"
        >
          {project.is_published && publicUrlPath ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" aria-hidden="true" />
              <span>Live</span>
            </>
          ) : (
            <>
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{publishing ? 'Save' : 'Publish'}</span>
            </>
          )}
        </button>
      </div>

      {/* Source HTML Drawer Modal */}
      {showCodeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="source-html-title"
        >
          <div className="w-full max-w-4xl max-h-[85vh] rounded-2xl bg-[#111118] border border-[#262634] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#262634]">
              <div>
                <h2 id="source-html-title" className="font-display text-lg font-bold text-[#F4F3F8]">
                  Generated HTML source
                </h2>
                <p className="text-xs font-mono text-[#78748C] tabular-nums">
                  {formatByteSize(project.code_html)} · {countCodeLines(project.code_html)} lines
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(project.code_html);
                      onToast('HTML copied to clipboard.', 'success');
                    } catch {
                      onToast('Could not access clipboard.', 'error');
                    }
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#FDE047] text-[#09090D] text-xs font-semibold transition-colors"
                >
                  Copy HTML
                </button>
                <button
                  type="button"
                  onClick={() => setShowCodeModal(false)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#262634] text-xs font-medium text-[#A6A3B8] hover:text-[#F4F3F8]"
                >
                  Close
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto p-5 text-xs font-mono text-[#D6D3E2] leading-relaxed bg-[#09090D]">
              <code>{project.code_html}</code>
            </pre>
          </div>
        </div>
      )}

      {/* Firebase Setup & APK Readiness Modal */}
      {showFirebaseModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="firebase-status-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowFirebaseModal(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[88vh] rounded-2xl bg-[#111118] border border-[#262634] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#262634]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
                  <h2
                    id="firebase-status-title"
                    className="font-display text-lg font-bold text-[#F4F3F8]"
                  >
                    Firebase &amp; APK readiness
                  </h2>
                </div>
                <p className="text-xs text-[#A6A3B8] tabular-nums">
                  {readiness.readyCount} of {readiness.totalCount} checks ready for{' '}
                  <span className="text-[#F4F3F8] font-medium">{project.name}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFirebaseModal(false)}
                aria-label="Close Firebase status dialog"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#A6A3B8] hover:text-[#F4F3F8] hover:bg-white/5 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Connected Workspace Summary (no secret keys shown) */}
              <div className="rounded-xl bg-[#09090D] border border-[#262634] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F4F3F8]">
                    Connected Firebase workspace
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      readiness.workspaceConnected ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {readiness.workspaceConnected ? 'Connected' : 'Not configured'}
                  </span>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-[#78748C]">Project ID</dt>
                    <dd className="font-mono text-[#D6D3E2] truncate">
                      {firebaseConfig.projectId || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#78748C]">Firestore DB</dt>
                    <dd className="font-mono text-[#D6D3E2] truncate">
                      {firebaseConfig.firestoreDatabaseId || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#78748C]">Auth domain</dt>
                    <dd className="font-mono text-[#D6D3E2] truncate">
                      {firebaseConfig.authDomain || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#78748C]">Storage bucket</dt>
                    <dd className="font-mono text-[#D6D3E2] truncate">
                      {firebaseConfig.storageBucket || '—'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Per-project 8-point readiness checklist */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#A6A3B8] uppercase tracking-wider">
                  Project checks
                </h3>
                <ul className="space-y-2">
                  {readiness.checks.map((check) => {
                    const isReady = check.state === 'ready';
                    const isPending = check.state === 'needs_action';
                    return (
                      <li
                        key={check.id}
                        className="rounded-xl border border-[#262634] bg-[#0D0D14] px-3.5 py-3 flex items-start gap-3"
                      >
                        {isReady ? (
                          <CheckCircle2
                            className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : isPending ? (
                          <CircleDashed
                            className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        ) : (
                          <CircleAlert
                            className="w-4 h-4 text-[#78748C] shrink-0 mt-0.5"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#F4F3F8]">
                              {check.label}
                            </span>
                            <span
                              className={`text-[11px] font-medium shrink-0 ${
                                isReady
                                  ? 'text-emerald-400'
                                  : isPending
                                    ? 'text-[#FACC15]'
                                    : 'text-[#78748C]'
                              }`}
                            >
                              {isReady ? 'Ready' : isPending ? 'Pending' : 'Missing'}
                            </span>
                          </div>
                          <p className="text-xs text-[#A6A3B8] leading-relaxed">{check.detail}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-[#262634] bg-[#0D0D14]">
              <button
                type="button"
                disabled={exportingPwa || !hasPreview}
                onClick={handleDownloadPwaZip}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-45 disabled:cursor-not-allowed text-[#09090D] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                {exportingPwa ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Packaging...</span>
                  </>
                ) : (
                  <>
                    <Package className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download APK-ready PWA</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowFirebaseModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[#262634] text-xs font-medium text-[#A6A3B8] hover:text-[#F4F3F8] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
