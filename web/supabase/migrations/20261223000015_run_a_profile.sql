-- Running a profile: adding a game, updating a rank, and replacing a showcase image.

-- Proof counts for the question it was sent with. Once the team has answered, it's kept for the record and a new question starts empty.
alter table uploads add column answered_at timestamptz;
update uploads u set answered_at = now() from coach_games g where g.id = u.coach_game_id and u.kind = 'rank_proof' and g.status in ('approved', 'declined');
-- The showcase image this one takes the place of, once it has passed.
alter table uploads add column replaces uuid references uploads on delete set null;
create index on uploads (replaces) where replaces is not null;

-- When a new game or a new rank went to the team, and why the last one was turned down. Reasons are codes; src/lib/application.ts has the words.
alter table coach_games add column sent_at timestamptz;
alter table coach_games add column declined_reason text check (declined_reason in ('rank_not_shown', 'proof_unclear', 'rank_too_low', 'other'));
alter table coach_games add column declined_note text check (char_length(declined_note) between 1 and 500);
alter table coach_games add constraint pending_is_an_update check (pending_rank is null or status = 'approved');

-- For the team ------------------------------------------------------------

/** New games and new ranks waiting for an answer, the longest waiting first. Gamers see `shown_now` until then; empty means the game isn't listed yet. */
create view team.listings as
  select a.username as coach, g.game_id as game, case when g.pending_rank is null then 'new game' else 'new rank' end as what, coalesce(g.pending_rank, g.rank) as rank, case when g.pending_rank is not null then g.rank end as shown_now, g.sent_at, c.status as coach_status
  from public.coach_games g join public.coaches c on c.id = g.coach_id join public.accounts a on a.id = c.id
  where g.sent_at is not null and (g.status = 'under_review' or g.pending_rank is not null) order by g.sent_at;

/** The screenshots behind each rank. `earlier` ones belong to a question that has been answered. `path` is where the file is in the "evidence" bucket. */
drop view team.rank_proof;
create view team.rank_proof as
  select a.username as coach, e.name as game, coalesce(g.pending_rank, g.rank) as rank, u.answered_at is not null as earlier, u.file_name, u.path
  from public.uploads u join public.coach_games g on g.id = u.coach_game_id join public.games e on e.id = g.game_id join public.accounts a on a.id = g.coach_id
  where u.kind = 'rank_proof' and u.ready_at is not null order by a.username, e.position, u.answered_at is not null, u.created_at;

/** The new game or new rank waiting under this coach, held until the answer is in. */
create function team.listing(coach text, game text) returns public.coach_games language plpgsql set search_path = '' as $$
declare who uuid; g public.coach_games;
begin
  select k.id into who from public.coaches k join public.accounts a on a.id = k.id where a.username = lower(ltrim(btrim(coach), '@')) for update of k;
  if who is null then raise exception 'There is no coach called %', coach; end if;
  select l.* into g from public.coach_games l join public.games e on e.id = l.game_id where l.coach_id = who and lower(btrim(game)) in (e.id, lower(e.name)) for update of l;
  if g.id is null or g.sent_at is null or not (g.status = 'under_review' or g.pending_rank is not null) then raise exception 'Nothing from % is waiting for %', coach, game; end if;
  return g;
end $$;

/** Puts the new game on their profile, or the new rank in place of the old one. */
create function team.approve_game(coach text, game text) returns text language plpgsql set search_path = '' as $$
declare g public.coach_games := team.listing(coach, game); kind text := case when g.pending_rank is null then 'listing_approved' else 'rank_approved' end;
begin
  update public.coach_games set status = 'approved', rank = coalesce(g.pending_rank, g.rank), pending_rank = null, sent_at = null, declined_reason = null, declined_note = null where id = g.id;
  update public.uploads set answered_at = now() where coach_game_id = g.id and answered_at is null;
  insert into public.emails (dedupe_key, account_id, kind, data)
    select kind || ':' || g.id || ':' || extract(epoch from g.sent_at), g.coach_id, kind, jsonb_build_object('path', '/coach/profile?part=prices', 'game', e.name, 'rank', coalesce(g.pending_rank, g.rank)) from public.games e where e.id = g.game_id;
  return format('Done. %s now shows %s.', coach, coalesce(g.pending_rank, g.rank));
end $$;

/** Turns it down. They read the reason and the note, and can send it again with new proof. A rank they already had stays. */
create function team.decline_game(coach text, game text, reason text, note text default null) returns text language plpgsql set search_path = '' as $$
declare g public.coach_games := team.listing(coach, game); said text := nullif(btrim(note), ''); kind text := case when g.pending_rank is null then 'listing_declined' else 'rank_declined' end;
begin
  if reason is null or reason not in ('rank_not_shown', 'proof_unclear', 'rank_too_low', 'other') then raise exception 'Unknown reason: %. Use rank_not_shown, proof_unclear, rank_too_low or other', coalesce(reason, 'none'); end if;
  if reason = 'other' and said is null then raise exception 'The reason "other" needs a note, which they read'; end if;
  update public.coach_games set status = case when g.pending_rank is null then 'declined' else 'approved' end::public.listing_status, pending_rank = null, sent_at = null, declined_reason = reason, declined_note = said where id = g.id;
  update public.uploads set answered_at = now() where coach_game_id = g.id and answered_at is null;
  insert into public.emails (dedupe_key, account_id, kind, data)
    select kind || ':' || g.id || ':' || extract(epoch from g.sent_at), g.coach_id, kind, jsonb_strip_nulls(jsonb_build_object('path', '/coach/profile/games/' || g.id, 'game', e.name, 'rank', coalesce(g.pending_rank, g.rank), 'reason', reason, 'note', said))
    from public.games e where e.id = g.game_id;
  return format('Done. %s is told why, and can send it again.', coach);
end $$;

/** As before, and the proof counts as answered. */
create or replace function team.approve_coach(coach text) returns text language plpgsql set search_path = '' as $$
declare who uuid := team.waiting(coach);
begin
  update public.coaches set status = 'approved', approved_at = now(), rejection_section = null, rejection_reason = null, rejection_note = null, reapply_after = null where id = who;
  update public.coach_games set status = 'approved' where coach_id = who and status = 'under_review';
  update public.uploads u set answered_at = now() from public.coach_games g where g.id = u.coach_game_id and g.coach_id = who and u.kind = 'rank_proof' and u.answered_at is null;
  insert into public.emails (dedupe_key, account_id, kind, data) values ('application_approved:' || who, who, 'application_approved', '{"path": "/coach/dashboard"}');
  return format('Done. %s is approved and emailed what to do next.', coach);
end $$;

revoke all on team.listings, team.rank_proof from public;
revoke all on all functions in schema team from public;
