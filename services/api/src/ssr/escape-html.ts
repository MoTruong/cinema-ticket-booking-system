const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escape untrusted dynamic text before interpolating into SSR HTML body or attributes.
 * Prevents reflected and stored XSS in server-rendered share pages.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

/**
 * Allow only http(s) URLs in SSR href/src/og:image attributes (blocks javascript:/data: XSS).
 */
export function sanitizeHttpUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Resolve either an absolute http(s) URL or a safe root-relative path (e.g. "/posters/movie.jpg")
 * against a validated http(s) base URL, rejecting protocol-relative or unsafe schemes.
 */
export function resolveHttpUrl(
  rawUrl: string | null | undefined,
  baseUrl?: string | null,
): string | null {
  const direct = sanitizeHttpUrl(rawUrl);
  if (direct !== null) {
    return direct;
  }

  if (!rawUrl || !baseUrl) {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return null;
  }

  const safeBase = sanitizeHttpUrl(baseUrl);
  if (safeBase === null) {
    return null;
  }

  try {
    const base = new URL(safeBase);
    const resolved = new URL(trimmed, base);
    if (
      (resolved.protocol === 'http:' || resolved.protocol === 'https:') &&
      resolved.origin === base.origin
    ) {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}
