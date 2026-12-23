-- Applying to coach: a draft that saves itself, the team's answer, and sending it again.

-- A game is picked first and its rank typed after, so a draft may have none yet.
alter table coach_games alter column rank drop not null;
alter table coach_games add constraint rank_before_review check (rank is not null or status = 'draft');

alter table coaches add column approved_at timestamptz;
-- What was sent last. After a rejection, the part the team pointed at has to differ from this before it can be sent again.
alter table coaches add column submitted_as jsonb;
alter table coaches add constraint story_length check (char_length(motivation) <= 500);
alter table coaches add constraint link_length check (char_length(marketplace_url) <= 300);
-- Reasons are codes; src/lib/application.ts has the words.
alter table coaches add constraint known_rejection check (rejection_reason in ('rank_not_shown', 'proof_unclear', 'rank_too_low', 'link', 'story', 'other'));
alter table coaches add constraint known_section check (rejection_section in ('games', 'link', 'story', 'any'));
alter table coaches add constraint rejection_note_length check (char_length(rejection_note) between 1 and 500);
create index on coaches (submitted_at) where status = 'submitted';
create index on uploads (coach_game_id) where coach_game_id is not null;

-- USER-FLOW.md diagram 12. A ban can come at any stage.
create function check_coach_move() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and new.status <> 'banned' and not (old.status::text, new.status::text) in (
    ('draft', 'submitted'), ('submitted', 'rejected'), ('rejected', 'submitted'), ('submitted', 'not_eligible'), ('submitted', 'approved'),
    ('approved', 'live'), ('live', 'suspended'), ('suspended', 'live')) or old.status = 'banned' and new.status <> 'banned' then
    raise exception 'A coach cannot move from % to %', old.status, new.status using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger coach_move before update of status on coaches for each row execute function check_coach_move();

-- For the team ------------------------------------------------------------

/** Applications waiting for an answer, the longest waiting first. `look_closer`: the phone isn't from a country we serve, which is a reason to check, not to refuse. */
create view team.applications as
  select a.username as coach, c.submitted_at, c.rejection_count + 1 as attempt, a.first_name, a.last_name, a.country, not exists (select from public.countries k where starts_with(a.phone, k.dial_code)) as look_closer,
         (select string_agg(e.name || ': ' || g.rank, E'\n' order by e.position) from public.coach_games g join public.games e on e.id = g.game_id where g.coach_id = c.id) as games,
         c.marketplace_url, c.motivation, c.rejection_reason as last_rejected_for, c.rejection_note as last_note
  from public.coaches c join public.accounts a on a.id = c.id where c.status = 'submitted' order by c.submitted_at;

/** The screenshots behind each rank. `path` is where the file is in the "evidence" bucket. */
create view team.rank_proof as
  select a.username as coach, e.name as game, g.rank, u.file_name, u.path
  from public.uploads u join public.coach_games g on g.id = u.coach_game_id join public.games e on e.id = g.game_id join public.accounts a on a.id = g.coach_id
  where u.kind = 'rank_proof' and u.ready_at is not null order by a.username, e.position, u.created_at;

/** The application waiting under this username, held until the answer is in. */
create function team.waiting(coach text) returns uuid language plpgsql set search_path = '' as $$
declare c public.coaches;
begin
  select k.* into c from public.coaches k join public.accounts a on a.id = k.id where a.username = lower(ltrim(btrim(coach), '@')) for update of k;
  if c.id is null then raise exception 'There is no coach application from %', coach; end if;
  if c.status <> 'submitted' then raise exception 'The application from % is %, so there is nothing to answer', coach, c.status; end if;
  return c.id;
end $$;

/** Lets them in. They go live by themselves once payout, phone and profile are done. */
create function team.approve_coach(coach text) returns text language plpgsql set search_path = '' as $$
declare who uuid := team.waiting(coach);
begin
  update public.coaches set status = 'approved', approved_at = now(), rejection_section = null, rejection_reason = null, rejection_note = null, reapply_after = null where id = who;
  update public.coach_games set status = 'approved' where coach_id = who and status = 'under_review';
  insert into public.emails (dedupe_key, account_id, kind, data) values ('application_approved:' || who, who, 'application_approved', '{"path": "/coach/dashboard"}');
  return format('Done. %s is approved and emailed what to do next.', coach);
end $$;

/** Sends it back to be changed. They read the reason and the note, and keep everything they entered. From the third time on they wait 14 days. */
create function team.reject_coach(coach text, reason text, note text default null) returns text language plpgsql set search_path = '' as $$
declare who uuid := team.waiting(coach); said text := nullif(btrim(note), ''); part text; times int; until timestamptz;
begin
  part := case when reason in ('rank_not_shown', 'proof_unclear', 'rank_too_low') then 'games' when reason in ('link', 'story') then reason when reason = 'other' then 'any' end;
  if part is null then raise exception 'Unknown reason: %. Use rank_not_shown, proof_unclear, rank_too_low, link, story or other', coalesce(reason, 'none'); end if;
  if reason = 'other' and said is null then raise exception 'The reason "other" needs a note, which they read'; end if;
  select rejection_count + 1 into times from public.coaches where id = who;
  if times >= 3 then until := now() + interval '14 days'; end if;
  update public.coaches set status = 'rejected', rejection_count = times, rejection_section = part, rejection_reason = reason, rejection_note = said, reapply_after = until where id = who;
  update public.coach_games set status = 'draft' where coach_id = who and status = 'under_review';
  insert into public.emails (dedupe_key, account_id, kind, data) values ('application_rejected:' || who || ':' || times, who, 'application_rejected',
    jsonb_strip_nulls(jsonb_build_object('path', '/coach/apply/details', 'reason', reason, 'note', said, 'until', until)));
  return format('Done. %s can change it and send it again%s.', coach, coalesce(' from ' || to_char(until at time zone 'UTC', 'DD Mon YYYY'), ' now'));
end $$;

/** For fraud and fake proof. They can't apply again, and it can't be undone here. */
create function team.not_eligible(coach text) returns text language plpgsql set search_path = '' as $$
declare who uuid := team.waiting(coach);
begin
  update public.coaches set status = 'not_eligible' where id = who;
  update public.coach_games set status = 'declined' where coach_id = who and status = 'under_review';
  insert into public.emails (dedupe_key, account_id, kind, data) values ('application_closed:' || who, who, 'application_closed', '{"path": "/coach/dashboard"}');
  return format('Done. %s is told they can''t coach on Harbourly, and can''t apply again.', coach);
end $$;

revoke all on team.applications, team.rank_proof from public;
revoke all on all functions in schema team from public;
