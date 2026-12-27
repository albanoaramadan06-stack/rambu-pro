import type { ChatMessageRecord, GeminiModelId } from '../types';
import { stripMarkdownFences } from '../utils/html';
import {
  buildFallbackAppHtml,
  deriveAppNameFromPrompt,
  detectFallbackKind,
} from '../utils/fallbackHtml';
import {
  inferItemKind,
  injectFirebaseRuntime,
  sanitizeFirebaseAppId,
  shouldIncludeStorage,
} from '../utils/firebaseInjector';
import firebaseConfig from '../../firebase-applet-config.json';

export interface GenerateAppRequest {
  prompt: string;
  model: GeminiModelId;
  currentHtml?: string;
  history?: Pick<ChatMessageRecord, 'role' | 'content'>[];
  appId?: string;
  appName?: string;
}

export interface GenerateAppResponse {
  html: string;
  model: GeminiModelId;
  usedFallback?: boolean;
}

function finalizeWithFirebase(html: string, req: GenerateAppRequest): string {
  const kind = detectFallbackKind(req.prompt);
  const appName = req.appName?.trim() || deriveAppNameFromPrompt(req.prompt, kind);
  const appId = sanitizeFirebaseAppId(req.appId || `${kind}-${appName}`);
  const includeStorage = kind === 'football' ? false : shouldIncludeStorage(req.prompt, html);

  return injectFirebaseRuntime(html, {
    appId,
    appName,
    prompt: req.prompt,
    firebaseConfig,
    kind: inferItemKind(req.prompt),
    includeStorage,
  });
}

export async function generateAppHtml(
  req: GenerateAppRequest,
  signal?: AbortSignal
): Promise<GenerateAppResponse> {
  if (detectFallbackKind(req.prompt) === 'football') {
    return {
      html: finalizeWithFirebase(buildFallbackAppHtml(req.prompt), req),
      model: req.model,
    };
  }

  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 45000);

  const onCallerAbort = () => timeoutController.abort();
  if (signal) {
    if (signal.aborted) {
      globalThis.clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  try {
    const response = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: timeoutController.signal,
      body: JSON.stringify({
        prompt: req.prompt,
        model: req.model,
        currentHtml: req.currentHtml || '',
        history: (req.history ?? []).slice(-6),
      }),
    });

    let payload: { html?: string; model?: string; error?: string } = {};
    try {
      payload = (await response.json()) as { html?: string; model?: string; error?: string };
    } catch (parseErr) {
      throw new Error(
        `Could not parse /api/generate response (HTTP ${response.status}): ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`
      );
    }

    if (!response.ok) {
      throw new Error(payload.error || `Generation failed (HTTP ${response.status}).`);
    }

    const cleaned = stripMarkdownFences(payload.html ?? '');
    if (!cleaned) {
      throw new Error('The model returned empty HTML.');
    }

    return {
      html: finalizeWithFirebase(cleaned, req),
      model: payload.model === 'gemini-2.5-flash' ? 'gemini-2.5-flash' : 'gemini-2.5-pro',
    };
  } catch (err) {
    if (signal?.aborted && !timedOut) {
      throw err;
    }
    const loggedError = timedOut
      ? new Error('Gemini generation timed out after 45 seconds.')
      : err;
    console.error(
      '[RAMBU PRO] Gemini generation failed — using built-in template fallback:',
      loggedError
    );
    return {
      html: finalizeWithFirebase(buildFallbackAppHtml(req.prompt), req),
      model: req.model,
      usedFallback: true,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onCallerAbort);
    }
  }
}
