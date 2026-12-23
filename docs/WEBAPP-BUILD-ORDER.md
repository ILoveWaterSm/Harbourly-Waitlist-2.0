# Harbourly webapp: code build order

The order the real webapp is built in, up to the debut (first public release). Written 22 Dec 2026. **Approved 23 Dec 2026** with the recommended answers. How it is worked through, the agreed look and progress: `BUILD-LOOP.md`.

`design/BUILD-ORDER.md` is the order the pages were *designed* in. This file is the order they are *coded* in, which differs because code depends on data. Behaviour comes from `design/DECISIONS.md` and `design/USER-FLOW.md`; if this file disagrees with them, they win.

## How it is ordered

1. **One working path first.** Browse, book, pay, hold the session, confirm, coach paid. Everything else hangs off that path.
2. **Each stage ends in something you can click through** on a preview link. The owner reviews after stages 2, 7 and 9.
3. **Test coaches first, coach sign-up later.** The gamer side runs on seeded coaches (the fictional cast in the mockups), so it doesn't wait for coach onboarding.
4. **Outside services sit behind one small interface each**, with a stand-in version. A slow approval from Stripe or Xendit never stops the build.
5. **Rules live on the server and in the database**, not in the page: prices, refund amounts, time limits, who can see what.

## Design approach

- The look comes from the waitlist site through the design system already extracted from it: same colours, fonts, logo, buttons and green accent. The app also uses the waitlist's background grid, grain and card style. See "Look" in `BUILD-LOOP.md`.
- Pages 01 to 10 are designed. They are ported to code state by state.
- Pages 11 to 25 have a written spec but no mockup. They are built directly in code from the same components, and reviewed on the preview link.
- Content hierarchy, checked on every page: one page title, one primary action, what needs action first, then details, then history.
- Loading, empty and error states are part of each page, not a later pass.
- The Impeccable pass comes after the debut build works. Colours, spacing and type stay in tokens so that pass doesn't touch logic.

## Stack

| Job | Choice | Status |
|---|---|---|
| App | Next.js 16, React 19, TypeScript, CSS Modules | Agreed in DECISIONS.md |
| Hosting | Vercel, as a second project; the waitlist site stays live and untouched | Proposed |
| Code location | `web/` in this repo, beside the designs it is built from | Proposed |
| Database, sign-in, files, chat, timed jobs | Supabase, Singapore region | Supabase agreed; the rest proposed |
| Email | Resend (`harbourly.gg` is already verified for sending) | Proposed |
| Payments | Stripe (SG, MY), Xendit (PH) | Agreed; account setup to confirm |
| Phone codes | Twilio Verify | Proposed |
| Voice, camera, screen share | LiveKit Cloud | Proposed |
| Image check | One moderation service | To choose |

---

## Stage 0: Decisions and accounts

Runs alongside stages 1 to 3. Needs the owner.

- Answer the questions at the end of this file.
- Apply to Stripe and Xendit for marketplace payments: holding funds until a session is confirmed, paying coaches in their country, and splitting refunds. **Start this first; approval time is outside our control.**
- Open the other accounts as their stage approaches: Google sign-in (3), Twilio (3), LiveKit (6).
- Have the marketplace terms and privacy policy drafted. The current terms allow ages 13 to 17 with parental consent, while the webapp is 18+ only, and they don't cover bookings, fees, refunds or recorded chat.

## Stage 1: Foundation · M

- Next.js project in `web/`, deployed to its own preview link.
- Tokens, icons and the shared components ported from `design/foundations`, with the app shell, top nav, sidebar and mobile menu.
- Database: accounts, coaches, game listings, availability, bookings, payments, reschedules, reviews, disputes, messages. Row-level security on every table.
- Two rules enforced by the database: a coach can't be booked twice for the same hour, and a booking only moves between the statuses in USER-FLOW diagram 11.
- One place each for money (6% fee, 12% commission, 50/50 split, rounding) and time (time zones, the 1h, 24h, 48h and 72h limits), with tests against the exact amounts in DECISIONS.md.
- Seed data: the mockup cast. Automatic checks on every push.
- Stop the waitlist deployment serving the `design/` and `docs/` folders.

**Done when:** the empty shell matches the mockups on desktop and phone, and the money and time tests pass.

## Stage 2: Find a coach · M

Pages 01 Browse coaches, 02 Coach profile, plus 404 and error pages (from 25).

- Filters, sorting, load more, converted prices, next free time, availability preview, reviews, showcase. All on seeded data, viewable logged out.

