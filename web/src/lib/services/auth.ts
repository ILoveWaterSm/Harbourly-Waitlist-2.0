import { createClient } from '@supabase/supabase-js';
import { standInAuth } from './auth.standin';
import { pick } from './standin';

/**
 * Sign-in: who has which password or Google account. Supabase Auth holds them. Everything else about being
 * signed in (sessions, emailed links, limits) is in lib/session.ts and lib/links.ts, and works the same with either version.
 */
export type Auth = {
  /** A new sign-in that still has to prove its email. */
  createUser(email: string, password: string): Promise<{ id: string } | 'taken' | 'weak'>;
  /** Null for a wrong password and for an unknown email alike. */
  checkPassword(email: string, password: string): Promise<'ok' | 'unverified' | null>;
  setPassword(id: string, password: string): Promise<'ok' | 'weak'>;
  confirmEmail(id: string): Promise<void>;
  /** Moves a sign-in to an address that has been proven. */
  changeEmail(id: string, email: string): Promise<'ok' | 'taken'>;
  /** Where to send the browser, and a secret this browser keeps until it comes back. */
  startGoogle(returnTo: string): Promise<{ url: string; verifier: string }>;
  finishGoogle(code: string, verifier: string): Promise<{ id: string } | null>;
};

/** `ip` is passed on so Supabase counts attempts per visitor, not all against our server. */
export const auth = (ip: string): Auth => {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return pick('Sign-in', { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key }, () => supabaseAuth(url!, key!, ip), standInAuth);
};

const FLOW = 'google';
export function supabaseAuth(url: string, key: string, ip: string): Auth {
  // A fresh client each time: supabase-js remembers who signed in, and that must never leak between requests.
  const client = (kept = new Map<string, string>()) => ({ kept, auth: createClient(url, key, {
    global: { headers: { 'Sb-Forwarded-For': ip } },
    auth: {
      flowType: 'pkce', storageKey: FLOW, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
      storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) },
    },
  }).auth });
  return {
    async createUser(email, password) {
      const { data, error } = await client().auth.admin.createUser({ email, password, email_confirm: false });
      if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return 'taken';
      if (error?.code === 'weak_password') return 'weak';
      if (error) throw error;
      return { id: data.user.id };
    },
    async checkPassword(email, password) {
      const { auth } = client(), { error } = await auth.signInWithPassword({ email, password });
      if (error?.code === 'invalid_credentials') return null;
      if (error?.code === 'email_not_confirmed') return 'unverified';
      if (error) throw error;
      await auth.signOut({ scope: 'local' });   // we only wanted the answer; our own session follows
      return 'ok';
    },
    async setPassword(id, password) {
      const { error } = await client().auth.admin.updateUserById(id, { password });
      if (error?.code === 'weak_password') return 'weak';
      if (error) throw error;
      return 'ok';
    },
    async confirmEmail(id) {
      const { error } = await client().auth.admin.updateUserById(id, { email_confirm: true });
      if (error) throw error;
    },
    async changeEmail(id, email) {
      const { error } = await client().auth.admin.updateUserById(id, { email, email_confirm: true });
      if (error?.code === 'email_exists' || error?.code === 'user_already_exists') return 'taken';
      if (error) throw error;
      return 'ok';
    },
    async startGoogle(returnTo) {
      const { auth, kept } = client();
      const { data, error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnTo, skipBrowserRedirect: true } });
      const verifier = kept.get(`${FLOW}-code-verifier`);
      if (error || !data.url || !verifier) throw error ?? new Error('Google sign-in could not start');
      return { url: data.url, verifier };
    },
    async finishGoogle(code, verifier) {
      const { auth } = client(new Map([[`${FLOW}-code-verifier`, verifier]]));
      const { data, error } = await auth.exchangeCodeForSession(code);
      if (error) { console.error('Google sign-in failed', error.code); return null; }
      await auth.signOut({ scope: 'local' });
      return { id: data.user.id };
    },
  };
}
