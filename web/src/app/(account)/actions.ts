'use server';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { db } from '@/lib/db';
import { allowed, forget, visitorIp } from '@/lib/limits';
import { claimLink, dropLinks, emailLink, queueEmail, releaseLink, userByEmail } from '@/lib/links';
import { safeNext, withNext } from '@/lib/next';
import { passwordProblem, readEmail } from '@/lib/people';
import { safely } from '@/lib/safely';
import { auth } from '@/lib/services/auth';
import { drop, endAllSessions, hash, keep, kept, newToken, startSession } from '@/lib/session';
import { LIMITS } from '@/lib/time';
import { TERMS_VERSION } from '@/lib/terms';
import { nextStep, signedInId } from '@/lib/viewer';

export type FormState = { error?: string; fields?: Record<string, string>; done?: boolean };
const EMAIL = 'Enter your full email address, like name@example.com.';

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const email = readEmail(form.get('email')), password = form.get('password'), next = safeNext(form.get('next'));
    const weak = passwordProblem(password, email ?? '');
    if (!email || weak) return { fields: { ...(!email && { email: EMAIL }), ...(weak && { password: weak }) } };
    const ip = await visitorIp();
    if (!(await allowed(['signupIp', ip], ['mail', email]))) return { error: 'That’s a lot of sign-ups in a short time. Try again in an hour.' };

    // Whether this email already has an account is said only in the email itself, never on the page.
    let user = await userByEmail(email);
    if (!user) {
      const made = await auth(ip).createUser(email, password as string);
      if (made === 'weak') return { fields: { password: 'That password is easy to guess. Try a few unrelated words.' } };
      user = await userByEmail(email);
    } else if (!user.verified) {
      // Nobody has proven this email yet, so the latest person to try sets the password, and older links stop working.
      if (await auth(ip).setPassword(user.id, password as string) === 'weak') return { fields: { password: 'That password is easy to guess. Try a few unrelated words.' } };
    }
    const browser = newToken();
    if (user!.verified) await queueEmail(user!.id, 'already_registered', { path: withNext('/login', next) });
    else await emailLink(user!.id, 'verify', { browser, next });
    await keep('pending', { email, browser, next }, LIMITS.verifyLink);
    redirect('/verify-email');
  });
}

export async function resendLink(): Promise<FormState> {
  return safely(async () => {
    const pending = await kept('pending'), email = readEmail(pending?.email), next = safeNext(pending?.next);
    if (!email) redirect('/signup');
    if (!(await allowed(['mailGap', email]))) return { error: 'We sent one a moment ago. Give it a minute to arrive.' };
    if (!(await allowed(['mail', email], ['mailIp', await visitorIp()]))) return { error: 'We’ve sent several already. Check your spam folder, or try again in an hour.' };
    const user = await userByEmail(email);
    if (user?.verified) await queueEmail(user.id, 'already_registered', { path: withNext('/login', next) });
    else if (user) await emailLink(user.id, 'verify', { browser: typeof pending?.browser === 'string' ? pending.browser : undefined, next });
    return { done: true };
  });
}

/** The button on the page the emailed link opens. A button, so that mail scanners opening the link don't use it up. */
export async function verifyEmail(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const token = String(form.get('token')), next = safeNext(form.get('next'));
    const link = await claimLink(token, 'verify');
    if (!link) redirect(`/verify-email?token=${encodeURIComponent(token)}`);
    try { await auth(await visitorIp()).confirmEmail(link.userId); } catch (e) { await releaseLink(token); throw e; }
    // Only the browser that chose the password is logged in. Anywhere else, they log in with it.
    const pending = await kept('pending'), same = typeof pending?.browser === 'string' && hash(pending.browser) === link.browser;
    if (!same) redirect(withNext('/verify-email?done=1', next));
    await startSession(link.userId);
    await drop('pending');
    redirect(await nextStep(link.userId, next));
  });
}

const WRONG = 'That email and password don’t match. Check both, or reset your password.';
export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const email = readEmail(form.get('email')), password = form.get('password'), next = safeNext(form.get('next'));
    if (!email || typeof password !== 'string' || !password)
      return { fields: { ...(!email && { email: EMAIL }), ...(!password && { password: 'Enter your password.' }) } };
    const ip = await visitorIp(), here = `${ip} ${email}`;
    if (!(await allowed(['loginIp', ip], ['loginHere', here], ['loginEmail', email])))
      return { error: 'Too many tries. Wait 15 minutes, then try again, or reset your password.' };
    const answer = password.length > 200 ? null : await auth(ip).checkPassword(email, password);
    const user = answer && (await userByEmail(email));
    if (!user) return { error: WRONG };
    await forget(['loginHere', here]);
    if (answer === 'unverified') {
      const browser = newToken();
      if (await allowed(['mail', email])) await emailLink(user.id, 'verify', { browser, next });
      await keep('pending', { email, browser, next }, LIMITS.verifyLink);
      redirect('/verify-email');
    }
    await startSession(user.id);
    redirect(await nextStep(user.id, next));
  });
}

/** Says the same whether or not the email has an account, and does the work afterwards so the time taken says nothing either. */
export async function askForReset(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const email = readEmail(form.get('email'));
    if (!email) return { fields: { email: EMAIL } };
    if (!(await allowed(['mailGap', email]))) return { error: 'You asked for a link a moment ago. Give it a minute to arrive.' };
    if (!(await allowed(['mail', email], ['mailIp', await visitorIp()]))) return { error: 'That’s several links in a short time. Check your spam folder, or try again in an hour.' };
    after(async () => {
      try {
        const user = await userByEmail(email);
        if (user && user.verified && !user.hasPassword) await queueEmail(user.id, 'reset_password_google', { path: '/login' });
        else if (user) await emailLink(user.id, 'reset');
      } catch (e) { console.error('Reset email not queued', e); }
    });
    return { done: true };
  });
}

export async function setNewPassword(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const token = String(form.get('token')), password = form.get('password');
    const [user] = await db()<{ email: string }[]>`select u.email from auth.users u join auth_links l on l.user_id = u.id where l.token_hash = ${hash(token)}`;
    const weak = passwordProblem(password, user?.email);
    if (weak) return { fields: { password: weak } };
    const link = await claimLink(token, 'reset');
    if (!link || !user) redirect(`/reset-password?token=${encodeURIComponent(token)}`);
    const ip = await visitorIp();
    try {
      if (await auth(ip).setPassword(link.userId, password as string) === 'weak') {
        await releaseLink(token);
        return { fields: { password: 'That password is easy to guess. Try a few unrelated words.' } };
      }
      await auth(ip).confirmEmail(link.userId);   // opening the emailed link proves the address too
    } catch (e) { await releaseLink(token); throw e; }
    await endAllSessions(link.userId);
    await dropLinks(link.userId, 'reset');
    await dropLinks(link.userId, 'verify');
    await queueEmail(link.userId, 'password_changed');
    await forget(['loginHere', `${ip} ${user.email}`]);
    redirect('/reset-password?done=1');
  });
}

export async function acceptTerms(_: FormState, form: FormData): Promise<FormState> {
  return safely(async () => {
    const id = await signedInId(), next = safeNext(form.get('next'));
    if (!id) redirect(withNext('/login', next));
    await db()`update accounts set terms_version = ${TERMS_VERSION}, terms_accepted_at = now() where id = ${id} and terms_version <> ${TERMS_VERSION}`;
    redirect(await nextStep(id, next));
  });
}
