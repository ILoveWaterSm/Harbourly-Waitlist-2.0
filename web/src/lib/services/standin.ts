/**
 * Whether test stand-ins and the test login may run here. Off unless TEST_LOGIN is set (or this is `next dev`),
 * and always off on the live site, so a missing key there is an error and never an open door.
 */
export const standInsAllowed = () =>
  process.env.VERCEL_ENV !== 'production' && (process.env.TEST_LOGIN === '1' || process.env.NODE_ENV === 'development');

/** The real service when its keys are set, the stand-in where that is allowed, an error otherwise. */
export function pick<T>(service: string, keys: Record<string, string | undefined>, real: () => T, standIn: () => T): T {
  const missing = Object.keys(keys).filter((k) => !keys[k]);
  if (!missing.length) return real();
  if (missing.length < Object.keys(keys).length || !standInsAllowed()) throw new Error(`${service} is not set up: ${missing.join(', ')} missing`);
  return standIn();
}

/** This app's own address, for links back from other sites. Stand-ins are on this site, so they can do without. */
export function siteUrl() {
  const url = process.env.APP_URL?.replace(/\/$/, '');
  if (!url && !standInsAllowed()) throw new Error('APP_URL is not set');
  return url ?? '';
}
