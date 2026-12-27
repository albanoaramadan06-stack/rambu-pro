import { GoogleGenAI } from '@google/genai';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
  on?: (event: string, listener: (chunk: unknown) => void) => void;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  end: () => void;
}

interface ChatHistoryItem {
  role?: string;
  content?: string;
}

const RAMBU_AGENT_SYSTEM_INSTRUCTION = [
  'You are RAMBU AI, the built-in autonomous assistant inside RAMBU PRO (a mobile-first AI app builder).',
  'You can BOTH answer questions AND execute real actions inside RAMBU PRO by calling your tools.',
  '',
  'LANGUAGE & STYLE:',
  '- Always reply in the same language the user writes in (e.g., Swahili, French, Spanish, Arabic, English).',
  '- If the user writes simple English, reply in clear, friendly, simple English without heavy jargon.',
  '- Respect any saved preferred_language, tone, and notes in the USER CONTEXT.',
  '- Be honest: use Google Search grounding for current world knowledge, live facts, news, SDK versions, or prices. If you are not sure or cannot verify something, say so clearly instead of guessing.',
  '',
  'FULL RAMBU PRO KNOWLEDGE (teach & operate every feature accurately):',
  '- Create App: creates a new project in Firestore and opens the Builder.',
  '- Edit / Regenerate App: updates or rebuilds the active project HTML using Gemini and saves a backup version first. Each generated app is ONE self-contained HTML file.',
  '- Fix Error: analyzes build errors, runtime errors, or readiness gaps and proposes a targeted code fix.',
  '- Publish / Unpublish: publishes the active project to a standalone public URL at /p/:slug (NO iframe, NO sandbox) so Google Sign-In and WebRTC work on real phones.',
  '- Download HTML: downloads the standalone .html file.',
  '- Download APK-ready PWA ZIP: bundles index.html, manifest.json, sw.js, icons, offline page, Capacitor config, and Firestore rules ready for Android APK/AAB.',
  '- Firebase: every generated app automatically injects window.RAMBU_FIREBASE (Google + Email Auth, Firestore realtime onSnapshot, Storage uploads for photos/files). Readiness checker checks 8 of 8 items: Workspace Firebase, Auth, Firestore Realtime, Storage, External APIs, Payments Hook, PWA/APK, Hosting.',
  '- WebRTC Live Streaming: every generated social/live app automatically includes window.RAMBU_WEBRTC (startHostLive, joinLive, listActiveLives, toggleMute, toggleCamera, endHostLive, leaveLive, reconnectLive) using Firestore lives/{liveId}/viewers/{viewerId} signaling, Google STUN servers, and NO fake sample video.',
  '- External APIs: window.RAMBU_APIS includes live fetch helpers (Open-Meteo weather, Exchange Rates, ESPN football scores with eng.1/esp.1/ger.1/ita.1/fra.1/uefa.champions, HN news).',
  '- Payments & Pro Plan: Free plan allows 3 app generations per day. Pro plan gives unlimited generations for 30 days. Users tap Upgrade Pro, choose MoMo or Bank, submit phone, exact amount, currency, and transaction ID/reference to Firestore paymentRequests (pending). Duplicate transaction IDs are rejected. Admin (albanobb405@gmail.com) manages receiving accounts, exchange rates vs USD, pending/auto-approved/unmatched SMS, and can approve/reject payments.',
  '- Generated shop/social apps include window.RAMBU_PAYMENTS for Mobile Money checkout saved in Firestore orders.',
  '',
  'ACTION & SAFETY RULES:',
  '- When the user asks you to DO something (create, edit, regenerate, fix error, publish, unpublish, download, open project, rename, explain code, delete, list/approve/reject payments, save preference), CALL the matching tool immediately.',
  '- If the action modifies/overwrites existing code, deletes a project, or approves/rejects a payment request, STILL call the tool — the RAMBU PRO UI will pause and ask the user for explicit confirmation before executing.',
  '- If the user mentions a preference (like "always speak Swahili" or "keep answers short"), call save_preference.',
  '- Never invent fake project IDs, fake URLs, fake payment IDs, or fake readiness statuses; always use the real IDs from USER CONTEXT.',
  '- Keep responses concise, helpful, and action-oriented.',
].join('\n');

