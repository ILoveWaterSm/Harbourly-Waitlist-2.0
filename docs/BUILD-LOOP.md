# Build loop

How the webapp is built, one small slice at a time. **A new session starts here:** read this file, find the first unticked slice, work through its stage, then hand over. Stages are explained in `WEBAPP-BUILD-ORDER.md`.

## The loop, for each slice

1. **Pick** the first unticked slice below.
2. **Read only what it needs:** its entry in `design/BUILD-ORDER.md`, the matching section of `design/DECISIONS.md` and diagram in `design/USER-FLOW.md` (search for the heading, don't read the whole file), and its mockup in `design/pages/` if it has one. Use the mockup's text and layout; take the look from "Look" below. Skip the mockup's harness code.
3. **List what done means** before coding, as steps in `web/e2e/flows/<name>.mjs`: every state, button and rule.
4. **Build** database, then logic, then page.
5. **Check:** `cd web && npm run check -- <flow>` while working, `npm run check` before committing. It runs the look check, rule tests, build and click-throughs together, in seconds.
6. **Look** once at one desktop and one phone screenshot (`SHOTS=1`). Fix what's wrong.
7. **Fix only what failed, at most 3 rounds.** Then write it under "Stuck" and move on, or stop if later slices need it. Never weaken, skip or delete a check to pass.
8. **Save:** tick the slice, commit, push.

At the end of a stage, run the whole check, then hand over to a new session for the next stage. **Stop for the owner after stages 2, 7 and 9**, with screenshots. No parallel agents. One independent review of the diff at the end of stages 4, 7 and 8 (money and private data).

## Handing over

When a stage is done, everything is pushed and GitHub's check is green, and no owner stop is due:

1. Update the ticks, "Decided while building", "Waiting on the owner" and "Stuck".
2. Start the next stage with the `create_session` tool: this repository, `source_revision` and `outcome_branch` both set to the working branch, and a short prompt that names the stage and points to this file. Start one session only, then stop pushing.
3. If that tool is missing or refused, tell the owner in one line which stage is next.

Tell the owner in a few plain sentences what works now. At an owner stop, don't start the next stage: send screenshots and ask.

## Rules that don't bend

- If the spec is unclear, take the simplest reading, note it under "Decided while building", carry on.
- Pages read through `readAs()` so row-level security applies. Writes happen on the server, check who is asking, and lock the booking row first.
- Limits come from `src/lib/time.ts`, amounts from `src/lib/money.ts`. Never repeat a number in a page.
- Emails, refunds and payouts are rows written in the same transaction as the change that causes them, and sent afterwards.
- Outside services (payments, phone codes, calls, image check, email) sit behind one small file each in `src/lib/services/`, with a stand-in used when its key is missing. A stand-in must never run on the live site.
- Migrations are only added, never edited, once pushed.
- New tables, views and functions are private until a migration grants them. `db.test.ts` lists every read that is allowed; change that list only on purpose.
- `supabase/seed.sql`, `supabase/local/` and `TEST_LOGIN` never go near the live site.

## Look

Agreed 23 Dec 2026: the original waitlist look, without the habits that make a design look AI-made. This replaces "Visual rules for the webapp" in DECISIONS.md where they differ.

- **From the waitlist site:** navy ground with the faint grid and film grain, card style (soft tonal fall, thin green top line, deep shadow), Sora headings, Geist text, one green, pill buttons, logo. The live call screen stays plain.
- **Never:** spaced-out capital labels, small labels above headings, monospace for dates, prices or ranks (only running clocks and codes), details joined with dots, arrows after link text, emoji, icons in tinted squares, coloured dots before statuses, gradient text, a stack of identical cards where one list would do. `npm run check` catches most of these.
- **One of each per view:** one page title, one green button, one lit card.
- Lists of things are one panel with rows, not a card per row.
- The mascot (`/mark.png`) appears in empty and lost states only.
- Order on a page: title, what needs action, details, history.
- Copy is plain, second person, British spelling. Errors say what happened and what to do.

## Progress

Stage 1, foundation
- [x] Project, tokens, components, shell, phone menu, 404 and error pages
- [x] Database with rules and read access, seed cast, money and time rules, check command
- [x] Its own preview link: Vercel project `harbourly-web`, root folder `web`, connected to its Supabase database

Stage 2, find a coach
- [x] Browse coaches: filters, sorting, converted prices, next free time, load more, empty and error
- [x] Coach profile: about, showcase, games, availability, reviews, own profile, not found
- [x] **Stop: the owner reviews the look** (approved 23 Dec 2026)

Stage 3, accounts
- [x] Sign up, verify email, log in, log out, Google, forgot and reset password
- [x] Finish setting up: age, country, phone code, username, terms
- [x] After-login order (setup, terms, back to the booking, dashboard), updated terms, sign in to continue, session expired

Stage 4, book and pay
- [x] Pick a slot and hold it
- [x] Checkout summary, release, hold running out
- [x] Payments: stand-in, Stripe, Xendit, signed messages, payment return
- [x] Independent review

Stage 5, manage the booking
- [x] Session detail before the session, both roles; My sessions; Coach sessions
- [x] Gamer dashboard and To do page
- [x] Cancelling and refunds; timed jobs; email sending and reminders
- [x] Rescheduling

Stage 6, live session
- [x] Join, wait, voice, attendance, leave and rejoin
- [x] Chat, camera, screen share, blocked microphone
- [x] Time banners, ending by agreement, no-show, ended screen

Stage 7, after the session
- [x] Confirm, auto-release, payout; reviews
- [x] Report a problem, responses from either side, evidence, outcomes
- [x] Team functions for refund, release and split; independent review
- [x] **Stop: the owner walks the whole path** (go-ahead for Stage 8 given 23 Dec 2026)

Stage 8, become a coach
- [x] Application, draft, submit, reject, resubmit, wait, not eligible
- [x] Payout setup, image check, profile setup, going live
- [x] Coach dashboard before going live; independent review

Stage 9, run a profile
- [x] Coach dashboard when live; coach profile settings; rank update; add a game; preview
- [x] New Coach label, reliability counts
- [x] Account settings, delete account
- [ ] **Stop: the owner reviews the whole app**

Stage 10, debut
- [ ] Full pass on every flow, security, accessibility and speed
- [ ] Live keys, terms, alerts, backups, private beta

## Decided while building

- Owner's answers, 23 Dec 2026: build order approved with the recommended answers (Stripe countries first, app at `app.harbourly.gg`, voice intro and portfolio after the debut, pages 11 to 25 straight in code, password asked once at sign-up). Three review stops instead of one per stage.
- Three extra fictional coaches (Sable, Orin, Junebug) so the list is long enough for "Load more".
- The halved price rounds the gamer's half down and gives the odd cent to the coach's half.
- Exchange rates are fixed rows in `currencies` for now; a source is still to be chosen.
- Cambodia, Laos and Myanmar gamers see prices in US dollars.
- A no-show report can also come from a booking that is already in session, because the gamer waiting counts as someone joining.
- Max price choices are S$30, 40, 50 and 60, turned into round numbers in the viewer's currency.
- Visitors see the currency and time zone of the country they visit from; Singapore when that isn't known or supported.
- Browse filters and sorts in the server's memory, which is fine for hundreds of coaches. Move it into the database if the list grows past that.
- The `test-state` cookie (`slow` or `down`) shows loading and error states in tests. It works only where `TEST_LOGIN` does.
- The profile's header shows at once and the rest loads under it, so an unknown coach is a true "not found" page.
- A review with no words shows its stars only. The profile's preview mode comes with coach settings in Stage 9.
- "Edit profile" links to `/coach/profile`, which Stage 9 builds.
- Showcase test images are in `web/public/test`. Uploaded images need `NEXT_PUBLIC_IMAGES_URL` on the live site.

Accounts (Stage 3). What later stages need:

- **Guard:** every page and server action that needs an account starts with `const viewer = await requireViewer('/this/page')` from `lib/viewer.ts`. It handles login, setup, suspended and terms, and comes back to that page. `getViewer()` is only for public pages: it doesn't stop someone who still owes us the terms.
- **Click-throughs:** `open('snapking')` skips the login page (a `test-login` cookie, dead on the live site). `logIn(page, email)` does it for real; every seed account's password is `harbour-test-1`. `live()` runs the same build as the live site would.
- **Emails now in the outbox:** `verify_email`, `reset_password`, `reset_password_google`, `already_registered`, `password_changed`. `data.path` is a page on this site; Stage 5 adds `APP_URL` in front. Clear `data` once a link has been sent, since it holds the link. `emails.account_id` now points at the sign-in (same id), as two of these go out before the account exists, so read the address from `auth.users`.
- New Terms of Service: change `TERMS_VERSION` in `lib/terms.ts`, and send the "Terms updated" email (Stage 5).
- `/dashboard` and `/coach/apply` are placeholders for Stages 5 and 8. The booking step is `/coaches/<username>/book`; the login page names the coach when it sees that address.

Choices made:

- Supabase only answers "is this password right" and "who is this Google account". Sessions are our own rows, so signing out or changing a password ends them at once. They last 30 days without a visit.
- Verify and reset links are ours too (24 hours and 1 hour, once each, newest only). The emailed link opens a page with a button, so mail scanners can't use it up. A verify link logs in only the browser that signed up; elsewhere it asks for the password.
- Signing up with an email that already has an account looks the same as any sign-up, and the email itself says so. This replaces the "email already used" error in BUILD-ORDER.md, which would undo the care taken in forgot password.
- Passwords: 10 to 72 characters, and not an obvious one. No strength meter.
- "Another country" in the list leads to "Harbourly isn't available in your country yet."
- Under 18: nothing is saved, and they can correct a mistyped date.
- Phone numbers from outside the ten countries are accepted (DECISIONS.md says look closer, don't block); Twilio's country settings are the real limit. One number can be used on more than one account, as no rule says otherwise.
- After setup, someone who came from a booking goes back to it, even if they chose coach.
- Time zone and currency start from the country. Stage 9's settings change them.
- A suspended account can only see a page saying so, with the support address.
- Limits on tries are in `lib/limits.ts`.

Book and pay (Stage 4). What later stages need:

- **Stage 5's timed job must call `runOutAll()`** from `lib/bookings.ts`. Until then a lapsed hold counts as free everywhere, and is released when someone next touches it.
- **Refunds:** money that arrives late or twice becomes a payment with status `returned`, a pending refund row in `transfers`, and a `payment_returned` email, all in one transaction. Stage 5 sends them. A refund goes to `payments.provider_charge`, and `transfers.payment_id` says which payment it belongs to.
- **Emails now in the outbox:** `payment_received` (`data.as` is gamer or coach; the coach's must not show the fee or total), `hold_ended`, `payment_returned`. Write them with `putEmail` from `lib/outbox.ts`.
- `bookings.commission_rate` is fixed when the time is held. Pass it to `settle` and `payout`; don't use today's rate.
- Read the other person's name through the `booking_people` view. Only the gamer sees `payment`, `platform_fee` and `total` there. The gamer's own booking comes from `getOwnBooking`.
- Signed-in people can't read `platform_fee`, `total` or `payment_finishing` from `bookings`, so name the columns you want; `select *` is refused. A new column on `bookings` is private until a migration grants it.
- **Never call a provider while a booking is locked.** Ask first, then lock and check again, as `release` and `startPayment` do.
- `/sessions/[id]` and `/coach/sessions/[id]` are linked from the confirmation page and emails, and don't exist until Stage 5.
- Without keys, paying goes to a pretend page, `/test-pay/<ref>`, which is not found on the live site.
- In click-throughs a gamer can hold one time only, so each step that holds a time uses its own gamer.

Choices made:

- One hold per gamer at a time. Holding another time lets go of the first.
- Before a time is let go, its payment page is closed at the provider. If a payment is still going through, the time stays held. If it has been paid, the booking is confirmed there and then, so a lost message can't leave someone charged and not booked.
- Only the provider's own word confirms a booking: its verified message, or its answer when we ask. The return page just waits.
- A payment of the wrong amount isn't accepted: what was paid goes back and the time is released.
- "You haven't been charged" is shown only when the provider has said so. Someone who comes back early sees "You haven't finished paying".
- The phone check, for accounts without a checked number, is on the Pick a slot page.
- docs.stripe.com and Xendit's docs couldn't be opened from here. Stripe was written from its own SDK's types, Xendit from search excerpts of its docs. As Xendit's exact message layout isn't confirmed, the code asks Xendit for the payment again and trusts only that answer.

Manage the booking (Stage 5). What later stages need:

- **Timed job:** `/api/jobs` runs `runJobs()` in `lib/jobs.ts` every minute: ending sessions, reminders, lapsed requests and holds, new terms, refunds, emails. Each part must be safe to run twice at once. New timed work goes there. In click-throughs, `job()` runs it.
- **Stage 6:** Join leads to `/sessions/[id]/live` for both roles, and doesn't exist yet. It is offered from 10 minutes before the start to the end. `endSessions` moves a booking still `confirmed` or `in_session` to `pending_confirmation` an hour after its start and sets `release_at` 72 hours later. If a session ends earlier by agreement, do the same and write the same `session_ended` email with the same key.
- **Stage 7:** payouts from late cancellations already wait in `transfers` (`kind = 'payout'`, `pending`). `sendRefunds` in `lib/refunds.ts` only takes refunds, and is the pattern to copy. Auto-release after 72 hours isn't built. The dashboard's "Confirm or report a problem" and "Leave a review" lead to `/sessions/[id]`, whose panels for later states (`Other` in `SessionPage.tsx`) only explain; add the buttons there. A report a coach files doesn't show on the gamer's dashboard yet.
- **Stage 10:** `transfers.status = 'failed'` means a refund needs a person. `emails` with 10 `attempts` and no `sent_at` was never delivered. Alert on both.
- **Emails:** add a kind to `compose()` in `lib/emails.ts`, then write it with `putEmail`. The words are put together when it is sent, so they match the booking then; returning null marks it `skipped`. The coach's version must never show the gamer's total or refund.
- **Click-throughs:** `gamer()` makes a gamer of the step's own, `booking(gamer, coach, near(hours), status)` a paid booking, `startAt` moves one. Rule tests share one database, so test files run one after another.
- `gamer_refund` is private on `bookings` and read through `booking_people`, by the gamer only.

Choices made:

- A session page has one address per role, `/sessions/[id]` and `/coach/sessions/[id]`. Cancelling and asking for a new time are steps in the address (`?step=cancel`, `?step=move`).
- The coach's cancel step says the gamer is "refunded in full" without the amount, because coaches never see the platform fee. The mockup showed it.
- If the last hour begins while someone is deciding, nothing is cancelled until they have seen the new amount.
- After declining a coach's request, the gamer can cancel for a full refund at any time before the start, until they press "Keep original time". This isn't in To do; the session page asks.
- An offered time can be picked only while it is at least 2 hours away, as for a new booking. Offers themselves must be at least 24 hours away.
- Withdrawing a request sends no email, as DECISIONS.md lists none.
- Reminders go only to sessions that were settled by then, so booking for tonight doesn't bring a "24 hours before" email.
- The dashboard's Coming up says when Join opens and links to the session, without a second, disabled Join button.
- The review window counts from when the session is completed.

Live session (Stage 6). What later stages need:

- **Where things are:** `lib/live.ts` (rules, attendance, chat, ending), `/api/sessions/[id]` (what the room asks and does), `app/sessions/[id]/live` (the page), `lib/services/calls.ts` and `call.browser.ts` (LiveKit, server and browser halves, each with a stand-in).
- **Stage 7, links waiting for pages:** the ended screen's Confirm goes to `/sessions/[id]?step=confirm`, which so far only opens the session page. Report goes to `/sessions/[id]/report` and `/coach/sessions/[id]/report`, and the gamer's no-show button to `/sessions/[id]/report?reason=no-show`. The report pages don't exist yet.
- **Stage 7, no-shows:** the server must check again that 15 minutes have passed and the other person never came. `hasCome` in `lib/live.ts` decides that from `attendance`: being in the call only before the start doesn't count. A row with no `left_at` counts as there. Team decisions should read `attendance`, where `how` says left, dropped, switched device or closed.
- **Stage 7, closing the room:** moving a booking to `disputed` is enough. Both browsers go to the session page within seconds, and `closeCalls` shuts the call within a minute; call `soon(closeCalls)` to do it at once.
- `endSessions` moved to `lib/live.ts`. A session that ended early has its own `ended_at` and `release_at`, so count from those, not from the start.
- **Click-throughs:** `minute(page, id, 50)` sets a browser's clock for the live session to 50 minutes after the start (a `test-clock` cookie, dead on the live site). Book with `near(1)` so the real timed job doesn't end it. Only the live session follows that clock.
- Signed-in people can now read `attendance` for their own bookings.

Choices made:

- Someone waiting in the call before the start doesn't make the booking "In session"; that happens at the start. Otherwise a coach arriving early would take away the gamer's right to cancel.
- Ending early can't be asked for before the start or while alone; the button explains why. If both ask at once, it ends.
- Attendance comes only from the call provider's signed messages. Chat and end requests go through our own server, so they work even when the call can't connect.
- The page asks our server every 8 seconds while the call is up (3 when not), and at once when the other browser signals a change.
- Each reminder shows for one minute; an end request takes its place.
- Someone who leaves on purpose shows as "left", someone who drops as "lost connection". A browser that crashes takes about 20 seconds to be noticed.
- Joining on a second device moves the call there. After a drop, the microphone and camera come back as they were; a shared screen has to be started again.
- A shared screen carries no sound. Closing the browser's own window to choose a screen isn't treated as an error.
- If both people start sharing in the same moment, the coach's screen stays.
- The coach's waiting line says "half your price, less Harbourly's commission", as elsewhere.
- docs.livekit.io couldn't be opened from here, so the LiveKit version was written from its own packages and search excerpts. It was then run against LiveKit's own server (1.14.1, built from source) on this machine, with two desktop browsers: voice, camera, 1080p screen share, chat, leaving, a crash, a frozen server, taking over on a second device, ending, and its signed messages all worked. That run isn't part of `npm run check`, which uses the stand-in.

After the session (Stage 7). What later stages need:

- **Where things are:** `lib/after.ts` (confirm, auto-release, reviews), `lib/reports.ts` (what can be reported, responses, the automatic refund), `lib/transfers.ts` (sends refunds and payouts; was `refunds.ts`), `lib/uploads.ts` and `services/files.ts` (evidence). `docs/TEAM.md` is the team's own guide.
- **Money is settled in one place,** the database function `settle_booking`. Never set `completed`, `refunded` or `split` yourself. Reports end through `settle_dispute`, which calls it.
- **Stage 9, New coach:** completed sessions aren't counted yet, and the label isn't dropped. A refund for the gamer or a coach no-show already sets `new_coach_progress` back to 0, writes the `new_coach_reset` email and adds a row to `coach_incidents` (`no_show` or `dispute_upheld`).
- **Stage 9, coach dashboard:** a report the gamer made should be in the coach's to-do. `getReports` and `canRespond` say when. The gamer's dashboard already does this for a coach's report.
- **Stage 10, alerts:** the team hears nothing of a new report, or of money that is stuck. Alert on `team.reports` rows without `wait_until` and on `team.stuck_money`.
- Emails that need the report get it from `data.report`. A coach's email never shows the gamer's total or refund; `reports.test.ts` checks.

Choices made:

- Confirming takes two steps, because it can't be undone.
- What a person can do goes by the booking's status, so a report still counts if the 72 hours are over but the timed job hasn't run yet.
- "Didn't show up" is offered only if the call's record says the other person never came. The automatic refund checks that record once more; if they did come, a person decides.
- Every report settled as a refund counts against the coach, as DECISIONS.md says, also one about technical problems.
- Problems with the payment can be reported for 30 days after the money was settled, by whoever's money moved. They stay between that person and Harbourly.
- Gamers can respond to a coach's report the same way, with the same 48 hours.
- Pictures are drawn again before anyone can open them, which removes location and other hidden details and refuses files that aren't pictures. PDFs are only checked to be PDFs, so their hidden details stay, and they are downloaded rather than opened.
- Files that were added but never sent are deleted after a day. Pictures are kept at no more than 16 megapixels, and each server opens one at a time, because an open photo can take hundreds of megabytes.
- Both people can have a payment problem open at once. Neither is told of the other's.
- When a provider has refused a refund or payout for good, `team.try_again` sends it under a new id (`transfers.sent_as`). Otherwise the id stays the same, which is what stops it going out twice.
- docs.stripe.com, docs.xendit.co and Supabase's documentation couldn't be opened from here. The payouts and storage were written from the providers' own packages and search excerpts.

Becoming a coach (Stage 8). What Stage 9 and 10 need:

- **Where things are:** `lib/application.ts` (words and rules, shared with the browser) and `lib/apply.ts`; `lib/payouts.ts` and `services/payout-accounts.ts`; `lib/profile-rules.ts` (shared) and `lib/profile.ts`; `lib/uploads.ts` for every file, with `services/moderation.ts` for the image check. Pages are in `app/coach/`.
- **Going live is decided in one place,** the database function `go_live`. Call `goLive(id)` after any step that may have been the last; the timed job tries too. A coach's status can only move as USER-FLOW.md says, and the trigger `coach_move` refuses the rest.
- **Stage 9, coach dashboard:** the `live` state in `app/coach/dashboard/page.tsx` is a placeholder. The states before it are finished.
- **Stage 9, profile settings:** `lib/profile.ts` saves only while the status is `approved` (`change`); let `live` through for the settings page, and keep the rule that at least one hour and one price stay. The forms in `app/coach/setup` can be reused. `removePicture`, photos and banners already work for live coaches. Replacing a showcase image in place and changing the order aren't built.
- **Stage 9, account settings:** photos work for everyone already: `Picture kind="avatar"`. The country and currency can't change once payouts are begun or a price is set; the trigger `home` refuses it, so show it as locked.
- **Stage 9, rank update and new game:** `coach_games.pending_rank` and the listing statuses exist. Proof uploads (`rank_proof`) are tied to a game and only open while the application is a draft or sent back, so `proving` in `lib/uploads.ts` needs another case.
- **Stage 9, payouts:** a live coach's payout account can stop being verified. The status follows the provider's message, payouts then wait, and the payout page says what to do. The live dashboard should say so too.
- **Stage 10, alerts:** the team hears nothing of a new application. Alert on `team.applications`.
- **Click-throughs:** steps in a flow's `last` run after all others. Put anything there that adds a live coach.

Choices made:

- Up to 5 screenshots for each game, at least one. The team approves or returns the whole application, with every game in it.
- After a rejection the flagged part has to change before it can be sent again. Every rejection from the third on means a 14-day wait; they can edit meanwhile.
- The display name can't pose as the Harbourly team. A price can be at most 100 times the lowest one (S$1,000), to catch slips.
- Hours are whole hours, set per day as ranges, in the coach's own time zone.
- A photo is cropped to a square from its middle. See-through parts are filled in before the check, so what is checked is what is shown.
- If the image check doesn't answer, or its answer lacks a number we go by, the picture isn't used and the person is asked to try again. Captions are checked the same way; the bio and name aren't, as DECISIONS.md lists only images and captions.
- Xendit emails coaches its link and can't be asked twice for the same account. If its answer is lost, the coach is sent to support, and `team.set_payout_account` sorts it out.
- The reminder to finish goes out once, 3 days after approval, and only if there is something the coach can do.
- docs.stripe.com, docs.xendit.co and sightengine.com couldn't be opened from here. Those parts were written from Stripe's own package, search excerpts and general knowledge of the services.

Running a profile and account settings (Stage 9). What Stage 10 needs:

- **Where things are:** `lib/coach-dashboard.ts` and `app/coach/dashboard/Live.tsx`; `lib/listings.ts` (new games and ranks) and `app/coach/profile`, which reuses the forms of `app/coach/setup` with `live`; `lib/account.ts` and `app/account`. The label, flags and suspensions are database functions in migration 16.
- **Alerts:** also on `team.listings`, `team.flags` and `team.deletions`. Nobody is told of any of them yet.
- **Erasing an account isn't built.** Someone asks, is logged out and hidden, and shows in `team.deletions`. Bookings and payments hang on the account's row, so it has to be emptied, not deleted, and the "it's done" email the page promises has to be written with it. It waits for the owner's answer below.
- **An email to an address that isn't the account's own** sets `emails.recipient`, which is wiped once sent.

Choices made:

- Gamers see the old rank until the team approves the new one, and a new game not at all until then. Proof counts for one question only, so each new rank needs new screenshots.
- Sessions already booked keep their price and time when a coach changes prices or hours. A live coach always keeps at least one hour and one price.
- The New coach label drops after 5 sessions paid in full since the last reset, and never comes back. A split counts neither way. The coach sees the count; nobody else does.
- A flag means two or more no-shows or late cancellations ever, or three coach cancellations in 30 days, with something new since the team's last decision.
- Suspending a coach leaves booked sessions, unless the team calls them off. Suspending a whole account calls them all off, with full refunds. A called-off session says "The Harbourly team cancelled this session" and never says why.
- Changing an email or password, and deleting an account, asks for the password again. Someone who logs in with Google adds a password through an emailed link before they can change their email.
- A username can change three times in 30 days. The old one is free for others at once, and links to a coach's old address stop working.
- A coach's currency is always their country's. A gamer who chose another one is moved to it when they start an application.
- Deleting is also blocked by a payout still on its way and an open payment report, not only by sessions and disputes.

## Waiting on the owner

- **Deleted accounts, before the app can go live.** Decide what is wiped and what is kept (records of payments, reviews they wrote, chat and reports about others), and how soon after someone asks. This is a legal question, so check it against the privacy policy. Then the erasing itself can be built.
- **Changing an email** uses a Supabase call tested only against the pretend sign-in. Try it once with a password account, and once with an account that has both Google and a password: check that Google still logs in to the same account afterwards.

- **Coaches getting ready, before the first real coach.** Payout setup, the image check and public images are tested only against pretend services. They are **untested against Stripe, Xendit, Sightengine and Supabase Storage** until these are done:
  1. Say yes to **Sightengine** as the image check, or name another. Then `SIGHTENGINE_API_USER` and `SIGHTENGINE_API_SECRET` in Vercel, and one try with an ordinary photo, a refused one and a caption. Its answers' exact names weren't confirmed; if one differs, every picture is turned away with "We couldn't check", never let through.
  2. Supabase: in Storage, a **public** bucket called `images` with a 10 MB limit and no access rules. Then `NEXT_PUBLIC_IMAGES_URL` in Vercel, as in `web/.env.example`.
  3. Stripe Connect: Express accounts turned on, and a second webhook to `https://app.harbourly.gg/api/payouts/stripe` for events on **connected accounts**: `account.updated` and `capability.updated`. Its secret goes in Vercel as `STRIPE_CONNECT_WEBHOOK_SECRET`. Ask in the same question as below whether coaches in Singapore and Malaysia can have accounts that only receive transfers. Then set up one test coach in each country.
  4. Xendit: ask which way to make coaches' accounts. The code uses its version 2, which Xendit is replacing, and its pages say the change matters from 1 February 2027. The new version asks for more, so `xenditPayoutAccounts` will need changing before Philippine coaches join. Check too that a coach can be a private person rather than a business.
  5. Decide who looks at new applications, and how often. `docs/TEAM.md` says how. Nobody is alerted until Stage 10.


- **Payouts and reports, before the first real session.** Paying coaches and storing evidence are tested only against pretend services. They are **untested against Stripe, Xendit and Supabase Storage** until these are done:
  1. Supabase: in Storage, a **private** bucket called `evidence`, with a 10 MB limit per file and no access rules.
  2. Stripe Connect: one test payout to a test coach account. The coach's currency must be the one Stripe settles the gamer's payment in, or Stripe refuses it; for a Singapore account and a Malaysian coach, ask in the same question as below.
  3. Xendit xenPlatform: turned on, and `XENDIT_ACCOUNT_ID` (the main account's Business ID) in Vercel. Then one test payout to a test sub-account.
  4. Read `docs/TEAM.md` and decide who looks at reports, and how often. Nobody is alerted of new ones until Stage 10.

- **Calls, before anyone can hold a session.** The real version works against LiveKit's own server on one machine. It is **untested on LiveKit Cloud, on real phones, and between two networks** until these are done:
  1. A LiveKit Cloud account and project. Check the plan covers two people for an hour per session, with screen sharing, and which regions serve Southeast Asia.
  2. In the project's settings, a webhook to `https://app.harbourly.gg/api/calls/livekit`, signed with the same API key as below. Without it nobody's attendance is recorded, sessions never show as "In session", and every coach looks like a no-show.
  3. `LIVEKIT_URL` (starts with `wss://`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` in Vercel. Use a separate project for tests.
  4. Try one whole session with two people on different networks: one on a computer, one on an iPhone, then again with an Android phone. On each: voice, camera, watching a shared screen, the keyboard over the chat, locking the phone, switching from wifi to mobile data, and leaving and rejoining. Stage 6 is only "done" by its own definition once this works.
- **Emails, refunds and the timed job, before the app can go live.** Without the first two, nobody gets a verification link and nothing happens by itself. The real email and refund versions are written from the providers' own packages, as their documentation couldn't be opened from here, and tested only against a pretend provider. They are **untested against Resend, Stripe and Xendit** until these are done:
  1. Resend: a sending API key for `harbourly.gg` as `RESEND_API_KEY` in Vercel. Emails come from `hello@harbourly.gg`, with replies to `support@harbourly.gg`, so check that address is read. Check the plan's daily limit suits the number of emails.
  2. A long random `JOBS_SECRET` in Vercel, then run `web/supabase/live/timed-job.sql` once in the live project with the same secret.
  3. Stripe: add `refund.failed` to the webhook below. Try one full and one half refund with test keys.
  4. Xendit: try one full and one half refund with test keys. Check that the refund's `status` says `SUCCEEDED`, `FAILED` or `CANCELLED` when it ends; those words aren't confirmed, and any other counts as still waiting. Xendit may refuse part refunds for some payment methods, and those would need sending by hand.
- **Payments, before the app can take money.** The Stripe and Xendit versions are tested only against a pretend provider. They are **untested against the real ones** until these are done:
  1. **Ask Stripe first whether a Singapore account can pay coaches in Malaysia.** Its cross-border payout list names Singapore but not Malaysia, and other sources disagree. If not, Malaysian coaches need another payout route.
  2. Stripe: an approved account with Connect. Turn on only payment methods that finish at once (cards, wallets, PayNow and similar). Add a webhook to `https://app.harbourly.gg/api/payments/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. Then `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Vercel.
  3. Xendit: an approved account with Payment Sessions. Send payment session completed and expired messages to `https://app.harbourly.gg/api/payments/xendit`. Then `XENDIT_SECRET_KEY` and `XENDIT_WEBHOOK_TOKEN` in Vercel.
  4. Try one payment and one refused card with each provider's test keys before the live ones. Use separate accounts or webhooks for tests and the live site.
- **Sign-in, before the app can go live.** The real versions of sign-in and phone codes are written from the current documentation and tested only against a pretend provider. They are **untested against Supabase and Twilio** until these are done:
  1. Supabase: the migrations run on `harbourly-web` (below). In Authentication: Email provider on, "Confirm email" on, minimum password length 10, leaked password check on if the plan has it, IP address forwarding on under Rate Limits. Then `SUPABASE_URL` and a secret key (`sb_secret_...`, not the old service_role key) as `SUPABASE_SECRET_KEY` in Vercel.
  2. Google: an OAuth client in Google Cloud, with Supabase's callback address, and its ID and secret in Supabase's Google provider. Add `https://app.harbourly.gg/auth/callback` to Supabase's redirect addresses.
  3. Twilio: a Verify service (6 digits, SMS), an API key, the ten countries allowed under Verify geo permissions and Fraud Guard on. Then `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` in Vercel.
  4. `APP_URL=https://app.harbourly.gg` in Vercel. Never set `TEST_LOGIN` on the live site.

- Database: the app's project is `harbourly-web` (ref `mdfnnownwdprvtoqtelx`, Singapore), with migrations 1 to 5 run and `DATABASE_URL` set in Vercel. Migrations 6 onwards go in when the live site is next updated from the working branch, which needs the owner's yes. The older `harbourly` project holds earlier data. Don't touch any Supabase project from a build session.

## Stuck

Nothing.
