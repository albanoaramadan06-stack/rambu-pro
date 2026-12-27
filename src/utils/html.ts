/**
 * Strips markdown code fences and any leading conversational preamble before <!DOCTYPE html> or <html>.
 */
export function stripMarkdownFences(raw: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';

  const exactFenced = trimmed.match(/^```(?:html|htm|xml)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i);
  if (exactFenced) {
    return exactFenced[1].trim();
  }

  // Handle fenced block embedded inside short surrounding text
  const embeddedFence = trimmed.match(/```(?:html|htm)?\s*\r?\n([\s\S]*?)```/i);
  if (embeddedFence && embeddedFence[1].includes('<')) {
    return embeddedFence[1].trim();
  }

  const withoutOpen = trimmed.replace(/^```(?:html|htm|xml)?\s*\r?\n/i, '');
  const withoutClose = withoutOpen.replace(/\r?\n```\s*$/i, '').trim();

  const doctypeIdx = withoutClose.search(/<!doctype\s+html/i);
  if (doctypeIdx >= 0) {
    const endHtmlIdx = withoutClose.toLowerCase().lastIndexOf('</html>');
    if (endHtmlIdx > doctypeIdx) {
      return withoutClose.slice(doctypeIdx, endHtmlIdx + 7).trim();
    }
    return withoutClose.slice(doctypeIdx).trim();
  }

  const htmlIdx = withoutClose.search(/<html[\s>]/i);
  if (htmlIdx >= 0) {
    const endHtmlIdx = withoutClose.toLowerCase().lastIndexOf('</html>');
    if (endHtmlIdx > htmlIdx) {
      return withoutClose.slice(htmlIdx, endHtmlIdx + 7).trim();
    }
    return withoutClose.slice(htmlIdx).trim();
  }

  return withoutClose;
}

export function isValidHtmlDocument(html: string): boolean {
  const normalized = (html ?? '').trim().toLowerCase();
  if (normalized.length < 20) return false;
  return (
    normalized.includes('<!doctype') ||
    normalized.includes('<html') ||
    normalized.includes('<body') ||
    (normalized.includes('<div') && normalized.includes('</div>'))
  );
}

export function extractHtmlTitle(html: string): string | null {
  if (!html) return null;
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const text = match[1].replace(/\s+/g, ' ').trim();
  return text || null;
}

export function countCodeLines(html: string): number {
  if (!html) return 0;
  return html.split(/\r?\n/).length;
}
