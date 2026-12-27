export type AgentActionType =
  | 'create_project'
  | 'edit_current_app'
  | 'regenerate_current_app'
  | 'fix_error'
  | 'publish_project'
  | 'unpublish_project'
  | 'download_html'
  | 'download_pwa_zip'
  | 'open_project'
  | 'navigate_page'
  | 'rename_project'
  | 'explain_code'
  | 'delete_project'
  | 'list_payment_requests'
  | 'approve_payment_request'
  | 'reject_payment_request'
  | 'save_preference';

export interface AgentAction {
  id: string;
  type: AgentActionType;
  label: string;
  args: Record<string, string | number | boolean | undefined>;
  requiresConfirmation: boolean;
  confirmationReason?: string;
  status: 'pending_confirm' | 'running' | 'done' | 'error' | 'cancelled';
  result?: string;
  error?: string;
  retryable?: boolean;
}

export interface AgentSource {
  url: string;
  title?: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions: AgentAction[];
  sources: AgentSource[];
  created_at: string;
}

export type AgentTone = 'simple' | 'normal' | 'technical';

export interface AgentPreferences {
  preferred_language: string;
  tone: AgentTone;
  notes: string;
  updated_at?: string;
}

export const DEFAULT_AGENT_PREFERENCES: AgentPreferences = {
  preferred_language: '',
  tone: 'simple',
  notes: '',
};

const VALID_ACTION_TYPES = new Set<AgentActionType>([
  'create_project',
  'edit_current_app',
  'regenerate_current_app',
  'fix_error',
  'publish_project',
  'unpublish_project',
  'download_html',
  'download_pwa_zip',
  'open_project',
  'navigate_page',
  'rename_project',
  'explain_code',
  'delete_project',
  'list_payment_requests',
  'approve_payment_request',
  'reject_payment_request',
  'save_preference',
]);

export function isValidAgentActionType(value: unknown): value is AgentActionType {
  return typeof value === 'string' && VALID_ACTION_TYPES.has(value as AgentActionType);
}

/**
 * Enforces mandatory user confirmation for delete, payment approvals/rejections,
 * and overwriting existing app code. Never lets those actions execute silently.
 */
export function evaluateActionConfirmation(
  type: AgentActionType,
  currentHasCode: boolean,
  args: Record<string, unknown> = {}
): { requiresConfirmation: boolean; reason?: string } {
  if (type === 'delete_project') {
    const name = String(args.projectName ?? args.name ?? 'this project').trim();
    return {
      requiresConfirmation: true,
      reason: `Permanently delete "${name}" and its saved versions?`,
    };
  }
  if (type === 'approve_payment_request') {
    const id = String(args.requestId ?? '').trim();
    return {
      requiresConfirmation: true,
      reason: `Approve Mobile Money payment request ${id ? `"${id}"` : ''} and generate a 30-day Pro code?`,
    };
  }
  if (type === 'reject_payment_request') {
    const id = String(args.requestId ?? '').trim();
    return {
      requiresConfirmation: true,
      reason: `Reject Mobile Money payment request ${id ? `"${id}"` : ''}?`,
    };
  }
  if (
    currentHasCode &&
    (type === 'edit_current_app' || type === 'regenerate_current_app' || type === 'fix_error')
  ) {
    return {
      requiresConfirmation: true,
      reason: 'This will replace your current app code (a backup version will be saved first).',
    };
  }
  return { requiresConfirmation: false };
}

export function buildActionLabel(
  type: AgentActionType,
  args: Record<string, string | number | boolean | undefined>
): string {
  switch (type) {
    case 'create_project':
      return `Create app "${String(args.name || 'New App').slice(0, 40)}"`;
    case 'edit_current_app':
      return 'Edit current app';
    case 'regenerate_current_app':
      return 'Regenerate current app';
    case 'fix_error':
      return 'Fix app error';
    case 'publish_project':
      return 'Publish app live';
    case 'unpublish_project':
      return 'Unpublish app';
    case 'download_html':
      return 'Download HTML file';
    case 'download_pwa_zip':
      return 'Download APK-ready PWA ZIP';
    case 'open_project':
      return `Open project`;
    case 'navigate_page':
      return `Open ${String(args.page || 'dashboard')}`;
    case 'rename_project':
      return `Rename app to "${String(args.newName || '').slice(0, 40)}"`;
    case 'explain_code':
      return 'Explain app code';
    case 'delete_project':
      return `Delete "${String(args.projectName || 'project').slice(0, 40)}"`;
    case 'list_payment_requests':
      return 'Load payment requests';
    case 'approve_payment_request':
      return 'Approve payment & issue Pro code';
    case 'reject_payment_request':
      return 'Reject payment request';
    case 'save_preference':
      return 'Save your preference';
    default:
      return 'Run action';
  }
}

