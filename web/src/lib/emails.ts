import { NEW_COACH_SESSIONS, REJECTIONS, type Rejection } from './application';
import { formatExact, payout, type Currency } from './money';
import { reasonName, type About, type Reason } from './reasons';
import { formatClock, formatDay, formatSession, formatTime, inWords, joinOpensAt, LIMITS, zoneName } from './time';
import { SUPPORT_EMAIL } from './terms';

/** What every email says. No database here, so the words can be tested alone. Written for the person it goes to: their role, their time zone. */
export type Facts = {
  id: string; status: string; startsAt: Date; movedFrom: Date | null; game: string; coach: string; gamer: string; currency: Currency; price: number; total: number; rate: number;
  releaseAt: Date | null; completedAt: Date | null; reviewed: boolean; cancelledBy: string | null; refund: number | null; coachPayout: number | null;
};
export type Request = { status: string; offered: Date[]; replyBy: Date };
export type Told = { by: 'gamer' | 'coach'; about: About; reason: Reason; description: string; status: string; outcome: string | null; respondBy: Date | null; responded: boolean; note: string | null };
export type Letter = { subject: string; lines: string[]; facts?: [string, string][]; button?: string; path?: string };
type Input = { kind: string; data: Record<string, string>; zone: string; now: Date; b?: Facts; request?: Request; report?: Told; returned?: { amount: number; currency: Currency } };

const LINK = 'If you didn’t ask for this, you can ignore this email.';
const WRONG = `If you think this is a mistake, write to ${SUPPORT_EMAIL}.`;
const BANK = 'It can take up to 10 working days to show, depending on your bank.';