**Done when:** a visitor can go from the coach list to a profile with real database data.

## Stage 3: Accounts · M

Pages 11 to 16, plus sign-in-needed and session-expired (from 25).

- Email and password, Google, email verification, password reset, phone code, 18+ and country checks, terms acceptance.
- Sends people back to the booking step they came from.

**Done when:** every branch of USER-FLOW diagram 2 works.

## Stage 4: Book and pay · L

Pages 03 Pick a slot, 04 Checkout summary, 05 Payment return.

- 30-minute hold, price and fee fixed at booking, hold expiry, paying again after a failure.
- Payment stand-in first, then Stripe in test mode, then Xendit in test mode. A booking is confirmed only by the provider's signed message, never by the return page.
- "Payment received" and "Slot released" emails.

**Done when:** two people trying for the same slot can't both get it, and a test payment confirms a booking even if the browser is closed.

## Stage 5: Manage the booking · L

Pages 09 Gamer dashboard (with To do), 10 My sessions, 06 Session detail (gamer and coach views, before the session), 23 Coach sessions.

- Order inside the stage: lists and detail, then cancelling with refunds, then reminders, then rescheduling.
- Rescheduling is last because it is the most involved and nothing later depends on it.

**Done when:** every cancellation case refunds the exact amount in DECISIONS.md, in test mode.

## Stage 6: The live session · L

Page 08.

- Order: join and waiting, voice, chat, screen share, camera, reconnecting, end by agreement, time banners.
- Join and leave times are recorded by the server, because no-show disputes rely on them.
- Tested on real phones as well as computers.

**Done when:** two people on different networks complete a session, including one drop-out and rejoin.

## Stage 7: Confirm, pay out, review, dispute · L

Pages 06 (after the session), 07 Report a problem.

- Confirm, 72-hour auto-release, payout less commission, reviews, disputes with evidence, 24-hour coach no-show refund, the 50/50 split.
- Team actions (approve, refund, release, split) are safe database functions the team runs in Supabase, so money and status can't get out of step. No admin site.
- Adds the missing gamer response to a coach's report (page 06, 07 and a To do item).

**Done when:** the core path runs end to end in test mode. **Main milestone: the product works.**

## Stage 8: Become a coach · L

Pages 17, 18 Coach application, 20 Payout setup, 21 Profile setup, and the pre-live states of 19 Coach dashboard.

- Draft, submit, reject and resubmit; payout and identity check; bio, photo, availability, prices, showcase; goes live automatically when all four conditions are met.
- Image check on every public upload.

**Done when:** a new person goes from sign-up to a bookable profile, with only the team's approval in between.

## Stage 9: Run a coach profile, and account settings · L

Pages 19 (live state), 22 Coach profile settings, 24 Account settings.

- Edit profile, availability and prices; update rank; add a game; preview the profile; New Coach label rules; reliability flags; change email, password and phone; delete account.

**Done when:** a coach can run their profile without help from the team.

## Stage 10: Debut · M

- Full click-through of every flow on desktop and phone; security, accessibility and speed review.
- Error alerts, database backups, a daily check of payments against bookings.
- New terms and privacy policy live. Payment providers switched from test to live.
- Private beta: a few real coaches and gamers, small real payments, including a refund and a payout.
- Open to the public, invite the waitlist.

**After the debut build:** the Impeccable design pass.

---

## Left out of the debut (recommended)

- **Voice intro and portfolio.** Their length and format are still undecided, and nothing depends on them.
- Everything DECISIONS.md already marks post-MVP: session packs, other session lengths, imported reviews.

If time gets tight, cut in this order: rescheduling (people can cancel and rebook), showcase, camera. Don't cut disputes, refunds or the phone check, since trust depends on them.

## Questions for the owner

1. **Debut countries.** Recommended: build for Stripe first (SG and MY coaches) and add Philippine coaches as soon as Xendit is approved, rather than holding the debut for both.
2. **Web address.** Recommended: `app.harbourly.gg`, with the waitlist site staying at `harbourly.gg`.
3. **Voice intro and portfolio after the debut.** Recommended: yes.
4. **Pages 11 to 25 built directly in code, without mockups first.** Recommended: yes.
5. **Sign-up password.** Recommended: asked once on the sign-up page; Google accounts never set one. (Open in HANDOFF.md.)

Smaller choices (exchange-rate source, moderation service, chat retention, logged-out currency) are raised at the stage that needs them.
