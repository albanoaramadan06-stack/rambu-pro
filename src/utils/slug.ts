import type { ProjectRecord } from '../types';

export function generateSlug(input: string, randomSuffix?: string): string {
  const base = (input ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');

  const cleanBase = base || 'rambu-app';
  if (randomSuffix !== undefined) {
    const cleanSuffix = randomSuffix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    return cleanSuffix ? `${cleanBase}-${cleanSuffix}` : cleanBase;
  }

  const bytes = new Uint8Array(3);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${cleanBase}-${suffix}`;
}

export function ensureUniqueSlug(desired: string, existingSlugs: Iterable<string>): string {
  const set = new Set<string>();
  for (const s of existingSlugs) {
    if (s) set.add(s.toLowerCase());
  }
  const base = desired
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'rambu-app';

  if (!set.has(base)) return base;
  let counter = 2;
  while (set.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function filterProjects(projects: ProjectRecord[], query: string): ProjectRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return projects;
  return projects.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.prompt.toLowerCase().includes(q) ||
      (p.slug && p.slug.toLowerCase().includes(q))
  );
}

export function formatRelativeTime(isoDate: string, nowMs = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(parsed).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatByteSize(text: string): string {
  const bytes = new TextEncoder().encode(text ?? '').length;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