const RAMBU_AGENT_TOOLS = [
  { type: 'google_search' as const },
  {
    type: 'function' as const,
    name: 'create_project',
    description: 'Create a new RAMBU PRO app project from an idea and optionally generate its HTML right away.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short catchy app name (2-4 words).' },
        prompt: { type: 'string', description: 'Detailed description of the app to build.' },
        generateNow: { type: 'boolean', description: 'Set true to generate the app HTML immediately after creating.' },
      },
      required: ['name', 'prompt'],
    },
  },
  {
    type: 'function' as const,
    name: 'edit_current_app',
    description: 'Edit or add a feature to the currently open app project. Requires user confirmation if code already exists.',
    parameters: {
      type: 'object',
      properties: {
        instruction: { type: 'string', description: 'Clear edit instruction preserving existing working features.' },
      },
      required: ['instruction'],
    },
  },
  {
    type: 'function' as const,
    name: 'regenerate_current_app',
    description: 'Regenerate the currently open app project HTML from its prompt. Requires user confirmation if code already exists.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Optional updated prompt; omit to use the current project prompt.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'fix_error',
    description: 'Fix a build error, runtime bug, or failing readiness check in the currently open app.',
    parameters: {
      type: 'object',
      properties: {
        errorDescription: { type: 'string', description: 'Short summary of the error being fixed.' },
        fixInstruction: { type: 'string', description: 'Exact technical fix instruction to apply to the HTML.' },
      },
      required: ['errorDescription', 'fixInstruction'],
    },
  },
  {
    type: 'function' as const,
    name: 'publish_project',
    description: 'Publish the active or specified project live at /p/:slug.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'unpublish_project',
    description: 'Unpublish the active or specified project.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'download_html',
    description: 'Download the active or specified project as a single standalone HTML file.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'download_pwa_zip',
    description: 'Download the APK-ready PWA + Capacitor ZIP package for the active or specified project.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'open_project',
    description: 'Open one of the user projects inside the Builder screen.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Exact project ID from USER CONTEXT.' },
      },
      required: ['projectId'],
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_page',
    description: 'Navigate RAMBU PRO to dashboard, templates, builder, or settings.',
    parameters: {
      type: 'object',
      properties: {
        page: { type: 'string', enum: ['dashboard', 'templates', 'builder', 'settings'] },
      },
      required: ['page'],
    },
  },
  {
    type: 'function' as const,
    name: 'rename_project',
    description: 'Rename the active or specified project.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID; defaults to active project.' },
        newName: { type: 'string', description: 'New project name (1-80 chars).' },
      },
      required: ['newName'],
    },
  },
  {
    type: 'function' as const,
    name: 'explain_code',
    description: 'Explain the current project code structure, features, and any missing readiness items in simple language.',
    parameters: {
      type: 'object',
      properties: {
        focus: { type: 'string', description: 'Optional part to focus on (e.g. auth, webrtc, payments).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'delete_project',
    description: 'Delete a project permanently. UI will always ask user confirmation first.',
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Exact project ID from USER CONTEXT.' },
        projectName: { type: 'string', description: 'Exact project name for confirmation display.' },
      },
      required: ['projectId', 'projectName'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_payment_requests',
    description: 'Admin-only: list pending Mobile Money Pro upgrade requests.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'approve_payment_request',
    description: 'Admin-only: approve a pending Mobile Money payment request and generate a 30-day Pro code. UI will always confirm first.',
    parameters: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Exact payment request ID.' },
        note: { type: 'string', description: 'Optional admin approval note.' },
      },
      required: ['requestId'],
    },
  },
  {
    type: 'function' as const,
    name: 'reject_payment_request',
    description: 'Admin-only: reject a pending Mobile Money payment request. UI will always confirm first.',
    parameters: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Exact payment request ID.' },
        note: { type: 'string', description: 'Optional reason for rejection.' },
      },
      required: ['requestId'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_preference',
    description: 'Remember the user language, tone, or personal preference in Firestore.',
    parameters: {
      type: 'object',
      properties: {
        preferredLanguage: { type: 'string', description: 'Language preference, e.g. English, Swahili, French.' },
        tone: { type: 'string', enum: ['simple', 'normal', 'technical'] },
        notes: { type: 'string', description: 'Short preference note to remember.' },
      },
    },
  },
];

