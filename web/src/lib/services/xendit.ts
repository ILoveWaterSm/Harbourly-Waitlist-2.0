import { createHash, timingSafeEqual } from 'node:crypto';
import { MINUTE } from '../time';
import { BadMessage, type Message, type Payments, type Sent } from './payments';

/** Xendit's shortest life for a payment page is 10 minutes, so near the end it can outlast the hold. Letting go of the hold closes it. */
const SHORTEST = 11 * MINUTE;
/** Xendit counts in pesos, we count in centavos. Only two-decimal currencies come this way. */
const UNIT = 100;

type Session = {
  payment_session_id: string; reference_id: string; status: 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'CANCELED';
  amount: number; currency: string; payment_link_url?: string; payment_id?: string | null; payment_request_id?: string | null;
};
type XRefund = { id: string; status: string; reference_id?: string | null; failure_code?: string | null };
const refundState = (r: XRefund): Sent => {
  if (!r.id || !r.status) throw new Error('Xendit answered without a refund');
  return { ref: r.id, state: r.status === 'SUCCEEDED' ? 'sent' : r.status === 'FAILED' || r.status === 'CANCELLED' ? 'failed' : 'waiting', why: r.failure_code ?? undefined };
};
type XTransfer = { transfer_id: string; reference: string; status: string };
const transferState = (t: XTransfer): Sent => {
  if (!t.transfer_id || !t.status) throw new Error('Xendit answered without a transfer');
  return { ref: t.transfer_id, state: t.status === 'SUCCESSFUL' ? 'sent' : t.status === 'FAILED' ? 'failed' : 'waiting' };
};
/** What a session means for us. Null while it can still be paid. The same id each time, so hearing it twice counts once. */
const tell = (s: Session): Message | null => (s.status === 'ACTIVE' ? null : {
  id: `${s.payment_session_id}:${s.status}`, about: s.status === 'COMPLETED' ? 'paid' : 'expired', payment: s.reference_id, ref: s.payment_session_id,
  charge: s.payment_request_id ?? s.payment_id ?? null, amount: Math.round(s.amount * UNIT), currency: s.currency,
});
const digest = (s: string) => createHash('sha256').update(s).digest();

/** Xendit Payment Sessions, hosted page (docs.xendit.co, "Create a session"). `account` is Harbourly's own account id, which payouts are moved from. */
export function xenditPayments(key: string, webhookToken: string, account: string, base = 'https://api.xendit.co'): Payments {
  async function call<T = Session>(method: 'GET' | 'POST', path: string, body?: object, once?: string) {
    const res = await fetch(base + path, {
      method, signal: AbortSignal.timeout(10_000), body: body && JSON.stringify(body),
      headers: { Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'), ...(body && { 'Content-Type': 'application/json' }), ...(once && { 'idempotency-key': once }) },
    });
    const answer = await res.json().catch(() => ({})) as T & { error_code?: string };
    return { ok: res.ok, status: res.status, code: answer.error_code, answer, failed: new Error(`Xendit answered ${res.status} ${answer.error_code ?? ''}`) };
  }
  const look = async (ref: string) => {
    const r = await call('GET', `/sessions/${encodeURIComponent(ref)}`);
    if (!r.ok) throw r.failed;
    return r.answer;
  };
  return {
    name: 'xendit',
    async open({ id, amount, currency, title, until, doneUrl, stoppedUrl }) {
      const r = await call('POST', '/sessions', {
        reference_id: id, session_type: 'PAY', mode: 'PAYMENT_LINK', amount: amount / UNIT, currency, country: 'PH', description: title,
        expires_at: new Date(Math.max(until.getTime(), Date.now() + SHORTEST)).toISOString(), success_return_url: doneUrl, cancel_return_url: stoppedUrl,
      });
      if (!r.ok || !r.answer.payment_link_url) throw r.failed;
      return { ref: r.answer.payment_session_id, url: r.answer.payment_link_url };
    },
    async close(ref) {
      const r = await call('POST', `/sessions/${encodeURIComponent(ref)}/cancel`);
      if (r.ok) return 'closed';
      if (r.code !== 'INVALID_SESSION_STATUS') throw r.failed;
      const ended = tell(await look(ref));
      if (!ended) throw r.failed;
      return ended.about === 'paid' ? ended : 'closed';
    },
    /** Moves the coach's share to their own Xendit account (xenPlatform). Our id is the transfer's reference, which Xendit takes once. */
    async payout({ id, account: to, amount }) {
      const made = await call<XTransfer>('GET', `/transfers/reference=${encodeURIComponent(id)}`);
      if (made.ok) return transferState(made.answer);
      if (made.status !== 404) throw made.failed;          // not sure there is none, so don't make one
      const r = await call<XTransfer>('POST', '/transfers', { reference: id, amount: amount / UNIT, source_user_id: account, destination_user_id: to });
      if (!r.ok) throw r.failed;
      return transferState(r.answer);
    },
    async refund({ id, charge, amount, currency, ref }) {
      const get = async <T>(path: string) => { const r = await call<T>('GET', path); if (!r.ok) throw r.failed; return r.answer; };
      if (ref) return refundState(await get<XRefund>(`/refunds/${encodeURIComponent(ref)}`));
      // One we made earlier and never heard back about, before making another.
      const made = (await get<{ data?: XRefund[] }>(`/refunds?payment_request_id=${encodeURIComponent(charge)}&limit=100`)).data?.find((r) => r.reference_id === id);
      if (made) return refundState(made);
      const r = await call<XRefund>('POST', '/refunds', { payment_request_id: charge, reference_id: id, amount: amount / UNIT, currency, reason: 'CANCELLATION' }, `refund-${id}`);
      if (!r.ok) throw r.failed;
      return refundState(r.answer);
    },
    /** Xendit proves itself with a fixed secret, not a signature over the message. So the message is only a nudge, and what counts is asked for. */
    async read(body, headers) {
      if (!timingSafeEqual(digest(headers.get('x-callback-token') ?? ''), digest(webhookToken))) throw new BadMessage('Wrong token');
      const message = JSON.parse(body) as { event?: string; data?: Partial<Session> };
      if (!message.event?.startsWith('payment_session.')) return null;
      if (!message.data?.payment_session_id) throw new Error('Xendit message without a session id');
      return tell(await look(message.data.payment_session_id));
    },
  };
}
