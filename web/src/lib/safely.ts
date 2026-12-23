import 'server-only';
import { unstable_rethrow } from 'next/navigation';

/** Turns a failure on our side into words on the form, so nothing typed is lost. Redirects pass through. */
export async function safely<T extends object>(work: () => Promise<T>): Promise<T | { error: string }> {
  try { return await work(); } catch (e) {
    unstable_rethrow(e);
    console.error(e);
    return { error: 'Something went wrong on our side. Try again in a moment.' };
  }
}