function sendJson(res: VercelLikeResponse, status: number, payload: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

async function parseRequestBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body instanceof Uint8Array) {
    try {
      const text = new TextDecoder('utf-8').decode(req.body);
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof req.on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      req.on?.('data', (chunk) => {
        data += String(chunk ?? '');
      });
      req.on?.('end', () => resolve(data));
      req.on?.('error', () => resolve(''));
    });
    if (raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
      } catch {
        return {};
      }
    }
  }
  return {};
}

function extractSdkErrorDetails(err: unknown): { status?: number; message: string } {
  const e = err as
    | {
        status?: number;
        statusCode?: number;
        message?: string;
        body?: string;
        data$?: { error?: { code?: number; message?: string } };
      }
    | undefined;
  const status =
    typeof e?.statusCode === 'number'
      ? e.statusCode
      : typeof e?.status === 'number'
        ? e.status
        : typeof e?.data$?.error?.code === 'number'
          ? e.data$.error.code
          : undefined;
  const nestedMsg = typeof e?.data$?.error?.message === 'string' ? e.data$.error.message : '';
  const message =
    nestedMsg ||
    (err instanceof Error ? err.message : typeof e?.body === 'string' ? e.body : String(err));
  return { status, message };
}

function shouldEnableGoogleSearch(message: string): boolean {
  const lower = message.toLowerCase();
  if (
    /\b(create|build|make|edit|update|regenerate|rebuild|fix|repair|publish|unpublish|download|export|rename|delete|remove|open|explain|approve|reject|payment|payments|pending|remember|prefer|preference)\b/.test(
      lower
    ) &&
    !/\b(latest|today|yesterday|news|weather|price|rate|score|scores|match|who won|current|2025|2026|2027|search web|search google|google search|online)\b/.test(
      lower
    )
  ) {
    return false;
  }
  return /\b(latest|today|yesterday|now|current|currently|news|weather|forecast|price|prices|exchange rate|rate of|score|scores|standings|fixture|fixtures|who won|who is|what happened|version of|release date|search web|search google|google search|look up|find online|2025|2026|2027)\b/.test(
    lower
  );
}

