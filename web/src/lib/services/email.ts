import { standInEmail } from './email.standin';
import { pick } from './standin';

/** `key` makes sure one email is delivered once, however often it is sent. Throws if it should be tried again. */
export type Email = { send(m: { key: string; to: string; subject: string; html: string; text: string }): Promise<void> };
/** The address the waitlist emails already come from. */
const FROM = 'Harbourly <hello@harbourly.gg>', REPLY_TO = 'support@harbourly.gg';

export function email(): Email {
  const { RESEND_API_KEY: key } = process.env;
  return pick('Resend', { RESEND_API_KEY: key }, () => resendEmail(key!), standInEmail);
}

/** Resend's "Send email", written from its own package (resend 6.51). `base` is for tests. */
export function resendEmail(apiKey: string, base = 'https://api.resend.com'): Email {
  return {
    async send({ key, to, subject, html, text }) {
      const res = await fetch(`${base}/emails`, {
        method: 'POST', signal: AbortSignal.timeout(10_000), body: JSON.stringify({ from: FROM, to, reply_to: REPLY_TO, subject, html, text }),
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'harbourly-web', 'Idempotency-Key': key },
      });
      if (res.ok) return;
      const { name } = await res.json().catch(() => ({})) as { name?: string };
      // The same key with other words in it, such as "in 40 minutes" for "in 41": the first one was accepted.
      if (name === 'invalid_idempotent_request') return;
      throw new Error(`Resend answered ${res.status} ${name ?? ''}`);
    },
  };
}
