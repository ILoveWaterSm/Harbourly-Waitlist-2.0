# For the team: applications, reports and stuck money

Run these in Supabase, in the `harbourly-web` project's SQL Editor. Each one does the whole job in one go: it moves the booking, sends the money and writes the emails. **Never change a booking, report or transfer by editing its row.** Every function answers with what it did, or says why it won't.

## Coach applications

```sql
select * from team.applications;                              -- waiting for an answer, the longest first
select * from team.rank_proof where coach = 'USERNAME';       -- the screenshots; open them in Storage, bucket "evidence", at this path
```

Compare each rank with its screenshot: the username and the rank should be in the same picture. `look_closer` means the phone number isn't from a country we serve. That is a reason to check, not to refuse. Then one of:

```sql
select team.approve_coach('USERNAME');                                                          -- approves every game in it
select team.reject_coach ('USERNAME', 'rank_not_shown', 'The Valorant picture shows Diamond.'); -- they can change it and send it again
select team.not_eligible ('USERNAME');                                                          -- closed for good; they can never apply again
```

- The reasons are `rank_not_shown`, `proof_unclear`, `rank_too_low`, `link`, `story` and `other`. The note is optional, except with `other`, and **they read it**.
- They have to change the part you pointed at before they can send it again. From the third rejection on, they also wait 14 days.
- Once approved they finish setting up and go live automatically. You don't need to do anything.
- If a coach in the Philippines writes that we couldn't tell whether their payout account was made, look for their email in Xendit's list of sub-accounts. If it's there: `select team.set_payout_account('USERNAME', 'ACCOUNT-ID');`. If not: `select team.set_payout_account('USERNAME');` lets them start again.
- Nobody is told of a new application yet, so look every day.

## New games and new ranks

A live coach can add a game or update a rank. Gamers see nothing of it until you say yes; with a new rank, they keep seeing the old one.

```sql
select * from team.listings;                                                      -- waiting for an answer, the longest first
select * from team.rank_proof where coach = 'USERNAME' and not earlier;           -- the screenshots for it; "earlier" ones were for a question already answered
select team.approve_game('USERNAME', 'valorant');                                 -- it's on their profile at once
select team.decline_game('USERNAME', 'valorant', 'proof_unclear', 'A note.');     -- they can send it again with other screenshots
```

- The reasons are `rank_not_shown`, `proof_unclear`, `rank_too_low` and `other`. The note is optional, except with `other`, and **they read it**.
- Look every day, as with applications: nobody is told yet.

## Reports

```sql
select * from team.reports;                                    -- the ones to decide are on top
select * from team.attendance where booking = 'BOOKING-ID';    -- who was in the call, and when
select * from team.chat       where booking = 'BOOKING-ID';    -- the session chat
select * from team.evidence   where report  = 'REPORT-ID';     -- files; open them in Storage, bucket "evidence", at this path
```

`about` says what kind of report it is.

**About a session.** The payment is held until you decide. If `wait_until` is filled in, the other person can still respond, so leave it. Then one of:

```sql
select team.refund ('REPORT-ID', 'The call shows nobody joined.');   -- everything back to the gamer; counts against the coach
select team.release('REPORT-ID', 'The session went ahead.');         -- the coach is paid in full
select team.split  ('REPORT-ID');                                    -- only when the gamer didn't show up: half each
```

- The note is optional, and **both people read it**. Never put anything private in it, or anything one told us about the other.
- It can't be undone.
- To decide before the time to respond is over: `select team.refund('REPORT-ID', 'Why it can''t wait.', early => true);`
- In a note, write an apostrophe twice: `didn''t`.
- A coach who is reported as not showing up and stays silent for 24 hours is settled automatically, unless the call's record says they came.

**About a payment.** Only the person who reported it sees it. Look the payment up at Stripe or Xendit, put it right there if needed, then answer. Answering moves no money.

```sql
select team.look_into('REPORT-ID');                                  -- optional: they see "Under review"
select team.answer   ('REPORT-ID', 'The second charge was a hold. Your bank lets go of it within 5 days.');
```

## Stuck money

```sql
select * from team.stuck_money;   -- 'failed' needs you; 'pending' is still being tried
```

`last_error` says what went wrong. If it can be fixed (the coach's payout account wasn't verified, the balance was empty), fix it and have it tried again. It can't go out twice. A refund that came back will usually come back again, for example because the card is closed, so agree another way with the gamer first.

```sql
select team.try_again('TRANSFER-ID');
```

If it can't, first check at Stripe or Xendit that it really didn't go out. Send it by hand, then note it here with the reference:

```sql
select team.sent_by_hand('TRANSFER-ID', 'REFERENCE');
```
