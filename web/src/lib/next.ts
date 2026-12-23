const OWN_STEPS = /^\/(login|logout|signup|auth|verify-email|forgot-password|reset-password|terms\/accept|suspended|closing)(\/|\?|#|$)/;

/** A page on this site to go on to after logging in, or null. Anything else (other sites, odd addresses, the login pages) is dropped. */
export function safeNext(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 500) return null;
  let url: URL;
  try { url = new URL(value, 'https://here.invalid'); } catch { return null; }
  const path = url.pathname + url.search + url.hash;
  // Checked again after tidying: "/.//evil.com" tidies into "//evil.com", which a browser reads as another site.
  if (url.origin !== 'https://here.invalid' || /^\/[/\\]/.test(path) || path === '/' || OWN_STEPS.test(path)) return null;
  return path;
}
export const withNext = (path: string, next: string | null) => (next ? `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}` : path);
