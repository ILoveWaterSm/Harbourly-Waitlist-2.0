import type { Role } from './sessions';

/** What can be wrong, as stored and in words. Lists are in the order they're shown. */
export const REASONS = {
  coach_no_show: 'Coach didn’t show up', ended_early: 'Session ended early', not_coaching: 'Coach was present but didn’t coach', coach_behaviour: 'Coach behaved inappropriately',
  not_as_listed: 'Session didn’t match the listing', technical: 'Technical problems stopped the session',
  gamer_no_show: 'Gamer didn’t show up', gamer_behaviour: 'Gamer behaved inappropriately', gamer_left: 'Gamer left early but the session should still be paid',
  wrong_amount: 'Charged the wrong amount', charged_twice: 'Charged twice', refund_missing: 'Refund hasn’t arrived',
  payout_missing: 'Payout not received', payout_wrong: 'Payout amount is wrong', other: 'Other',
} as const;
export type Reason = keyof typeof REASONS;
export type About = 'session' | 'payment';
export const LISTS: Record<About, Record<Role, Reason[]>> = {
  session: {
    gamer: ['coach_no_show', 'ended_early', 'not_coaching', 'coach_behaviour', 'not_as_listed', 'technical', 'other'],
    coach: ['gamer_no_show', 'gamer_behaviour', 'gamer_left', 'other'],
  },
  payment: { gamer: ['wrong_amount', 'charged_twice', 'refund_missing', 'other'], coach: ['payout_missing', 'payout_wrong', 'other'] },
};
export const reasonName = (reason: Reason, about: About) => (reason === 'other' && about === 'payment' ? 'Other payment issue' : REASONS[reason]);
/** The one that says the other person never came. */
export const NO_SHOW: Record<Role, Reason> = { gamer: 'coach_no_show', coach: 'gamer_no_show' };
