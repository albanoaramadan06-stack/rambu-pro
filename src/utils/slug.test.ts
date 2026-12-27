import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureUniqueSlug, filterProjects, formatRelativeTime, generateSlug } from './slug';
import type { ProjectRecord } from '../types';

test('generateSlug normalizes text and respects explicit suffix', () => {
  assert.equal(generateSlug('VaultPay Wallet App!', 'ab12'), 'vaultpay-wallet-app-ab12');
  assert.equal(generateSlug('   ', 'ff00'), 'rambu-app-ff00');
});

test('ensureUniqueSlug appends counter when collision occurs', () => {
  const existing = ['wallet-app', 'wallet-app-2'];
  assert.equal(ensureUniqueSlug('wallet-app', existing), 'wallet-app-3');
  assert.equal(ensureUniqueSlug('shop-drop', existing), 'shop-drop');
});

test('filterProjects matches name, prompt, and slug case-insensitively', () => {
  const list: ProjectRecord[] = [
    {
      id: '1',
      user_id: 'u1',
      name: 'PulseFeed',
      prompt: 'Social creator feed',
      code_html: '',
      is_published: true,
      slug: 'pulsefeed-a1',
      created_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-26T10:00:00Z',
    },
    {
      id: '2',
      user_id: 'u1',
      name: 'VaultPay',
      prompt: 'Finance wallet cards',
      code_html: '',
      is_published: false,
      slug: null,
      created_at: '2026-12-26T10:00:00Z',
      updated_at: '2026-12-26T10:00:00Z',
    },
  ];
  assert.equal(filterProjects(list, 'wallet').length, 1);
  assert.equal(filterProjects(list, 'pulsefeed-a1')[0].id, '1');
  assert.equal(filterProjects(list, '   ').length, 2);
});

test('formatRelativeTime formats seconds, minutes, hours, and days', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(formatRelativeTime('2026-12-26T11:59:40Z', now), 'Just now');
  assert.equal(formatRelativeTime('2026-12-26T11:45:00Z', now), '15m ago');
  assert.equal(formatRelativeTime('2026-12-26T09:00:00Z', now), '3h ago');
  assert.equal(formatRelativeTime('2026-12-24T12:00:00Z', now), '2d ago');
});
