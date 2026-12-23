-- Test data only: the fictional cast from the design mockups. Never run on the live database.
create temp table cast_list (username text, name text, country text, established boolean, languages text[], bio text, reviews int, rating numeric, hours text);
insert into cast_list values
  ('lumen','Lumen','PH',false,'{English,Filipino}','Regional qualifier in Riftbound''s first season. I teach deck building, mulligans and how to read your opponent''s lines. Bring a decklist.',0,null,'evening'),
  ('pallas','Pallas','SG',true,'{English}','Mage and support main. I help solo queue players climb with better map awareness, vision and teamfight positioning.',8,4.6,'late'),
  ('marlowe','Marlowe','MY',false,'{English,Malay}','Duelist main. Aim routines, entry timing and trading with your team instead of dying alone.',0,null,'midweek'),
  ('kestrel.cod','Kestrel','SG',true,'{English,Mandarin}','Search and Destroy specialist. I break down your rounds: spawns, lines of sight and when to rotate. Good for players stuck in Master.',11,4.5,'late'),
  ('ghostline','Ghostline','MY',true,'{English,Malay}','Former university league captain. I coach Hardpoint rotations and team comms, and we go through your gameplay clips together.',24,4.6,'midweek'),
  ('tidewalker','Tidewalker','PH',true,'{English,Filipino}','Gold laner and long-time solo queue grinder. I focus on farming routes, wave control and late-game decisions.',41,4.8,'evening'),
  ('mirae','Mirae','SG',true,'{English,Korean}','Riftbound regional top 8 and Valorant Ascendant. Deck reviews, matchup prep and calm, structured feedback.',19,4.7,'weekend'),
  ('kairo.gg','Kairo','PH',true,'{English,Filipino}','Former MPL PH substitute. I coach jungle and roam: rotations, objective timing and drafting. Bring a replay or play live while I watch.',57,4.9,'evening'),
  ('nullpoint','nullpoint','MY',false,'{English,Malay}','Rifler and in-game leader. I review demos with you round by round: utility, positioning and mid-round calls.',0,null,'evening'),
  ('vexa','Vexa','SG',true,'{English,Mandarin}','Controller and Sentinel main. I focus on crosshair placement, utility and comms. We can review your VODs or you can play live while I watch.',32,4.8,'midweek'),
  ('rookcs','Rook','MY',true,'{English,Malay}','AWPer for a semi-pro team in Malaysia. Positioning, utility for AWP setups and how to win more of your duels.',15,4.7,'late'),
  ('hanabi.vlr','Hanabi','SG',true,'{English,Mandarin}','Initiator player. I coach team play: setups, retakes and how to lead a five-stack''s comms.',26,4.9,'weekend'),
  ('sable','Sable','PH',false,'{English,Filipino}','Roamer who shotcalls. We watch one of your losses and find the two or three moves that decided it.',0,null,'weekend'),
  ('orin.cs','Orin','SG',true,'{English}','Support player with ten years of Counter-Strike. Smokes, flashes and the boring positions that win rounds.',9,4.4,'evening'),
  ('junebug','Junebug','MY',true,'{English,Malay,Mandarin}','Sniper main in Call of Duty: Mobile. Loadouts, peeking and staying calm in ranked.',13,4.6,'weekend');

create temp table listing_list (username text, game text, rank text, price int, credentials text[]);
insert into listing_list values
  ('lumen','riftbound','Regional Qualifier, Top 16',125000,'{Regional Qualifier top 16 in season one}'),
  ('pallas','mobile-legends','Mythical Glory, 64★',3000,'{Mage and support main,Mythical Glory three seasons in a row}'),
  ('marlowe','valorant','Immortal 1',11000,'{Duelist main}'),
  ('kestrel.cod','cod-mobile','Legendary, Top 1,000',3300,'{Search and Destroy specialist,Top 1000 in two seasons}'),
  ('ghostline','cod-mobile','Legendary, Top 2,000',12000,'{Captained a university league team}'),
  ('tidewalker','mobile-legends','Mythical Immortal, 112★',150000,'{Gold lane main,Mythical Immortal since 2023}'),
  ('mirae','riftbound','Regional Qualifier, Top 8',3800,'{Regional Qualifier top 8}'),
  ('mirae','valorant','Ascendant 3',4000,'{Plays Controller and Initiator}'),
  ('kairo.gg','mobile-legends','Mythical Glory, 85★',185000,'{"MPL Philippines substitute, 2024 season",Jungle and roam main,Mythical Glory every season since 2021}'),
  ('kairo.gg','cod-mobile','Legendary, Top 500',210000,'{Top 500 in two seasons,Hardpoint and Control}'),
  ('nullpoint','counter-strike-2','Premier 21,450',15000,'{In-game leader for a local team}'),
  ('vexa','valorant','Immortal 2',4500,'{Controller and Sentinel main,Immortal for four acts}'),
  ('rookcs','counter-strike-2','Premier 24,800',18000,'{AWPer for a semi-pro team}'),
  ('hanabi.vlr','valorant','Radiant, #312 APAC',6000,'{Radiant in two acts,Led a five-stack in open qualifiers}'),
  ('sable','mobile-legends','Mythical Honor, 38★',98000,'{Roam main}'),
  ('orin.cs','counter-strike-2','Premier 19,900',3500,'{Ten years of Counter-Strike}'),
  ('junebug','cod-mobile','Legendary, Top 3,000',9500,'{Sniper main}');

create temp table gamer_list (username text, first text, country text);
insert into gamer_list values ('snapking','Sam','SG'),('mossy','Mia','SG'),('pixelpat','Pat','MY'),('laneghost','Leo','PH'),('tofubao','Tess','SG'),
  ('rankedrex','Rex','PH'),('quietstorm','Quin','MY'),('nightowl.ph','Nina','PH'),('bunnyhop','Ben','SG'),('sideways','Sid','ID'),('clutchcat','Cat','TH'),('fivestack','Finn','VN');

