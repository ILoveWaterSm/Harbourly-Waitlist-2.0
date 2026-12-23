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
- [ ] Its own preview link (needs the owner: Vercel project with root folder `web`, and a database)

Stage 2, find a coach
- [x] Browse coaches: filters, sorting, converted prices, next free time, load more, empty and error
- [x] Coach profile: about, showcase, games, availability, reviews, own profile, not found
- [x] **Stop: the owner reviews the look** (approved 23 Dec 2026)

Stage 3, accounts
- [x] Sign up, verify email, log in, log out, Google, forgot and reset password
- [x] Finish setting up: age, country, phone code, username, terms
- [x] After-login order (setup, terms, back to the booking, dashboard), updated terms, sign in to continue, session expired

Stage 4, book and pay
- [ ] Pick a slot and hold it
- [ ] Checkout summary, release, hold running out
- [ ] Payments: stand-in, Stripe, Xendit, signed messages, payment return
- [ ] Independent review

Stage 5, manage the booking
- [ ] Session detail before the session, both roles; My sessions; Coach sessions
- [ ] Gamer dashboard and To do page
- [ ] Cancelling and refunds; timed jobs; email sending and reminders
- [ ] Rescheduling

Stage 6, live session
- [ ] Join, wait, voice, attendance, leave and rejoin
- [ ] Chat, camera, screen share, blocked microphone
- [ ] Time banners, ending by agreement, no-show, ended screen

Stage 7, after the session
- [ ] Confirm, auto-release, payout; reviews
- [ ] Report a problem, responses from either side, evidence, outcomes
- [ ] Team functions for refund, release and split; independent review
- [ ] **Stop: the owner walks the whole path**

Stage 8, become a coach
- [ ] Application, draft, submit, reject, resubmit, wait, not eligible
- [ ] Payout setup, image check, profile setup, going live
- [ ] Coach dashboard before going live; independent review

Stage 9, run a profile
- [ ] Coach dashboard when live; coach profile settings; rank update; add a game; preview
- [ ] New Coach label, reliability counts
- [ ] Account settings, delete account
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
- Showcase test images are in `web/public/test`. Uploaded images will need `NEXT_PUBLIC_IMAGES_URL` set (Stage 8).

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

## Waiting on the owner

- **Sign-in, before the app can go live.** The real versions of sign-in and phone codes are written from the current documentation and tested only against a pretend provider. They are **untested against Supabase and Twilio** until these are done:
  1. Supabase: the paused project turned back on (below), with the migrations run. In Authentication: Email provider on, "Confirm email" on, minimum password length 10, leaked password check on if the plan has it, IP address forwarding on under Rate Limits. Then `SUPABASE_URL` and a secret key (`sb_secret_...`, not the old service_role key) as `SUPABASE_SECRET_KEY` in Vercel.
  2. Google: an OAuth client in Google Cloud, with Supabase's callback address, and its ID and secret in Supabase's Google provider. Add `https://app.harbourly.gg/auth/callback` to Supabase's redirect addresses.
  3. Twilio: a Verify service (6 digits, SMS), an API key, the ten countries allowed under Verify geo permissions and Fraud Guard on. Then `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` in Vercel.
  4. `APP_URL=https://app.harbourly.gg` in Vercel. Never set `TEST_LOGIN` on the live site.

- Preview link: a Vercel project with root folder `web`.
- Database: permission to turn the paused Singapore Supabase project ("harbourly") back on. Don't restore it, or touch any Supabase project, without a yes.
- Stripe and Xendit applications; a LiveKit account at its stage.

## Stuck

Nothing.