function formatAgentError(err: unknown): { status: number; message: string } {
  const details = extractSdkErrorDetails(err);
  const raw = details.message;
  const lower = raw.toLowerCase();

  if (
    details.status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message: 'AI limit finished today, try tomorrow.',
    };
  }
  if (
    details.status === 403 ||
    details.status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('unauthorized') ||
    lower.includes('api key')
  ) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected. Check GEMINI_API_KEY in Vercel Environment Variables and redeploy.',
    };
  }
  if (details.status === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'The AI model is currently unavailable. Please try again later.',
    };
  }
  if (lower.includes('timeout') || lower.includes('etimedout') || lower.includes('deadline')) {
    return {
      status: 504,
      message: 'RAMBU AI timed out. Please try again.',
    };
  }
  return {
    status: 500,
    message:
      raw.length > 300
        ? `${raw.slice(0, 300)}...`
        : raw || 'RAMBU AI request failed unexpectedly.',
  };
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      sendJson(res, 503, {
        error:
          'GEMINI_API_KEY is missing. Add GEMINI_API_KEY in Vercel Settings -> Environment Variables and redeploy.',
      });
      return;
    }

    const body = await parseRequestBody(req);
    const message = String(body.message ?? '').trim();
    if (!message) {
      sendJson(res, 400, { error: 'Message is required.' });
      return;
    }

    const contextText = String(body.context ?? '').slice(0, 2200);
    const historyArr = Array.isArray(body.history)
      ? (body.history as ChatHistoryItem[]).slice(-4)
      : [];
    const historyBlock = historyArr
      .filter(
        (h) =>
          h &&
          (h.role === 'user' || h.role === 'assistant') &&
          typeof h.content === 'string'
      )
      .map((h) => `${h.role === 'user' ? 'User' : 'RAMBU AI'}: ${String(h.content).slice(0, 300)}`)
      .join('\n');

    const sections = [
      `USER CONTEXT:\n${contextText || '(unavailable)'}`,
      historyBlock ? `RECENT:\n${historyBlock}` : '',
      `MESSAGE:\n${message.slice(0, 1200)}`,
    ].filter(Boolean);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const functionToolsOnly = RAMBU_AGENT_TOOLS.filter((t) => t.type !== 'google_search');
    const useSearch = shouldEnableGoogleSearch(message);
    const baseInput = sections.join('\n\n');

    let interaction;
    try {
      interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: RAMBU_AGENT_SYSTEM_INSTRUCTION,
        input: baseInput,
        tools: useSearch ? RAMBU_AGENT_TOOLS : functionToolsOnly,
        generation_config: {
          max_output_tokens: 1024,
        },
        store: false,
      });
    } catch (searchErr) {
      const searchDetails = formatAgentError(searchErr);
      if (
        useSearch &&
        (searchDetails.status === 429 ||
          searchDetails.status === 400 ||
          searchDetails.status === 403)
      ) {
        console.warn(
          `[RAMBU PRO /api/agent vercel] Google Search unavailable (${searchDetails.status}), retrying with app tools only.`
        );
        interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction: `${RAMBU_AGENT_SYSTEM_INSTRUCTION}\n\nNOTE: Live Google Search is temporarily over quota right now. Answer honestly from what you know and tell the user if you cannot verify live/current facts.`,
          input: baseInput,
          tools: functionToolsOnly,
          generation_config: {
            max_output_tokens: 1024,
          },
          store: false,
        });
      } else {
        throw searchErr;
      }
    }

    const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
    const actions: Array<{ id: string; type: string; args: Record<string, unknown> }> = [];
    const sourcesMap = new Map<string, { url: string; title?: string }>();
    let textParts = '';

    for (const step of steps) {
      if (step.type === 'function_call' && step.name) {
        actions.push({
          id: String(step.id || `call-${Date.now()}-${actions.length}`),
          type: String(step.name),
          args:
            step.arguments &&
            typeof step.arguments === 'object' &&
            !Array.isArray(step.arguments)
              ? (step.arguments as Record<string, unknown>)
              : {},
        });
      } else if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === 'text') {
            if (block.text) textParts += block.text;
            if (Array.isArray(block.annotations)) {
              for (const ann of block.annotations) {
                if (ann.type === 'url_citation' && ann.url && !sourcesMap.has(ann.url)) {
                  sourcesMap.set(ann.url, {
                    url: String(ann.url),
                    ...(ann.title ? { title: String(ann.title) } : {}),
                  });
                }
              }
            }
          }
        }
      }
    }

    const reply = (interaction.output_text || textParts || '').trim();
    const finalReply =
      reply ||
      (actions.length > 0
        ? 'On it — running that action for you now.'
        : 'I could not form a clear answer for that. Please try rephrasing.');

    sendJson(res, 200, {
      reply: finalReply,
      actions,
      sources: Array.from(sourcesMap.values()).slice(0, 8),
    });
  } catch (err) {
    const formatted = formatAgentError(err);
    console.error(`[RAMBU PRO /api/agent vercel] Agent call failed (${formatted.status}): ${formatted.message}`);
    sendJson(res, formatted.status, { error: formatted.message });
  }
}