-- Everyone's password is: harbour-test-1
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
  select md5('harbourly:' || username)::uuid, username || '@example.com', crypt('harbour-test-1', gen_salt('bf', 6)), now()
  from (select username from cast_list union all select username from gamer_list) p;
insert into accounts (id, username, first_name, last_name, date_of_birth, phone, phone_verified_at, country, time_zone, currency, terms_version, terms_accepted_at)
  select md5('harbourly:' || p.username)::uuid, p.username, p.first, 'Test', '2000-01-15', c.dial_code || '80000' || lpad((row_number() over (order by p.username))::text, 3, '0'),
         now(), p.country, c.time_zone, c.currency, '2026-12', now()
  from (select username, name as first, country from cast_list union all select username, first, country from gamer_list) p join countries c on c.code = p.country;

insert into coaches (id, status, display_name, bio, languages, motivation, submitted_at, payout_provider, payout_account, payout_status, went_live_at, new_coach_progress, new_coach_until)
  select md5('harbourly:' || l.username)::uuid, 'live', l.name, l.bio, l.languages, 'I like helping people improve.', now() - interval '200 days',
         c.payout_provider, 'test_' || l.username, 'verified', now() - interval '190 days',
         case when l.established then 5 else 0 end, case when l.established then now() - interval '150 days' end
  from cast_list l join countries c on c.code = l.country;
insert into coach_games (coach_id, game_id, status, rank, price, credentials)
  select md5('harbourly:' || username)::uuid, game, 'approved', rank, price, credentials from listing_list;
insert into availability
  select md5('harbourly:' || l.username)::uuid, d, h from cast_list l, generate_series(0, 6) d, generate_series(0, 23) h
  where case l.hours when 'evening' then h between 19 and 21 or (d in (0, 6) and h between 14 and 16)
                     when 'late' then h between 21 and 23
                     when 'midweek' then d between 1 and 4 and h between 18 and 21
                     else d in (0, 5, 6) and h between 13 and 20 end;

-- Past sessions, so ratings and counts are worked out from real rows
create temp table review_text (n int, body text);
insert into review_text values
  (0,'We watched two of my losses and it was the same mistake both times. Fixed it that night.'),
  (1,'Clear and patient. I left with three things to practise instead of twenty.'),
  (2,null),(3,'Explained why, not just what. My map awareness is already better.'),
  (4,'Good session. Would have liked a bit more time on drafting.'),(5,null),
  (6,'Second time booking. Remembered what we worked on last time.'),
  (7,'Straight to the point and very honest about what was holding me back.'),(8,null),
  (9,'Up two ranks since our session. Worth it.'),(10,'Started on time, kept it relaxed, and I learned a lot.');
with s as (
  select gen_random_uuid() as id, l.username, l.rating, l.reviews, n, l.name,
         (select game from listing_list g where g.username = l.username order by price limit 1) as game,
         date_trunc('hour', now()) - (n * 3 + 2) * interval '1 day' as at,
         (select username from gamer_list order by md5(username || n || l.username) limit 1) as gamer
  from cast_list l, lateral generate_series(0, l.reviews - 1) n
), b as (
  insert into bookings (id, coach_id, gamer_id, game_id, starts_at, status, currency, price, platform_fee, hold_expires_at, confirmed_at, ended_at, completed_at, gamer_refund, coach_payout)
  select s.id, md5('harbourly:' || s.username)::uuid, md5('harbourly:' || s.gamer)::uuid, s.game, s.at, 'completed', a.currency, g.price,
         round(g.price * 0.06), s.at - interval '2 days', s.at - interval '2 days', s.at + interval '1 hour', s.at + interval '5 hours', 0, g.price - round(g.price * 0.12)
  from s join accounts a on a.username = s.username join listing_list g on g.username = s.username and g.game = s.game
  returning id
)
insert into reviews (booking_id, coach_id, gamer_id, game_id, stars, body, created_at)
  select s.id, md5('harbourly:' || s.username)::uuid, md5('harbourly:' || s.gamer)::uuid, s.game,
         case when (n * 7) % reviews < round((5 - rating) * reviews) then 4 else 5 end,
         (select body from review_text r where r.n = (s.n + length(s.username)) % 11), s.at + interval '6 hours'
  from s;

-- Showcase images and a banner. Drawn for testing, kept in public/test. Kairo has five, Vexa one, everyone else none.
create temp table showcase_list (username text, position int, file text, caption text);
insert into showcase_list values
  ('kairo.gg', 1, 'season', 'End of season: Mythical Glory, 85 stars'), ('kairo.gg', 2, 'map', 'The first rotation I teach every jungler'),
  ('kairo.gg', 3, 'notes', 'Notes I share after a first session'), ('kairo.gg', 4, 'bracket', null),
  ('kairo.gg', 5, 'scores', 'Hardpoint win from a scrim last month'), ('vexa', 1, 'aim', 'Immortal 2 at the end of this act');
with u as (
  insert into uploads (owner_id, kind, path, mime, bytes, file_name, check_status)
    select md5('harbourly:' || username)::uuid, 'showcase', '/test/' || file || '.webp', 'image/webp', 15000, file || '.webp', 'passed' from showcase_list
  returning id, path
)
insert into showcase (coach_id, position, upload_id, caption)
  select md5('harbourly:' || username)::uuid, position, u.id, caption from showcase_list l join u on u.path = '/test/' || l.file || '.webp';
update coaches set banner_path = '/test/banner.webp' where id = md5('harbourly:kairo.gg')::uuid;
