'use client';
import { useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { ButtonLink, TextButton, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { CountedField } from '@/components/CountedField';
import { Checkbox, control, FieldGroup, TextField } from '@/components/Field';
import f from '@/components/Field.module.css';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { LONGEST_CAPTION, MOST_FILES } from '@/lib/evidence';
import { COMMISSION, formatExact, payout, percent, type Currency } from '@/lib/money';
import { LANGUAGES, priceProblem, PROFILE, readPrice } from '@/lib/profile-rules';
import s from '../coach.module.css';
import { about, finish, prices } from './actions';
import { Picture, usePictures } from './Picture';
import { Save } from './Save';

export function AboutForm({ first, live }: { first: { name: string; bio: string; languages: string[] }; live?: boolean }) {
  const { state, busy, problems, saved, form } = useForm<FormState>(about);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <TextField label="Name on your profile" name="name" maxLength={PROFILE.name} autoComplete="nickname" defaultValue={first.name} error={problems.name} hint="Your gaming name is fine. It doesn’t have to be your real name." />
      <CountedField label="About you" name="bio" rows={7} max={PROFILE.bio} defaultValue={first.bio} error={problems.bio} hint="What you’re good at, and what a session with you is like." />
      <FieldGroup label="Languages you coach in" name="languages" error={problems.languages}>
        <div className={s.languages}>{LANGUAGES.map((l) => <Checkbox key={l} name="languages" value={l} defaultChecked={first.languages.includes(l)}>{l}</Checkbox>)}</div>
      </FieldGroup>
      <Save busy={busy} saved={saved} live={live} />
    </form>
  );
}

export function PhotosStep({ name, avatar, banner, live }: { name: string; avatar: string | null; banner: string | null; live?: boolean }) {
  return (
    <div className={s.form}>
      <Picture kind="avatar" title="Profile photo" now={avatar} hint="JPG, PNG or WebP, up to 5 MB, at least 256 by 256 pixels. We crop it to a circle."><Avatar name={name} src={avatar} size={112} /></Picture>
      <Picture kind="banner" title="Banner" now={banner} hint="JPG, PNG or WebP, up to 10 MB, at least 1200 pixels wide. It runs along the top of your profile.">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className={s.banner}>{banner && <img src={banner} alt="Your banner" />}</div>
      </Picture>
      {!live && <div className={s.buttons}><ButtonLink href="/coach/setup?step=hours">Continue</ButtonLink></div>}
    </div>
  );
}

type PricedGame = { id: string; name: string; rank: string; price: string; credentials: string[]; pending?: string | null };
export function PricesForm({ games, currency, floor, live }: { games: PricedGame[]; currency: Currency; floor: number; live?: boolean }) {
  const { state, busy, problems, saved, form } = useForm<FormState>(prices);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <Card flush lit><ul>{games.map((g) => <GamePrice key={g.id} g={g} live={live} c={currency} floor={floor} error={problems[`price-${g.id}`]} lines={problems[`lines-${g.id}`]} />)}</ul></Card>
      <Save busy={busy} saved={saved} live={live} />
    </form>
  );
}
function GamePrice({ g, live, c, floor, error, lines }: { g: PricedGame; live?: boolean; c: Currency; floor: number; error?: string; lines?: string }) {
  const [price, setPrice] = useState(g.price), [shown, show] = useState(Math.max(1, g.credentials.length)), minor = price.trim() && !priceProblem(price, c, floor) ? readPrice(price, c) : null;
  return (
    <li className={s.game}>
      <div className={s.gameHead}><div><h2 className={s.title}>{g.name}</h2><p className={s.text}>{g.rank}</p>{g.pending && <p className={s.saved}>The team is checking your new rank, {g.pending}. Gamers see {g.rank} until then.</p>}</div>
        {live && <TextLink href={`/coach/profile/games/${g.id}`} aria-label={`${g.pending ? 'View' : 'Update'} your ${g.name} rank`}>{g.pending ? 'View' : 'Update rank'}</TextLink>}</div>
      <TextField label={`Price per session (${c.symbol})`} name={`price-${g.id}`} inputMode="decimal" autoComplete="off" maxLength={12} value={price} onChange={(e) => setPrice(e.target.value)} error={error}
        hint={minor ? `You’re paid ${formatExact(payout(minor).payout, c)} for each session, after Harbourly’s ${percent(COMMISSION)}.` : `${formatExact(floor, c)} or more. Harbourly keeps ${percent(COMMISSION)}.`} />
      <FieldGroup label="Why gamers can trust your coaching (optional)" name={`lines-${g.id}`} error={lines} hint={`Up to ${PROFILE.credentials} short lines, like “Coached a school team to nationals in 2025”.`}>
        {Array.from({ length: shown }, (_, i) => <input key={i} className={control} name={`line-${g.id}`} aria-label={`${g.name}, line ${i + 1}`} maxLength={PROFILE.credential} defaultValue={g.credentials[i] ?? ''} autoComplete="off" />)}
        {shown < PROFILE.credentials && <div><TextButton onClick={() => show(shown + 1)}>Add a line</TextButton></div>}
      </FieldGroup>
    </li>
  );
}

export function ShowcaseForm({ pieces, done, live }: { pieces: { id: string; path: string; caption: string }[]; done: boolean; live?: boolean }) {
  const { state, busy, problems, saved, form } = useForm<FormState>(finish), room = MOST_FILES - pieces.length, { checking, busy: adding, remove, removing, move, replace, chooser, told } = usePictures('showcase', room);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <div className={s.part}>
        {pieces.length + checking.length > 0 && <Card flush lit><ul>
          {pieces.map((p, i) => (
            <li key={p.id} className={s.piece}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.path} alt={p.caption || `Showcase image ${i + 1}`} />
              <div><TextField label="Caption" optional name={`caption-${p.id}`} maxLength={LONGEST_CAPTION} autoComplete="off" defaultValue={p.caption} error={problems[`caption-${p.id}`]} />
                <div className={s.pieceDo}>
                  <TextButton quiet disabled={!!removing || adding} aria-label={`Replace image ${i + 1}`} onClick={() => replace(p.id)}>Replace</TextButton>
                  {i > 0 && <TextButton quiet disabled={!!removing || adding} aria-label={`Move image ${i + 1} up`} onClick={() => void move(p.id, -1)}>Move up</TextButton>}
                  {i < pieces.length - 1 && <TextButton quiet disabled={!!removing || adding} aria-label={`Move image ${i + 1} down`} onClick={() => void move(p.id, 1)}>Move down</TextButton>}
                  <TextButton quiet disabled={!!removing || adding} aria-label={`Remove image ${i + 1}`} onClick={() => void remove(p.id)}>Remove</TextButton>
                </div></div>
            </li>
          ))}
          {checking.map((name, i) => <li key={name + i} className={s.piece}><i><Icon name="image" /></i><p className={s.text}>{name}<small>Checking…</small></p></li>)}
        </ul></Card>}
        <div hidden={room <= 0 && !adding}>{chooser(pieces.length ? 'Add another image' : 'Add images', 'Choose showcase images', true)}</div>
        {told}
        <p className={f.hint}>{pieces.length > 0 && `${pieces.length} of ${MOST_FILES} added. `}JPG, PNG or WebP, up to 10 MB each. Images and captions are checked automatically before anyone sees them.</p>
      </div>
      {(!live || pieces.length > 0) && <Save busy={busy} saved={saved} live={live} label={live ? undefined : done ? 'Save' : 'Finish profile'} disabled={adding} />}
    </form>
  );
}
