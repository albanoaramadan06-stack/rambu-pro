import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AGENT_PREFERENCES,
  clampAgentJson,
  evaluateActionConfirmation,
  formatAgentContextSummary,
  normalizeIncomingAction,
  safeCodeExcerpt,
  sanitizeHttpUrl,
} from './rambuAgent';

test('evaluateActionConfirmation strictly guards delete, payment actions, and code overwrites', () => {
  assert.equal(
    evaluateActionConfirmation('delete_project', false, { projectName: 'Shop' })
      .requiresConfirmation,
    true
  );
  assert.equal(
    evaluateActionConfirmation('approve_payment_request', false, { requestId: 'req-1' })
      .requiresConfirmation,
    true
  );
  assert.equal(
    evaluateActionConfirmation('reject_payment_request', false, { requestId: 'req-1' })
      .requiresConfirmation,
    true
  );
  assert.equal(
    evaluateActionConfirmation('edit_current_app', true).requiresConfirmation,
    true
  );
  assert.equal(
    evaluateActionConfirmation('regenerate_current_app', true).requiresConfirmation,
    true
  );
  assert.equal(
    evaluateActionConfirmation('fix_error', true).requiresConfirmation,
    true
  );

  // When no code exists yet, editing/generating doesn't overwrite existing code
  assert.equal(
    evaluateActionConfirmation('edit_current_app', false).requiresConfirmation,
    false
  );
  // Safe read/non-destructive actions run immediately
  assert.equal(
    evaluateActionConfirmation('explain_code', true).requiresConfirmation,
    false
  );
  assert.equal(
    evaluateActionConfirmation('download_html', true).requiresConfirmation,
    false
  );
  assert.equal(
    evaluateActionConfirmation('publish_project', true).requiresConfirmation,
    false
  );
});

test('normalizeIncomingAction validates allowed tool names and sets pending_confirm status', () => {
  assert.equal(normalizeIncomingAction({ type: 'drop_database' }, true), null);

  const del = normalizeIncomingAction(
    { id: 'a1', type: 'delete_project', args: { projectId: 'p1', projectName: 'Demo' } },
    true
  );
  assert.ok(del);
  assert.equal(del.status, 'pending_confirm');
  assert.equal(del.requiresConfirmation, true);
  assert.ok(del.confirmationReason?.includes('Demo'));

  const ren = normalizeIncomingAction(
    { id: 'a2', type: 'rename_project', args: { newName: 'StreamPulse 2' } },
    true
  );
  assert.ok(ren);
  assert.equal(ren.status, 'running');
  assert.equal(ren.requiresConfirmation, false);
});

test('formatAgentContextSummary includes user, plan, projects, readiness, errors, and truncated code', () => {
  const bigHtml = `<!DOCTYPE html><html>${'x'.repeat(8000)}</html>`;
  const excerpt = safeCodeExcerpt(bigHtml, 2000);
  assert.ok(excerpt.includes('[truncated'));
  assert.ok(excerpt.length < 2100);

  const summary = formatAgentContextSummary({
    userName: 'Albano',
    userEmail: 'albano@example.com',
    isAdmin: false,
    isPro: false,
    remainingFreeToday: 2,
    freeDailyLimit: 3,
    proUntil: null,
    currentPage: 'builder',
    projects: [
      {
        id: 'proj-1',
        name: 'StreamPulse',
        is_published: true,
        slug: 'social-app',
        hasCode: true,
        codeLength: 50000,
        updated_at: '2026-12-27T00:00:00.000Z',
      },
    ],
    activeProject: {
      id: 'proj-1',
      name: 'StreamPulse',
      prompt: 'Live streaming social app',
      code_html: '<html>ok</html>',
      is_published: true,
      slug: 'social-app',
    },
    readinessChecks: [
      { id: 'auth', label: 'Auth', state: 'ready', detail: 'Google + Email ready' },
    ],
    lastError: 'TypeError: split failed',
    preferences: { ...DEFAULT_AGENT_PREFERENCES, preferred_language: 'Swahili', tone: 'simple' },
  });

  assert.ok(summary.includes('Albano'));
  assert.ok(summary.includes('FREE (2/3 generations left today)'));
  assert.ok(summary.includes('StreamPulse'));
  assert.ok(summary.includes('Auth: ready'));
  assert.ok(summary.includes('TypeError: split failed'));
  assert.ok(summary.includes('Swahili'));
});

test('clampAgentJson and sanitizeHttpUrl guard payloads and URLs safely', () => {
  assert.equal(clampAgentJson([{ ok: true }], 100), '[{"ok":true}]');
  assert.equal(clampAgentJson({ big: 'a'.repeat(500) }, 50), '[]');
  assert.equal(sanitizeHttpUrl('https://example.com/a'), 'https://example.com/a');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
});
