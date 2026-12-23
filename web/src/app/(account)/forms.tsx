'use client';
import { useState } from 'react';
import { Button, TextLink } from '@/components/Button';
import { PasswordField, TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { PASSWORD_HINT } from '@/lib/people';
import { withNext } from '@/lib/next';
import { acceptTerms, askForReset, logIn, setNewPassword, signUp, verifyEmail } from './actions';
import s from './account.module.css';
import { useForm } from './useForm';

const Next = ({ next }: { next: string | null }) => (next ? <input type="hidden" name="next" value={next} /> : null);

/** Email and password, for signing up and for logging in. */
export function EmailForm({ kind, next }: { kind: 'signup' | 'login'; next: string | null }) {
  const up = kind === 'signup', { state, busy, problems, form } = useForm(up ? signUp : logIn);
  return (
    <form {...form} className={s.form}>
      <Next next={next} />
      {state.error && <Notice warn>{state.error}</Notice>}
      <TextField label="Email" name="email" type="email" autoComplete={up ? 'email' : 'username'} autoCapitalize="none" spellCheck={false} error={problems.email} />
      <PasswordField label="Password" name="password" autoComplete={up ? 'new-password' : 'current-password'} hint={up ? PASSWORD_HINT : undefined} error={problems.password} />
      {!up && <p className={s.aside}><TextLink quiet href="/forgot-password">Forgot your password?</TextLink></p>}
      <Button type="submit" block busy={busy}>{up ? (busy ? 'Creating your account…' : 'Create account') : busy ? 'Logging in…' : 'Log in'}</Button>
      <p className={s.foot}>{up
        ? <>Already have an account? <TextLink href={withNext('/login', next)}>Log in</TextLink></>
        : <>New to Harbourly? <TextLink href={withNext('/signup', next)}>Sign up</TextLink></>}</p>
    </form>
  );
}

export function GoogleButton({ next }: { next: string | null }) {
  return (
    <form action="/auth/google" method="post">
      <Next next={next} />
      <Button type="submit" look="secondary" block>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.9 47 24.6z" />
          <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
        </svg>
        Continue with Google
      </Button>
    </form>
  );
}

export function VerifyForm({ token, next }: { token: string; next: string | null }) {
  const { state, busy, form } = useForm(verifyEmail);
  return (
    <form {...form} className={s.form}>
      <input type="hidden" name="token" value={token} /><Next next={next} />
      {state.error && <Notice warn>{state.error}</Notice>}
      <Button type="submit" block busy={busy}>{busy ? 'Verifying…' : 'Verify my email'}</Button>
    </form>
  );
}

export function ForgotForm() {
  const { state, busy, problems, form } = useForm(askForReset), [email, setEmail] = useState('');
  if (state.done) return (
    <div className={s.form} role="status">
      <h1>Check your email</h1>
      <p className={s.text}>If {email || 'that address'} has an account, we’ve sent a link to set a new password. It works for 1 hour.</p>
      <p className={s.text}>Nothing after a few minutes? Look in your spam folder, or check that you typed the right address.</p>
      <p><TextLink href="/login">Back to log in</TextLink></p>
    </div>
  );
  return (
    <form {...form} className={s.form}>
      <h1>Forgot your password?</h1>
      <p className={s.text}>Enter the email you signed up with and we’ll send you a link to set a new one.</p>
      {state.error && <Notice warn>{state.error}</Notice>}
      <TextField label="Email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} error={problems.email} onChange={(e) => setEmail(e.target.value.trim())} />
      <Button type="submit" block busy={busy}>{busy ? 'Sending…' : 'Send the link'}</Button>
      <p className={s.foot}><TextLink quiet href="/login">Back to log in</TextLink></p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const { state, busy, problems, form } = useForm(setNewPassword);
  return (
    <form {...form} className={s.form}>
      <input type="hidden" name="token" value={token} />
      {state.error && <Notice warn>{state.error}</Notice>}
      <PasswordField label="New password" name="password" autoComplete="new-password" hint={PASSWORD_HINT} error={problems.password} />
      <Button type="submit" block busy={busy}>{busy ? 'Saving…' : 'Set new password'}</Button>
    </form>
  );
}

export function TermsForm({ next }: { next: string | null }) {
  const { state, busy, form } = useForm(acceptTerms);
  return (
    <form {...form} className={s.form}>
      <Next next={next} />
      {state.error && <Notice warn>{state.error}</Notice>}
      <Button type="submit" block busy={busy}>{busy ? 'Saving…' : 'Accept and continue'}</Button>
    </form>
  );
}
