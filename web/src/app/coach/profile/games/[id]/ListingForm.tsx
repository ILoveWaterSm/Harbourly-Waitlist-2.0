'use client';
import { useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { LONGEST, type Proof } from '@/lib/application';
import { COMMISSION, formatExact, payout, percent, type Currency } from '@/lib/money';
import { priceProblem, readPrice } from '@/lib/profile-rules';
import { Proofs } from '../../../apply/details/Proofs';
import s from '../../../coach.module.css';
import { dropProof, send } from '../../actions';

/** A rank with its proof, for a new game or in place of the one gamers see. A new game has its price with it. */
export function ListingForm({ id, name, rank, first, update, currency, floor, price }: { id: string; name: string; rank: string; first: Proof[]; update: boolean; currency: Currency; floor: number; price: string }) {
  const { state, busy, problems, form } = useForm<FormState>(send.bind(null, id)), [proofs, setProofs] = useState(first), [adding, setAdding] = useState(false), [asked, setAsked] = useState(price);
  const minor = asked.trim() && !priceProblem(asked, currency, floor) ? readPrice(asked, currency) : null;
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <TextField label={update ? 'Your new rank or top achievement' : 'Rank or top achievement'} name="rank" maxLength={LONGEST.rank} autoComplete="off" defaultValue={rank} hint="As the game shows it, like Immortal 2 or Mythical Glory, 85 stars." error={problems.rank} />
      <Proofs game={{ id, name, proofs }} drop={dropProof} error={proofs.length ? undefined : problems.proof} onChange={setProofs} busy={setAdding} />
      {!update && <TextField label={`Price per session (${currency.symbol})`} name="price" inputMode="decimal" autoComplete="off" maxLength={12} value={asked} onChange={(e) => setAsked(e.target.value)} error={problems.price}
        hint={minor ? `You’re paid ${formatExact(payout(minor).payout, currency)} for each session, after Harbourly’s ${percent(COMMISSION)}.` : `${formatExact(floor, currency)} or more. Harbourly keeps ${percent(COMMISSION)}.`} />}
      <div className={s.buttons}><Button type="submit" busy={busy} disabled={adding}>{busy ? 'Sending…' : adding ? 'Adding your screenshots…' : 'Send to the team'}</Button></div>
    </form>
  );
}