/** Null when the email no longer makes sense, such as a reminder for a session that was cancelled. */
export function compose({ kind, data, zone, now, b, request, report, returned }: Input): Letter | null {
  const path = data.path;
  switch (kind) {
    case 'verify_email': return { subject: 'Verify your email', lines: [`Open this link to verify your email and carry on setting up your account. It works once, for ${inWords(LIMITS.verifyLink)}.`, LINK], button: 'Verify email', path };
    case 'reset_password': return { subject: 'Reset your password', lines: [`Open this link to set a new password. It works once, for ${inWords(LIMITS.resetLink)}.`, `${LINK} Your password stays the same.`], button: 'Set a new password', path };
    case 'reset_password_google': return { subject: 'You log in with Google', lines: ['You asked to reset your password, but your Harbourly account doesn’t have one. Choose “Continue with Google” on the login page instead.', LINK], button: 'Log in', path };
    case 'already_registered': return { subject: 'You already have an account', lines: ['Someone tried to sign up with this email, but it already has a Harbourly account. If that was you, log in instead. If you’ve forgotten your password, you can reset it from the login page.', 'If it wasn’t you, you can ignore this email.'], button: 'Log in', path };
    case 'confirm_email': return { subject: 'Confirm your new email', lines: [`Open this link while you’re logged in to use this address for your Harbourly account. It works once, for ${inWords(LIMITS.verifyLink)}.`, 'If you didn’t ask for this, you can ignore this email. Nothing changes.'], button: 'Confirm new email', path };
    case 'email_in_use': return { subject: 'This email already has an account', lines: ['Someone tried to use this address for another Harbourly account, but it already belongs to yours, so nothing changed. If that was you, log in with this address, or choose a different one there.', 'If it wasn’t you, you can ignore this email.'], button: 'Log in', path };
    case 'email_changed': return { subject: 'Your email was changed', lines: [`Your Harbourly account now uses ${data.now}. From now on, log in with that address. This one won’t get any more emails about the account.`, `If that wasn’t you, write to ${SUPPORT_EMAIL} straight away.`] };
    case 'deletion_requested': return { subject: 'We’ll delete your account', lines: ['You asked us to delete your Harbourly account. You’ve been logged out everywhere, and nobody can find you on the site any more. The team will delete it and email you when it’s done.', 'Changed your mind? Log in before then, and you can keep your account.'], button: 'Log in', path };
    case 'password_changed': return { subject: 'Your password was changed', lines: [`Your Harbourly password was just changed, and you’ve been logged out ${data.kept ? 'on your other devices' : 'everywhere'}.`, `If that wasn’t you, reset your password now and write to ${SUPPORT_EMAIL}.`], button: 'Reset password', path: '/forgot-password' };
    case 'terms_updated': return { subject: 'Our terms have changed', lines: ['We’ve updated Harbourly’s Terms of Service. We’ll ask you to read and accept them the next time you use your account.'], button: 'Read and accept', path: '/terms/accept' };
    // Becoming a coach. What the team decided is kept with the email, so it still reads right if things have moved on since.
    case 'application_sent': return { subject: 'We’ve got your coach application', lines: ['The team checks every application by hand, and compares your ranks with your screenshots. We’ll email you the answer. You don’t need to do anything until then.'], button: 'View your application', path };
    case 'application_approved': return { subject: 'You’re approved to coach on Harbourly', lines: ['Your ranks check out. Before gamers can book you, set up your payouts and finish your profile. Your Coach dashboard shows what’s left.'], button: 'Finish setting up', path };
    case 'application_rejected': return { subject: 'Your coach application needs a change', lines: [REJECTIONS[data.reason as Rejection] ?? '', ...(data.note ? [`From the team: “${data.note}”`] : []), data.until ? `You can send it again from ${formatTime(new Date(data.until), zone)}. Everything you entered is still there, and you can change it before then.` : 'You can change it and send it again now. Everything you entered is still there.'].filter(Boolean), button: 'Change your application', path };
    case 'still_to_finish': {
      const left = data.left?.split(',') ?? [], all = { payout: 'Set up your payouts', phone: 'Verify your phone', profile: 'Finish your profile' };
      return { subject: 'Finish setting up to go live', lines: ['You’re approved to coach on Harbourly, but gamers can’t book you yet. Here’s what’s left:', ...Object.entries(all).filter(([k]) => left.includes(k)).map(([, v]) => `${v}.`)], button: 'Finish setting up', path };
    }
    case 'coach_live': return { subject: 'You’re live on Harbourly', lines: ['Gamers can now find your profile and book you. We’ll email you as soon as someone does.', `Keep your hours up to date, because anyone can book a free hour at least ${inWords(LIMITS.earliestBooking)} ahead.`], button: 'View your profile', path };
    case 'listing_approved': return { subject: `${data.game} is on your profile`, lines: [`The team has checked your rank, ${data.rank}. Gamers can now book you for ${data.game} at the price you set.`], button: 'View your games', path };
    case 'rank_approved': return { subject: `Your new ${data.game} rank is on your profile`, lines: [`The team has checked it, and gamers now see ${data.rank}.`], button: 'View your games', path };
    case 'listing_declined': case 'rank_declined': return { subject: kind === 'rank_declined' ? `Your new ${data.game} rank wasn’t approved` : `${data.game} wasn’t added to your profile`, lines: [REJECTIONS[data.reason as Rejection] ?? '', ...(data.note ? [`From the team: “${data.note}”`] : []), kind === 'rank_declined' ? 'Gamers still see the rank you had before. You can send the new one again with other screenshots.' : 'You can send it again with other screenshots. The rest of your profile hasn’t changed.'].filter(Boolean), button: 'Send it again', path };
    case 'new_coach_dropped': return { subject: 'Your New coach label has dropped', lines: [`You’ve completed ${NEW_COACH_SESSIONS} sessions, so gamers no longer see “New coach” beside your name. It won’t come back.`], button: 'View your profile', path };
    // Decisions by the team. The reason is always theirs.
    case 'reliability_warning': return data.as === 'coach'
      ? { subject: 'A warning about your coaching', lines: [`From the team: “${data.note}”`, `Not showing up, or cancelling less than ${inWords(LIMITS.rescheduleUntil)} before the start, leaves a gamer without the session they paid for. If it keeps happening, we may suspend your coach profile.`, WRONG], button: 'View your coach sessions', path }
      : { subject: 'A warning about your sessions', lines: [`From the team: “${data.note}”`, `Not showing up, or cancelling less than ${inWords(LIMITS.fullRefundUntil)} before the start, leaves a coach waiting for you. If it keeps happening, we may suspend your account.`, WRONG], button: 'View your sessions', path };
    case 'coach_suspended': return { subject: 'Your coach profile is suspended', lines: [`From the team: “${data.note}”`, 'Gamers can’t see your profile or book you. Sessions that are already booked still go ahead, unless we email you that they’re cancelled. You can still book sessions as a gamer.', WRONG], button: 'View your coach sessions', path };
    case 'coach_restored': return { subject: 'You can coach on Harbourly again', lines: ['Your coach profile isn’t suspended any more. Gamers can see it and book you. Check that your hours are still right.'], button: 'Go to your Coach dashboard', path };
    case 'account_suspended': return { subject: 'Your Harbourly account is suspended', lines: [`From the team: “${data.note}”`, 'You can’t use Harbourly for now. Any sessions you had coming up are cancelled, and what was paid for them is refunded in full.', WRONG] };
    case 'account_closed': return { subject: 'Your Harbourly account is closed', lines: [`From the team: “${data.note}”`, 'You can’t use Harbourly any more, and this is permanent. Any sessions you had coming up are cancelled, and what was paid for them is refunded in full.', WRONG] };
    case 'account_restored': return { subject: 'You can use Harbourly again', lines: ['Your account isn’t suspended any more. Sessions that were cancelled don’t come back, but you can book new ones.'], button: 'Log in', path };
    case 'application_closed': return { subject: 'Your coach application was closed', lines: ['The team has looked at your application, and you can’t coach on Harbourly. You can’t apply again. You can still book sessions as a gamer.', `If you think this is a mistake, write to ${SUPPORT_EMAIL}.`] };
  }
  if (!b) return null;
  const coach = data.as === 'coach', name = coach ? b.gamer : b.coach, when = formatSession(b.startsAt, zone), start = formatTime(b.startsAt, zone);
  const money = (n: number) => formatExact(n, b.currency), pay = payout(b.price, b.rate), own = pay.payout;
  const facts: [string, string][] = [['Game', b.game], ['Time', when]], left = b.startsAt.getTime() - now.getTime();
  const ahead = b.status === 'confirmed' && left > 0;
  switch (kind) {
    case 'payment_received': return coach
      ? { subject: `${name} booked a session with you`, facts: [...facts, ['Your payout', money(own)]], lines: [`Harbourly holds the payment. You’re paid when ${name} confirms the session went ahead, or automatically ${inWords(LIMITS.autoRelease)} after it.`], button: 'View session', path }
      : { subject: `You’re booked with ${name}`, facts: [...facts, ['Paid', money(b.total)]], lines: [`You can join from ${formatTime(joinOpensAt(b.startsAt), zone)}, ${inWords(LIMITS.joinOpens)} before the start. To share your screen, join from a computer.`, `We hold your payment until you confirm the session went ahead. Cancel up to ${inWords(LIMITS.fullRefundUntil)} before the start for a full refund.`], button: 'View session', path };
    case 'hold_ended': return { subject: `Your time with ${name} was released`, lines: [`We held ${start} for ${inWords(LIMITS.hold)}, and it wasn’t paid for in time. You haven’t been charged. If it’s still free, you can choose it again.`], button: 'Choose another time', path };
    case 'payment_returned': return returned ? { subject: 'We’re refunding your payment', lines: [`A payment of ${formatExact(returned.amount, returned.currency)} for ${start} with ${name} couldn’t be used, because the time had been released or was already paid for. All of it is going back to the way you paid. ${BANK}`], button: 'View your sessions', path: '/sessions' } : null;
    case 'reminder_day': return ahead ? { subject: `Your session with ${name} is on ${start}`, facts, lines: [`You can join from ${formatClock(joinOpensAt(b.startsAt), zone)} ${zoneName(zone)}. To share your screen, join from a computer.`, coach ? 'If you can’t make it, cancel as soon as you can so they can book someone else.' : `If you can’t make it, cancel up to ${inWords(LIMITS.fullRefundUntil)} before the start for a full refund.`], button: 'View session', path } : null;
    case 'reminder_hour': return ahead ? { subject: `Your session with ${name} starts at ${formatClock(b.startsAt, zone)}`, facts, lines: [`Join from ${formatClock(joinOpensAt(b.startsAt), zone)} ${zoneName(zone)}, from the session page. To share your screen, join from a computer.`], button: 'Go to your session', path } : null;
    case 'session_ended': return b.status === 'pending_confirmation' && b.releaseAt ? { subject: `Did your session with ${name} go ahead?`, facts, lines: [`Confirm it and ${name} is paid. If something went wrong, report a problem instead and the payment stays held.`, `If you do nothing, ${name} is paid automatically on ${formatTime(b.releaseAt, zone)}.`], button: 'Confirm or report a problem', path } : null;
    case 'confirm_soon': return b.status === 'pending_confirmation' && b.releaseAt && b.releaseAt > now ? { subject: `Less than a day to confirm your session with ${name}`, facts, lines: [`${name} is paid automatically on ${formatTime(b.releaseAt, zone)}. If something went wrong, report it before then.`], button: 'Confirm or report a problem', path } : null;
    case 'session_confirmed': {
      if (!b.completedAt) return null;
      const itself = !!b.releaseAt && b.completedAt >= b.releaseAt;
      if (coach) return { subject: itself ? `Your session with ${name} was confirmed automatically` : `${name} confirmed your session`, facts, lines: [itself ? `${inWords(LIMITS.autoRelease)} have passed since the session and nobody reported a problem, so it counts as gone ahead.` : `${name} says the session went ahead.`, `Your payout of ${money(own)} is on its way. We’ll email you when it’s sent.`], button: 'View session', path };
      const until = new Date(b.completedAt.getTime() + LIMITS.review);
      return { subject: itself ? `Your session with ${name} was confirmed automatically` : `You confirmed your session with ${name}`, facts, lines: [itself ? `${inWords(LIMITS.autoRelease)} have passed since the session and nobody reported a problem, so ${name} is paid.` : `Thanks for letting us know. ${name} is paid.`, `You can leave a review until ${formatDay(until, zone)}.`], button: b.reviewed ? 'View session' : 'Leave a review', path };
    }
    case 'payment_released': {
      const all = b.status === 'completed';
      return b.coachPayout ? { subject: `You’ve been paid ${money(b.coachPayout)}`, facts: [...facts, ...(all ? [['Your price', money(b.price)], ['Commission', `−${money(pay.commission)}`]] as [string, string][] : []), ['Your payout', money(b.coachPayout)]], lines: [`${all ? `This is for your session with ${name}.` : `This is for your session with ${name}: half your price, less Harbourly’s commission.`} It’s on its way to your payout account, and your bank may take a few days to show it.`], button: 'View session', path } : null;
    }
    case 'review_due': return b.status === 'completed' && b.completedAt && !b.reviewed && now.getTime() < b.completedAt.getTime() + LIMITS.review ? { subject: `How was your session with ${name}?`, facts, lines: [`Your review helps other gamers choose. It’s shown on ${name}’s profile with your username.`, `You can review until ${formatDay(new Date(b.completedAt.getTime() + LIMITS.review), zone)}.`], button: 'Leave a review', path } : null;
    case 'move_requested': return b.status === 'confirmed' && request?.status === 'open' && request.replyBy > now ? { subject: `${name} asked to move your session`, facts: [['Now', when], ...request.offered.map((t, i): [string, string] => [request.offered.length > 1 ? `Option ${i + 1}` : 'New time', formatSession(t, zone)])], lines: [`Pick one of the new times or decline. If you don’t reply by ${formatTime(request.replyBy, zone)}, the session stays when it is.`], button: 'Choose or decline', path } : null;
    case 'move_accepted': return ahead && b.movedFrom ? { subject: `Your session with ${name} has moved`, facts: [...facts, ['Moved from', formatSession(b.movedFrom, zone)]], lines: ['Everything else stays the same. A session can be moved once, so this is now its final time.'], button: 'View session', path } : null;
    case 'move_declined': return ahead ? { subject: `${name} declined your new times`, facts, lines: ['None of the times you offered worked, so the session stays when it is.'], button: 'View session', path } : null;
    case 'move_expired': return ahead ? { subject: `${name} didn’t reply about moving your session`, facts, lines: ['Your request has run out, so the session stays when it is.'], button: 'View session', path } : null;
    case 'booking_cancelled': {
      if (b.cancelledBy === 'harbourly') return { subject: `Your session with ${name} was cancelled`, facts: coach ? facts : [...facts, ['Refund', money(b.refund ?? 0)]], lines: coach ? [`The Harbourly team cancelled it, and ${name} is refunded in full. It doesn’t count against you.`] : ['The Harbourly team cancelled it. You’re refunded in full, including the platform fee. We’re sorry for the change of plans.', `The refund goes to the way you paid. ${BANK}`], button: 'View session', path };
      const byMe = b.cancelledBy === (coach ? 'coach' : 'gamer'), half = !!b.coachPayout, subject = byMe ? `You cancelled your session with ${name}` : `${name} cancelled your session`;
      if (!coach) return { subject, facts: [...facts, ['Refund', money(b.refund ?? 0)]], lines: [half ? `You cancelled inside the last hour, so half of ${name}’s price goes back to you and the platform fee is kept.` : 'You’re refunded in full, including the platform fee.', `The refund goes to the way you paid. ${BANK}`], button: byMe ? 'View session' : 'Browse coaches', path: byMe ? path : '/coaches' };
      return { subject, facts: half ? [...facts, ['Your payout', money(b.coachPayout!)]] : facts, lines: [half ? `${name} cancelled inside the last hour, so you’re paid half your price, less Harbourly’s commission.` : `${name} is refunded in full${byMe ? '' : ', and the time is free for others to book'}.`], button: 'View session', path };
    }
    case 'report_sent': return report ? {
      subject: 'We’ve got your report', facts: [...facts, ['Reason', reasonName(report.reason, report.about)]],
      lines: [`You wrote: “${report.description}”`, ...(report.about === 'payment' ? [`This is between you and Harbourly, so ${name} isn’t involved. We’ll check the payment and email you what we find.`]
        : [`The payment stays held until this is settled. ${name} can send one response${report.respondBy ? ` until ${formatTime(report.respondBy, zone)}` : ''}.`, report.reason === 'coach_no_show' ? `If ${name} doesn’t respond, you’re refunded in full automatically. If ${name} does, the team decides and emails you both.` : 'Then the team reads both sides and the session chat, and emails you both the outcome.'])],
      button: 'View session', path } : null;
    case 'report_received': return report && report.status !== 'resolved' && !report.responded && report.respondBy && report.respondBy > now ? {
      subject: `${name} reported a problem with your session`, facts: [...facts, ['Reason', reasonName(report.reason, report.about)]],
      lines: [`You can send one response, with evidence if you have it, until ${formatTime(report.respondBy, zone)}. Read what ${name} wrote first.`,
        report.reason === 'coach_no_show' ? `If you don’t respond by then, ${name} is refunded in full automatically and you aren’t paid.` : 'After that, the team decides without it. The payment stays held until then.'],
      button: 'Read and respond', path } : null;
    case 'report_answered': return report && report.status !== 'resolved' ? { subject: `${name} responded to your report`, facts: [...facts, ['Reason', reasonName(report.reason, report.about)]], lines: ['The Harbourly team now has both sides, and will email you both the outcome. The payment stays held until then.'], button: 'Read the response', path } : null;
    case 'report_outcome': {
      if (!report?.outcome) return null;
      const said = report.note ? [`From the team: “${report.note}”`] : [], end = (subject: string, ...lines: string[]): Letter => ({ subject, facts, lines: [...lines, ...said], button: 'View session', path });
      switch (report.outcome) {
        case 'answered': return end('We’ve looked into your payment problem', `You reported: ${reasonName(report.reason, report.about)}.`);
        case 'refunded': {
          const silent = report.reason === 'coach_no_show' && !report.responded && !report.note;
          return coach ? end(`${name} was refunded for your session`, `${silent ? `${name} reported that you didn’t show up, and you didn’t respond in time.` : `The team has settled the problem with your session with ${name}.`} ${name} is refunded in full, so you aren’t paid for it.`)
            : end(`You’re refunded in full for your session with ${name}`, `${silent ? `${name} didn’t respond to your report in time, so ` : 'The team has settled your report: '}${money(b.refund ?? 0)} is going back to the way you paid, including the platform fee. ${BANK}`);
        }
        case 'split': return coach ? end(`You’re paid half for your session with ${name}`, `The team agreed that ${name} didn’t show up. You’re paid ${money(b.coachPayout ?? 0)}: half your price, less Harbourly’s commission.`)
          : end(`Half the price of your session with ${name} is refunded`, `The team agreed that you didn’t show up, so ${name} is paid half their price for keeping the time free. ${money(b.refund ?? 0)} is going back to the way you paid. The platform fee isn’t refunded. ${BANK}`);
        default: return coach ? end(`You’re paid for your session with ${name}`, `The team has settled the problem with your session, and your payout of ${money(b.coachPayout ?? 0)} is on its way.`)
          : end(`The payment for your session was released to ${name}`, `The team has settled the problem, and ${name} is paid. You can still leave a review for ${inWords(LIMITS.review)}.`);
      }
    }
    case 'new_coach_reset': return report ? { subject: 'Your New coach progress was reset', lines: [`A problem with your session with ${name} was settled with a full refund. That counts against your progress towards dropping the New coach label, so it starts again from 0.`], button: 'View session', path } : { subject: 'Your New coach progress was reset', lines: [`You cancelled your session with ${name} less than ${inWords(LIMITS.rescheduleUntil)} before it started. That counts like not showing up, so your progress towards dropping the New coach label starts again from 0.`], button: 'View session', path };
  }
  return null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The same words as a plain and as an HTML email. Tables and inline styles, as email apps need. */
export function layout({ subject, lines, facts = [], button, path }: Letter, site: string) {
  const link = button && path ? site + path : null;
  const text = [subject, ...(facts.length ? [facts.map(([k, v]) => `${k}: ${v}`).join('\n')] : []), ...lines, ...(link ? [`${button}: ${link}`] : []), `Harbourly\nQuestions? Reply to this email or write to ${SUPPORT_EMAIL}.`].join('\n\n');
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#334155">${esc(s)}</p>`;
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f1f5f9;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:16px;font-weight:700;color:#0b1628">Harbourly</p><h1 style="margin:0 0 20px;font-size:23px;line-height:1.3;color:#0b1628">${esc(subject)}</h1>
${facts.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${facts.map(([k, v]) => `<tr><td style="padding:10px 12px 10px 0;border-top:1px solid #e2e8f0;font-size:15px;color:#64748b;white-space:nowrap">${esc(k)}</td><td align="right" style="padding:10px 0;border-top:1px solid #e2e8f0;font-size:15px;font-weight:600;color:#0b1628">${esc(v)}</td></tr>`).join('')}</table>` : ''}
${lines.map(p).join('')}${link ? `<p style="margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#22d66f;color:#04160b;font-size:15px;font-weight:700;text-decoration:none">${esc(button!)}</a></p>` : ''}
</td></tr></table><p style="margin:20px 0 0;font-size:13px;color:#64748b">Questions? Reply to this email or write to ${SUPPORT_EMAIL}.</p></td></tr></table></body></html>`;
  return { subject, text, html };
}