export function normalizeIncomingAction(
  raw: {
    id?: unknown;
    type?: unknown;
    name?: unknown;
    args?: unknown;
  },
  currentHasCode: boolean,
  index = 0
): AgentAction | null {
  const typeCandidate = raw.type ?? raw.name;
  if (!isValidAgentActionType(typeCandidate)) return null;
  const rawArgs =
    raw.args && typeof raw.args === 'object' && !Array.isArray(raw.args)
      ? (raw.args as Record<string, unknown>)
      : {};
  const cleanArgs: Record<string, string | number | boolean | undefined> = {};
  for (const [k, v] of Object.entries(rawArgs)) {
    if (typeof v === 'string') cleanArgs[k] = v.slice(0, 4000);
    else if (typeof v === 'number' && Number.isFinite(v)) cleanArgs[k] = v;
    else if (typeof v === 'boolean') cleanArgs[k] = v;
  }
  const confirm = evaluateActionConfirmation(typeCandidate, currentHasCode, cleanArgs);
  return {
    id: String(raw.id || `act-${Date.now()}-${index}`).slice(0, 80),
    type: typeCandidate,
    label: buildActionLabel(typeCandidate, cleanArgs),
    args: cleanArgs,
    requiresConfirmation: confirm.requiresConfirmation,
    confirmationReason: confirm.reason,
    status: confirm.requiresConfirmation ? 'pending_confirm' : 'running',
  };
}

export interface AgentContextInput {
  userName: string;
  userEmail: string;
  isAdmin: boolean;
  isPro: boolean;
  remainingFreeToday: number;
  freeDailyLimit: number;
  proUntil: string | null;
  currentPage: string;
  projects: Array<{
    id: string;
    name: string;
    is_published: boolean;
    slug: string | null;
    hasCode: boolean;
    codeLength: number;
    updated_at: string;
  }>;
  activeProject: {
    id: string;
    name: string;
    prompt: string;
    code_html: string;
    is_published: boolean;
    slug: string | null;
  } | null;
  readinessChecks: Array<{ id: string; label: string; state: string; detail: string }>;
  lastError: string | null;
  preferences: AgentPreferences;
}

export function clampAgentJson(value: unknown, maxLen: number): string {
  try {
    const serialized = JSON.stringify(value ?? []);
    if (serialized.length <= maxLen) return serialized;
    return '[]';
  } catch {
    return '[]';
  }
}

export function safeParseAgentArray<T>(raw: unknown): T[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function safeCodeExcerpt(codeHtml: string, maxChars = 6000): string {
  const s = String(codeHtml ?? '');
  if (!s.trim()) return '(empty — no code generated yet)';
  if (s.length <= maxChars) return s;
  const headLen = Math.floor(maxChars * 0.65);
  const tailLen = maxChars - headLen - 40;
  return `${s.slice(0, headLen)}\n... [truncated ${s.length - maxChars} chars] ...\n${s.slice(-tailLen)}`;
}

export function formatAgentContextSummary(ctx: AgentContextInput): string {
  const projectLines =
    ctx.projects.length > 0
      ? ctx.projects
          .slice(0, 8)
          .map(
            (p) =>
              `- ${p.name} (id=${p.id}, pub=${p.is_published}${p.slug ? ` /p/${p.slug}` : ''})`
          )
          .join('\n')
      : '(none)';

  const readinessLines =
    ctx.readinessChecks.length > 0
      ? ctx.readinessChecks
          .map((c) => `- ${c.label}: ${c.state}`)
          .join('\n')
      : '(none)';

  const activeBlock = ctx.activeProject
    ? [
        `${ctx.activeProject.name} (id=${ctx.activeProject.id}, pub=${ctx.activeProject.is_published}${
          ctx.activeProject.slug ? ` /p/${ctx.activeProject.slug}` : ''
        })`,
        `Prompt: ${ctx.activeProject.prompt.slice(0, 280) || '(none)'}`,
        `Code: ${ctx.activeProject.code_html.length} chars`,
        `Checks:\n${readinessLines}`,
        `Excerpt:\n${safeCodeExcerpt(ctx.activeProject.code_html, 800)}`,
      ].join('\n')
    : '(none)';

  return [
    `USER: ${ctx.userName} (${ctx.userEmail}) | Admin: ${ctx.isAdmin ? 'YES' : 'NO'}`,
    `PLAN: ${
      ctx.isPro
        ? `PRO (until ${ctx.proUntil || 'unknown'})`
        : `FREE (${ctx.remainingFreeToday}/${ctx.freeDailyLimit} generations left today)`
    }`,
    `PAGE: ${ctx.currentPage}`,
    `PREF: lang="${ctx.preferences.preferred_language || 'auto'}" tone="${ctx.preferences.tone}"${
      ctx.preferences.notes ? ` notes="${ctx.preferences.notes.slice(0, 160)}"` : ''
    }`,
    `ERROR: ${ctx.lastError ? ctx.lastError.slice(0, 220) : 'none'}`,
    `PROJECTS (${ctx.projects.length}):\n${projectLines}`,
    `ACTIVE:\n${activeBlock}`,
  ].join('\n');
}

export function sanitizeHttpUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
