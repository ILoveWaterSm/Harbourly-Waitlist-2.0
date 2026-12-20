# Harbourly web app: product spec

**Version:** 2.0, 19 Dec 2026
**Owners:** Joseph (CEO, UI/UX) · Jayden (CTO, build)
**Built from:** "Harbourly coach listing platform: UI/UX handoff" v1.3 and "Harbourly brand token handoff" v1.1. The visual rules live in [`docs/app/DESIGN.md`](docs/app/DESIGN.md).

This file puts both handoffs in one place, page by page and feature by feature. It changes nothing Joseph decided, with three exceptions:

- **Part 4 of v1.3 (the violet and cyan look)** is replaced by the brand token handoff, as that file instructs.
- **Two engineering fixes** are already applied: wrong section references are corrected, and the `references` table is renamed `coach_references` because `references` is a reserved word in Postgres.
- **Jayden's proposals** are marked **Proposed** and are collected in Section 13. They need Joseph's OK before they count.

This spec replaces the marketplace documents in `/design` (`USER-FLOW.md`, `BUILD-ORDER.md`, `DECISIONS.md`) and the waitlist landing page.

**Release tags used below**

| Tag | Meaning |
|---|---|
| **Sunday** | In the Sunday 20 Dec build (Section 12) |
| **Next** | Next builds, already agreed |
| **Later** | Agreed direction, no date |
| **Proposed** | Jayden's suggestion, waiting for Joseph |

---

## 1. The product

### 1.1 What Harbourly is

Harbourly is where gamers find and book esports coaches. Each coach gets a public profile, and gamers can book and pay for a session on it. Harbourly holds the payment until the session is done, then pays the coach.

Coaches have been waiting. The profile is the thing they can share today, so the first release leads with the coach listing. Booking and payments ship in their smallest form, in Stripe test mode.

### 1.2 Who uses it

| Role | What they do |
|---|---|
| **Visitor** | Browses the home page, directory and coach profiles. No account. |
| **Gamer** | Signs in at checkout, books and pays, sees and cancels their bookings. |
| **Coach** | Signs up, builds a profile, gets approved, sets up payouts and hours, gets booked, sees earnings. |
| **Admin** (Joseph, Lewis) | Approves coaches, refunds bookings, releases payouts, marks no-shows. |

### 1.3 How Harbourly makes money

- **12% commission** on each paid session, taken from the coach's price.
- **S$1 booking fee** paid by the gamer and included in the headline price.

**Example, a S$25 session:**

| Line | Amount |
|---|---|
| Gamer pays | S$26 |
| Coach gets | S$22.00 |
| Harbourly keeps, before Stripe's fees | S$4 |

Listing is free.

### 1.4 Launch focus

| Area | Decision |
|---|---|
| Coaches | **Singapore and Europe** first (decision 4). Stripe can pay coaches from our Singapore account in Singapore, the UK, the EEA, Switzerland, the US, Canada and Australia. It can't pay coaches in Malaysia or the Philippines through standard Connect. |
| Currency | Every price is set and charged in **SGD** (decision 7). |
| Time zones | Times show in the viewer's own time zone, always with the zone label (decision 8). |
| Language | **English** at launch. Auto-translation is Later (decision 9). |
| Games | Set by Joseph from the coaches who are actually approved. A game with no coaches shows the "Get notified" empty state. |

### 1.5 The 10 rules that matter most

1. **Mobile first, always.** Design and test every screen at 390px wide before desktop. Most people will open links from Discord, WhatsApp, TikTok and Instagram on a phone.
2. **The coach profile is the product.** Photo, game, rank, price, language and reviews must all be visible without much scrolling.
3. **Show the price gamers actually pay.** The S$1 booking fee is part of the headline price ("From S$26"), never a surprise at checkout. Singapore's CCCS guidance says mandatory fees belong in the headline price.
4. **Always show the review count next to the rating.** Write "4.8 (23 reviews)". With no reviews, show "New Coach" and nothing that looks like a score.
5. **Never claim more trust than we've earned.**
   - No "Verified" badge.
   - Use "New Coach" until 5 sessions.
   - Use "Payment protected by Harbourly" as the trust line.
   - Every claim must be true on the day it ships (see P1 in Section 13).
6. **One main action per screen.** On a profile it's "Book". In the builder it's "Next".
7. **Design loading, empty and error states for every list.** Never show a blank screen. An empty state says why it's empty and what to do next.
8. **Accessible by default (WCAG 2.2 AA).**
   - Text contrast at least 4.5:1.
   - Tap targets at least 24×24px; aim for 44×44 on mobile.
   - Every input has a label.
   - Everything works with a keyboard.
9. **Gamified for coaches, calm for money.** Progress bars, levels and confetti belong in coach setup and the coach dashboard. Checkout, refunds and payouts stay plain and serious.
10. **Dark and fast.** Use the dark-and-green look in `docs/app/DESIGN.md`. Target Lighthouse mobile 90+ on the home page, the directory and one profile.

---

## 2. Site map

| # | Page | Route | Who | Release |
|---|---|---|---|---|
| 3.1 | Home | `/` | Everyone | Sunday |
| 3.2 | Coach directory | `/coaches`, `/coaches/[game]` | Everyone | Sunday (game filter, price sort) |
| 3.3 | Public coach profile | `/c/[slug]` | Everyone | Sunday |
| 3.4 | Coach sign-up | `/coach/join` | Coach | Sunday |
| 3.5 | Log in | `/login` *(route proposed)* | Gamer, coach | Sunday |
| 3.6 | Profile builder | `/coach/dashboard/profile` | Coach | Sunday |
| 3.7 | Get approved checklist | `/coach/dashboard/approval` *(route proposed)* | Coach | Sunday: collect links only |
| 3.8 | Coach dashboard home | `/coach/dashboard` | Coach | Sunday |
| 3.9 | Get paid setup | `/coach/dashboard/payouts` *(route proposed)* | Coach | Sunday |
| 3.10 | Weekly hours | `/coach/dashboard/hours` *(route proposed)* | Coach | Sunday |
| 3.11 | Booking flow | `/c/[slug]/book` *(route proposed)*, then Stripe Checkout | Gamer | Sunday (test mode) |
| 3.12 | Booking confirmation and detail | `/bookings/[id]` *(route proposed)* | Gamer | Sunday |
| 3.13 | My bookings | `/bookings` *(route proposed)* | Gamer | Sunday |
| 3.14 | Upcoming sessions | `/coach/dashboard/sessions` *(route proposed)* | Coach | Sunday |
| 3.15 | Earnings | `/coach/dashboard/earnings` *(route proposed)* | Coach | Sunday |
| 3.16 | Admin | `/admin`, `/admin/coaches`, `/admin/bookings` *(routes proposed)* | Admin | Sunday (manual approval, refund and release buttons) |
| 3.17 | Legal pages | `/terms`, `/coach-terms`, `/privacy`, `/refund-policy` | Everyone | Sunday (see P8) |
| 3.18 | System pages | 404, error, sign in to continue | Everyone | Sunday |

v1.3 names the routes for 3.1 to 3.4, 3.6 and 3.8. The rest are suggestions and can be renamed at build time.

---

## 3. Pages

Each page lists **Must show**, **States**, **Copy** and **Done when**. Where only part of a page ships Sunday, its items carry a release tag.

### 3.1 Home `/`

**Goal:** a gamer understands Harbourly in one screen and reaches a coach in one tap. It replaces today's landing page and the waitlist.

**Must show, in this order**

1. **Promise and game picker.**
   - One line for gamers: "Train with real coaches. Pay safely." (P1 covers when "Pay safely" may show.)
   - Below it, a game picker as big tiles with game art. Each tile links to `/coaches/[game]` and shows its coach count.
2. **Featured coaches.** Real, approved coaches only.
   - Sunday: a simple list of approved coaches.
   - Next: random rotation every day until coaches have enough Harbourly reviews, then ranked by rating and review count (decision 2).
3. **How it works in 3 steps:** Pick a coach, Book a time, Level up.
4. **Payment protection in 3 lines:**
   - what happens if the coach cancels
   - what happens if you cancel early
   - what happens if you cancel late
5. **Coach section:** "Coach on Harbourly", with the fee stated ("Free to list. We take 12% of each paid session.") and a "Start coaching" button linking to `/coach/join`.
6. **FAQ, then the footer:** Terms, Coach terms, Privacy, Refund policy, contact, socials.

**States**
- **Loading:** skeleton tiles and coach cards.
- **A game with no coaches:** the tile shows "Coming soon" and links to that game's empty state, which has "Get notified".
- **Error loading coaches:** the section shows "Couldn't load coaches. Try again." The rest of the page still renders.

**Copy**
- No fake numbers. With 16 coaches, never say "hundreds". Real coach faces beat any statistic.

**Done when**
- The page is server-rendered and readable with JavaScript off.
- Lighthouse mobile scores 90+.

### 3.2 Coach directory `/coaches`, `/coaches/[game]`

**Goal:** find a good coach for my game and budget in three taps.

**Must show**
- **Game picker tiles** at the top. These double as the per-game landing pages.
- **Coach cards:** 1 column on mobile, 3 to 4 on desktop. Each card shows:
  - photo, name
  - game and rank
  - languages
  - rating and count, or "New Coach"
  - "From S$X" (total including the fee)
  - a one-line tagline
- **Filters:**
  - Sunday: game only.
  - Next: rank, price range, language and region/time zone, each allowing more than one value (for example English and Tagalog).
- **Applied filters** *(Next)*: removable chips at the top with "Clear all". On mobile, filters open in a full-screen sheet with a "Show 12 coaches" button that shows the live count.
- **Sort:**
  - Sunday: price low to high.
  - Next: Recommended (default), Price low to high, Rating, Newest.
- **Filters live in the URL** (`/coaches?game=valorant&lang=tl`) so Lewis can share filtered links.

**Ranking rule for "Recommended"** *(Next)*
- Profile completeness first, then reviews, then newest.
- Never quietly favour anyone who pays us.
- Mix New Coaches into the first page, or they never get their first review.
- Write the rule down so it can be explained to any coach who asks.

**States**
- **Loading:** skeleton cards.
- **Empty game:** "No TFT coaches yet. We're onboarding now." plus "Get notified" (email capture into `notify_requests`) and links to games that have coaches. This replaces the waitlist.
- **No filter matches:** "No coaches match all these filters." plus a one-tap suggestion to remove the filter that cuts the most results, for example "Remove price filter".
- **Error:** "Couldn't load coaches. Try again." with a Retry button.
- **Long names:** cut to one line on cards; shown in full on the profile.

**Done when**
- The page works with JavaScript off (server-rendered).
- Filters, sort and chips all work one-thumbed on a 390px screen.

### 3.3 Public coach profile `/c/[slug]`

**Goal:** a gamer who has never heard of Harbourly decides to book in under a minute. This is also the page coaches share with their own students.

**Above the fold on a 390px phone**
- Photo, display name, country flag, languages.
- Game chip(s) with a rank badge, for example "Valorant · Immortal 2".
- Rating and review count. Show the "New Coach" label instead if the coach has fewer than 5 sessions or no reviews.
- "From S$26 per session", the total the gamer pays.
- **Primary button "Book a session"**, which goes to 3.11. If the coach isn't approved, isn't Ready for payouts, or has no hours set, the button says "Booking opens soon, get notified" (also see P1).
- **Trust line under the button:** "Payment protected. Full refund if your coach cancels." This only shows while booking is actually live (P1).

**Below the fold**
- **Offerings as cards.** Each card has a title, length, format, price, up to 3 "what you get" bullets, and a "Book" button.
- **About:** bio, highlights, years coaching.
- **Reviews:**
  - Newest first. Each review has stars, short text, game and date.
  - Reviews imported from other platforms carry the label "From other platforms", sit apart from Harbourly reviews, and never count towards the rating or ranking (decision 3).
  - Release: Harbourly reviews are Next. Imported reviews are not in the 8.3 list, so treat them as Next.
- **Credentials** *(Next)*: each claim with its source link. Only claims that have been checked are shown (decision 10).
- **Next open times:** in the viewer's local time with the zone label.
- **Refund policy** in plain words (see 4.6).
- **Share button:** copy link, WhatsApp, Discord.
- **Sticky bottom bar on mobile:** price plus "Book", always reachable.

**SEO and sharing**
- **Page title and description** for each profile. Title example: "Joe, Valorant coach, Immortal 2 | Harbourly".
- **Share image (Open Graph):**
  - Sunday: one static share image for every profile.
  - Next: a generated image with the coach's photo, name, game, rank and starting price.
- Test link previews in Discord and WhatsApp before calling the page done.

**States**
- **Loading:** a skeleton of the header and two offering cards, not a spinner on a blank page.
- **No reviews yet:** "New Coach. No reviews yet. Be one of the first to train with [name]." Never show 0 stars.
- **Not taking bookings** (paused, not approved, or no hours): "This coach isn't taking bookings right now." plus a link to similar coaches in the same game. A coach that isn't approved is never shown publicly; a direct visit gets the not-found state.
- **Not found:** "We couldn't find that coach." plus search and the game list.

**Done when**
- Lighthouse mobile scores 90+.
- Link previews show the correct title and image in Discord and WhatsApp.
- Joseph has reviewed screenshots at 390px and 1280px.

### 3.4 Coach sign-up `/coach/join`

**Goal:** a coach goes from link to "I'm in" in under a minute.

**Must show**
- Headline: "Get students. Get paid. No chasing."
- Three value points: payment protection, reviews that are yours, students sent to you.
- Sign-in options: **Google** (primary) and **email magic link** (secondary). Coaches never create a password.
- A tickbox the coach ticks themselves: "I'm 18 or older and I agree to the Coach Terms". The terms link opens in a new tab.
- The fee in plain words: "Free to list. We take 12% of each paid session."

**States**
- **Loading:** the button shows a spinner and stays disabled, so nobody signs up twice.
- **Magic link sent:**
  - "Check your inbox at name@email.com."
  - How long the link lasts, matching the real expiry.
  - "Resend" after 30 seconds.
  - "Use a different email".
- **Error:** say what happened and what to do, for example "That link has expired. Send a new one." Never show a raw error code.

**Copy**
- Talk to the coach as a business owner: "Your students, your rates, your schedule."
- State the fee up front. Coaches compare us with Metafy.

**Done when**
- A new coach can sign up on a phone with Google in 3 taps after landing.
- The 18+ and terms tick is stored with a timestamp.

### 3.5 Log in `/login` *(route proposed)*

**Goal:** a returning gamer or coach gets back in quickly. Gamers can also sign in inside the booking flow (3.11, step 3).

**Must show**
- Google, and email magic link. No passwords.
- **Proposed (P2):** a gamer signing in for the first time ticks "I'm 18 or older and I agree to the Terms". The tick is stored with a timestamp, the same as for coaches.

**States**
- Same as 3.4: loading, link sent, resend, expired link.
- **Coming from a booking:** after sign-in the gamer returns to the same booking step.

**After sign-in**
- A coach goes to `/coach/dashboard`.
- A gamer goes back to where they came from, or to `/bookings`.

### 3.6 Profile builder `/coach/dashboard/profile`

**Goal:** a complete, good-looking profile on the first try, without the coach feeling it's a form. The model is Airbnb's "Become a Host in 10 steps": short numbered steps, suggested wording and a preview before going live.

**Five steps, one topic per screen**

| Step | What the coach fills in | Required? |
|---|---|---|
| 1. You | Display name, photo, country, languages, Discord handle (shown to a gamer only after they pay) | Yes |
| 2. Your games | Game(s), rank or peak rank, role/agent/main, years coaching | Yes, at least 1 game |
| 3. Your story | Bio (starts from an editable template), 1 to 3 highlights ("Coached 40+ students", "Ex-team captain") | Bio yes, highlights optional |
| 4. Your sessions | 1 to 3 offerings: title, length, format (live 1:1, VOD review, duo), price | At least 1 |
| 5. Preview | The full public page, then "Save" | Yes |

**Must show**
- **Progress bar** at the top: "Step 2 of 5". The coach can jump back to earlier steps.
- **Live preview** of the profile card. On desktop it sits beside the form; on mobile it's behind a "Preview" button. It must use the same component as the public page.
- **Autosave** on every field, with a quiet "Saved" note. Coaches will leave halfway and come back.
- **Price field:**
  - Minimum S$10.
  - Sunday helper text: the S$10 minimum only.
  - Later: "Most coaches in this game charge S$X to S$Y for 60 min", shown only once we have real data from our own coaches.
- **Live money maths under the price.** For a S$25 price: "Gamers pay S$26. You get S$22.00 after our 12%."
- **Country picker** limited to countries Stripe can pay out to from Singapore (see 1.4). Coaches can't take bookings from anywhere else.

**States**
- **No photo:** a placeholder with the coach's initials in a coloured circle, plus "Gamers want to see who they're training with. Add a photo?"
- **Upload error:** "That file is too big. Use a JPG or PNG under 5 MB."
- **Validation:** the error shows next to the field and the Next button says what's missing.

**Copy**
- **Bio starter:** "I'm [name], a [rank] [game] player who has coached for [X] years. I help players [specific outcome, e.g. fix crosshair placement and climb out of Gold]. Sessions are [style]."
- **Specifics over hype:** "Helped 12 students hit Diamond" beats "Best coach in SEA".
- **Session titles name the outcome:** "60-min VOD review: find your 3 biggest mistakes".

**Done when**
- A coach can finish steps 1 to 5 on a phone in under 10 minutes.
- Leaving and returning keeps every field.
- The preview matches the public page exactly.

### 3.7 Get approved checklist *(route proposed: `/coach/dashboard/approval`)*

**Goal:** collect what the team needs to approve a coach. Nothing is public until the coach is approved.

**Sunday:** collect the links and submit for **manual approval**. No automatic checks run.

**Items**

| Item | Required? | What the coach gives |
|---|---|---|
| Competitive record | Yes | Links to third-party results or team pages: Liquipedia, VLR.gg, start.gg or FACEIT brackets, or a team or roster page |
| Coaching proof | Yes | Who they've coached and the result, or a link to a sample VOD review |
| One reference | Yes | A teammate, former student or coach, with a public account we can contact them through |
| Prove it's you | Yes *(Next)* | Post our one-time code on a social account that their record already links to |
| Coaching check | Yes *(Next)* | Record the clip review and the short voice interview in the app |
| Extras | Optional | Twitch or YouTube links, a rank page (display only), reviews from other platforms (screenshots) |

**Must show**
- **Status for each item:** Not started, Checking, Passed or Needs a fix, with the reason.
- **"Submit for review"** unlocks once the required items for this release are done.
- **After submitting:** a banner reading "We'll get back to you within 1 day." The 1-day clock starts at `submitted` (decision 1).

**States**
- **Changes requested:** shows exactly which item or field needs fixing and why, with a button that goes straight to it.
- **Approved:**
  - "You're live!" and the share link.
  - One-tap share buttons: WhatsApp, Discord (copy link), Instagram story.
  - Sunday: no confetti (confetti is Next).
- **Rejected:** a plain message with the reason.

**Approval criteria** (decisions 10 and 11, applied by hand on Sunday and by AI later)
- **Rank alone never gets anyone approved.** It's extra information only.
- **Every claim must be checkable by someone else.** Results are checked against the tournament organiser's own bracket, not only Liquipedia, and a wiki entry added in the last few weeks gets flagged.
- **Credentials are links only,** never screenshots.
- **References are contacted through their own public account,** never through contact details the coach supplies.
- **Harbourly runs no ID check of its own.** Stripe checks each coach's ID during payout setup, before paying anyone (decision 12).
- **The 16 coaches already onboarded go through the same checks** before they're used as proof on the site.

### 3.8 Coach dashboard home `/coach/dashboard`

**Goal:** show where the coach stands and the one next thing to do. It's small at first, but it sets the tone.

**Must show**

| Item | Release |
|---|---|
| Profile status: In review, Live, Changes needed | Sunday |
| Share link with a copy button | Sunday |
| Get paid status (3.9) | Sunday |
| Weekly hours (3.10) | Sunday |
| Upcoming sessions (3.14) | Sunday |
| Earnings summary (3.15) | Sunday |
| Profile strength bar ("XP bar") and the next best action, e.g. "Add a second offering: +10". Each optional item adds points: photo, second offering, proof links, imported reviews. It nudges quality without blocking anyone. | Next |
| Referral link (`?ref=[slug]`) | Next |
| Profile views this week | Next (once tracked) |

**States**
- **Brand-new coach:** "Finish your profile" as the one main action.
- **Each card:** its own empty, loading and error state.

### 3.9 Get paid setup *(route proposed: `/coach/dashboard/payouts`)*

**Goal:** a coach can receive money before anyone can book them. This uses Stripe Connect Express.

**Must show**
- **"Get paid" status:** Not started, In progress, Action needed or Ready.
- **One button: "Set up payouts with Stripe".**
  - Each tap creates a fresh Stripe onboarding link and sends the coach there.
  - Brand the Stripe page with our name, colour and icon in Stripe's Connect settings.
- **A plain line:** "Stripe checks your ID before paying you. We never see your ID."

**States**
- **Back from Stripe:** coming back doesn't mean the coach finished. Check the account, then show either "Ready" or "You're almost there, 1 thing left" with the button again.
- **Opened inside Discord or Instagram:** show "Open in your browser to continue", because Stripe's onboarding only works in a real browser.
- **Link expired:** make a new one silently. Never send the link by email or chat.

**Done when**
- A test coach finishes onboarding and the dashboard shows "Ready".
- Offerings can't be booked until the coach is both Ready and approved.

### 3.10 Weekly hours *(route proposed: `/coach/dashboard/hours`)*

**Goal:** a coach sets when they can coach in under 2 minutes.

**Must show (Sunday version)**
- **Seven rows, Monday to Sunday.** Each row has an on/off switch and one start and end time.
- **Time zone:** the coach's own zone, auto-detected, shown on screen and changeable.
- **"Pause bookings" switch** for holidays.
- **Fixed rules, written on the screen:**
  - slots start on the hour
  - a slot lasts as long as the offering
  - slots can't be booked less than 24 hours ahead

**States**
- **No hours set:** "Add your hours so players can book you." The profile shows "No open times right now" instead of a broken calendar.
- **Save error:** keep what the coach typed and show "Couldn't save, try again".

**Done when**
- Hours set in London time show correctly in Singapore time on the profile, with the zone label.
- Booked slots disappear for everyone else.

**Later:** buffers, blocked or extra dates, more than one time block a day, Google Calendar sync, reminders.

### 3.11 Booking flow *(route proposed: `/c/[slug]/book`)*

**Goal:** go from profile to paid in four steps: pick a session, pick a time, review, pay. Sunday runs this in **Stripe test mode** (see P1 for where).

**Step 1: pick a session**
- The offering cards from the profile. If the gamer pressed "Book" on a specific offering, it's already chosen.

**Step 2: pick a time**
- A date strip for the next 14 days, then open times as big buttons.
- Times are in the gamer's time zone, with the zone label.
- Days with no times are greyed out.

**Step 3: review**
- Coach, session, date and time with zone.
- Session price, "S$1 booking fee", total in SGD.
- *(Next)* "About" the amount in the gamer's chosen currency, for example "S$33 (about US$25)".
- **Refund rules in plain words:**
  - Coach cancels or doesn't show: full refund.
  - You cancel more than 24 hours before: full refund.
  - You cancel within 24 hours, or don't show: your coach is paid.
- **Sign in** with Google or an email link here, in one tap, if the gamer isn't signed in. A gamer needs an account to see and cancel the booking.
- **Button:** "Pay S$26".

**Step 4: pay**
- **Stripe's hosted Checkout page** with cards and PayNow. Add GrabPay only if it's a simple switch in Stripe.
- **Hold:** the time is held for **60 minutes** while the gamer pays, because PayNow's QR code lasts 1 hour.
- **PayNow help:** PayNow is awkward on a phone, because the gamer has to save the QR image and upload it to their banking app. Stripe's page handles the QR. Our "Waiting for payment" screen shows the 3 steps and a "Payment not going through?" help link.

**States**
- **Slot taken while paying:** "That time was just booked. Pick another." Back to step 2, nothing charged.
- **Payment failed or hold expired:** "Payment didn't go through. Your time is no longer held." plus a "Try again" button.
- **Waiting for Stripe:** "Confirming your payment…". The booking is only confirmed when Stripe's webhook arrives (6.1).

**Done when**
- A test gamer books and pays with a Stripe test card and with test PayNow, and both sides see the booking.
- When two people try the same slot at once, only one gets it.
- The amounts stored on a S$25 booking are 2500, 100, 2600, 300 and 2200 cents.

### 3.12 Booking confirmation and detail *(route proposed: `/bookings/[id]`)*

**Must show**
- **"You're booked"**, the date and time with zone, and an add-to-calendar button.
- **The coach's Discord handle.** It's shared only after payment.
- **What to do next:** "Add [coach] on Discord before your session".
- **Status:** Confirmed, Cancelled, Refunded or Completed.
- **Cancel button** that applies the refund rules (3.13).

**Emails**
- One confirmation email goes to the gamer and one to the coach.
- Stripe sends the payment receipt.

### 3.13 My bookings *(route proposed: `/bookings`)*

**Must show**
- **List of bookings.** Each row shows coach, session, date and time with zone, and status (Confirmed, Cancelled, Refunded, Completed).
- **Cancel** on upcoming bookings:
  - **More than 24 hours before:** cancels and refunds in full, automatically.
  - **Within 24 hours:** first asks "You won't get a refund. Cancel anyway?". The coach is still paid.

**States**
- **Empty:** "No sessions yet. Find a coach."
- **Loading** and **error** states.

### 3.14 Upcoming sessions, coach *(route proposed: `/coach/dashboard/sessions`)*

**Must show**
- **List of sessions.** Each row shows the gamer's first name, session, date and time with zone, and status.
- **Cancel:** a coach who cancels triggers a full refund to the gamer.

**States**
- **Empty:** "No sessions yet. Share your profile link."
- **Loading** and **error** states.

### 3.15 Earnings *(route proposed: `/coach/dashboard/earnings`)*

**Must show**
- **One row per session**, with these columns:
  - date
  - gamer's first name
  - price
  - Harbourly 12%
  - you get
  - status: Upcoming, Waiting to release, Paid out or Refunded
  - expected payout date
- **Totals:** paid out this month, and waiting to release.
- **Link** to the coach's Stripe Express dashboard for bank details.

**Done when**
- The numbers match the booking's stored amounts to the cent.

**Design:** this is a money screen, so no glow, no texture and no confetti (see `docs/app/DESIGN.md`).

### 3.16 Admin *(routes proposed: `/admin`, `/admin/coaches`, `/admin/bookings`)*

**Must show (Sunday version)**
- **Coaches waiting for approval:** their submitted profile and links, with Approve, Ask for changes (pick the field and write the reason) and Reject.
- **Bookings:**
  - Actions: Refund in full, Release payout now, Mark no-show (coach or gamer).
  - Every action first asks "Are you sure?".
  - Every action writes to the audit log.

**Payout release**
- 72 hours after a completed session with no problem reported, a daily job sends the coach's share.
- If the job isn't ready by Sunday, "Release payout now" does it by hand.
- The 72 hours is one setting (see 4.7).

**Later:** an "unsure" queue showing each AI check's evidence on one screen, and admin dashboard numbers.

### 3.17 Legal pages

`/terms`, `/coach-terms`, `/privacy` and `/refund-policy` are all linked from sign-up, checkout and the footer, so they must exist by Sunday. Their content is Joseph's and Daniel's (P8).

### 3.18 System pages

- **404:** "We couldn't find that page." plus links home and to the directory.
- **Something went wrong:** "Try again."
- **Sign in to continue:** shown on protected pages, and returns to the same page after sign-in.

---

## 4. Features and rules across the app

### 4.1 Coach approval and trust

- **Statuses:** draft, then submitted, then checking, then approved, needs changes or rejected (the full state machine is in 6.1).
- **Sunday:** fully manual approval. Next: AI checks as background jobs, with a person reviewing only the "unsure" results (decisions 1, 10 and 11).
- **Nothing is public until a coach is approved.** After approval, every edit to a public field writes to the audit log.
- **Stopping fakes, three layers** *(Next)*:
  1. **Prove it's you:** a social code check, and later game-account sign-in (Riot sign-in needs Riot's approval first, so it can't ship soon).
  2. **Prove the claim:** checked against the organiser's bracket, plus a check on how recently the wiki entry was edited.
  3. **Prove you can coach:** a recorded clip review and a voice interview, scored against a rubric. The voice must match across both.

### 4.2 Labels and trust lines

| Label | When it shows |
|---|---|
| **New Coach** | Under 5 sessions, or no reviews |
| **Verified** | Never used. There is no Verified badge |
| **"Payment protected"** | Only where it's true on the day (P1) |

### 4.3 Reviews

| | Release | Rules |
|---|---|---|
| **Harbourly reviews** | Next | Only from a real Harbourly booking, one per booking, 1 to 5 stars plus text. These are the only reviews that count towards the rating and ranking. |
| **Imported reviews** | Next | Screenshots from other platforms, labelled "From other platforms" and kept apart. They never count towards the rating or ranking. |

Always show the count next to the rating. A perfect score with few reviews looks suspicious, so the job early on is getting coaches their first five reviews.

### 4.4 Pricing and fees

- **Coach sets:** a price per offering in SGD, minimum S$10.
- **Gamer pays:** the price plus a S$1 booking fee. Show the total everywhere, e.g. "From S$26" and "Pay S$26".
- **Harbourly takes:** 12% of the price, rounded to the nearest cent. Stripe's fees come out of Harbourly's share.
- **Fee wording:** ship "incl. S$1 booking fee" now, and confirm it with Daniel (LDU Asia) before real bookings (decision 6).

### 4.5 Currency and time zones

**Currency** *(Next)*
- Each user can pick a display currency.
- Conversions use a daily rate table and always say "about", e.g. "S$33 (about US$25)".
- The charge is always in SGD.

**Time zones** (Sunday)
- Times are stored in UTC.
- Coaches set hours in their own zone, stored by name (e.g. `Europe/London`) so daylight saving works.
- Viewers see every time in their own zone, with the zone label.

### 4.6 Cancellations and refunds

| Who, and when | Outcome | Booking status |
|---|---|---|
| Coach cancels or doesn't show | Full refund to the gamer | refunded |
| Gamer cancels more than 24 hours before | Full refund | refunded |
| Gamer cancels within 24 hours, or doesn't show | Coach is paid, no refund | completed |
| Gamer reports a problem in the release window *(Next)* | Admin decides: refund or pay the coach | in_review, then refunded or paid_out |

### 4.7 Payouts

1. The gamer pays Harbourly at booking.
2. The session takes place.
3. After the release window (72 hours, one setting), Harbourly transfers the coach's 88% to their Stripe account.
4. Stripe pays the coach out to their bank.

### 4.8 Emails

| Email | Sent by | Release |
|---|---|---|
| Magic link sign-in | Supabase | Sunday |
| Booking confirmation (gamer and coach) | Harbourly | Sunday |
| Payment receipt | Stripe | Sunday |
| Approved / changes needed / rejected | Harbourly | Proposed (P6) |
| Reminders | Harbourly | Later |

Emails use the light variant in `docs/app/DESIGN.md`.

### 4.9 Sharing and SEO

- **Every public page is server-rendered,** with its own title and description.
- **Share image:**
  - Sunday: one static share image.
  - Next: a generated image per profile.
- **Coach share buttons:** WhatsApp, Discord (copy link), Instagram story.
- **Filtered directory links are shareable,** because filters live in the URL.

### 4.10 Gamification: where it goes and where it doesn't

| Use it | Never |
|---|---|
| Profile strength bar and steps in the builder | Points or streaks for gamers spending money |
| Milestone badges for coaches (First session, 5 reviews, 50 sessions) | Fake urgency ("Only 2 slots left!") unless it's literally true |
| Rank badges and game art on cards | Leaderboards that rank coaches publicly by earnings |
| Confetti at real milestones: profile approved, first booking, first review, first payout | Animations on checkout, refunds or payouts |

Game mechanics help coaches finish setup and grow. They never push gamers to spend.

### 4.11 Analytics *(Next)*

Track these events: `profile_view`, `book_click`, `notify_signup`, `coach_submit`, `coach_approved`. Profile views also feed the coach dashboard.

---

## 5. Data model

| Entity | Key fields | Notes |
|---|---|---|
| `users` | id, email, role (gamer, coach, admin), display_currency, time_zone, terms_accepted_at, created_at | From Supabase Auth plus our own profile row. `terms_accepted_at` covers the 18+ and terms tick. |
| `coach_profiles` | user_id, slug, display_name, photo_url, country, languages[], discord_handle (private until booked), bio, highlights[], status, approved_at, featured_until | Public fields are readable only when status is approved |
| `games` | id, name, slug, rank_ladder[] | Lookup table, so filters stay consistent |
| `coach_games` | coach_id, game_id, rank, peak_rank, role, in_game_name | Rank is for display only and never approves anyone |
| `offerings` | id, coach_id, game_id, title, duration_min, format, price_cents, currency (always SGD), active | price_cents ≥ 1000 |
| `credentials` | id, coach_id, type (tournament_result, team_role, coaching_result, sample_vod), claim_text, source_url, organiser_url, status | Links only |
| `coach_references` | id, coach_id, name, relationship, public_account_url, status | **Renamed from `references`**, which is a reserved word in Postgres |
| `identity_links` | id, coach_id, type (social_code, game_account), platform, handle, code, verified_at | Next |
| `voice_submissions` | id, coach_id, type (clip_review, interview), question_set_id, storage_path, duration_s, transcript, consented_at | Next. Private bucket |
| `verification_checks` | id, coach_id, check_type, status (pending, passed, failed, unsure), score, rubric_version, evidence (json), reviewed_by, reviewed_at | One row per check, so every decision can be explained |
| `availability_rules` | coach_id, weekday, start_local, end_local, time_zone (IANA), buffer_min, min_notice_hours | Stored in the coach's own zone |
| `availability_exceptions` | coach_id, starts_at, ends_at, type (blocked, extra) | Later |
| `bookings` | id, offering_id, coach_id, gamer_id, starts_at, ends_at (UTC), status, price_cents, booking_fee_cents, commission_cents, coach_payout_cents, currency, hold_expires_at, cancelled_by, cancel_reason | Money is copied onto the booking, so later price changes never alter it |
| `payments` | booking_id, stripe_checkout_session_id, stripe_payment_intent_id, method, amount_cents, status | |
| `transfers` | booking_id, stripe_transfer_id, amount_cents, status, transferred_at | The coach's 88% |
| `connect_accounts` | coach_id, stripe_account_id, country, details_submitted, charges_enabled, payouts_enabled, requirements_due (json) | Updated from `account.updated` webhooks |
| `reviews` | id, booking_id (required), rating 1 to 5, text, created_at | Next. One per booking |
| `external_reviews` | id, coach_id, platform, screenshot_path, text, rating | Next. Never counted |
| `stripe_events` | event_id (unique), type, received_at, processed_at | Stops a webhook being processed twice |
| `notify_requests` | email, game_id, created_at | Replaces the waitlist |
| `fx_rates` | base (SGD), quote, rate, fetched_at | Next |
| `audit_log` | actor_id, entity, entity_id, action, before, after, at | Admin decisions and edits after approval |

**The database itself blocks double bookings.** A Postgres exclusion constraint stops two bookings for the same coach from overlapping, for bookings in `pending_payment` or `confirmed`.

---

## 6. State machines

### 6.1 Coach approval

```
draft -> submitted -> checking -> approved
                         |-> needs_human_review -> approved | changes_requested | rejected
                         |-> changes_requested -> submitted (after edits)
approved -> suspended -> approved (after review)
```

- **Sunday:** `submitted` goes straight to the admin queue, and the admin picks approved, changes_requested or rejected.
- **The 1-day promise** starts at `submitted`.
- **Alert the team** if anything sits in `needs_human_review` for more than 12 hours.

### 6.2 Booking and payment

```
pending_payment --(Stripe payment succeeded webhook)--> confirmed
pending_payment --(hold expires or payment fails)--> expired
confirmed --(coach cancels / coach no-show)--> refunded
confirmed --(gamer cancels > 24h before)--> refunded
confirmed --(gamer cancels < 24h before / gamer no-show)--> completed
confirmed --(session time passes)--> completed
completed --(release window ends, no problem reported)--> paid_out
completed --(gamer reports a problem in the window)--> in_review -> paid_out | refunded
```

- Every arrow is a server function that checks the current status first, so the same action can't run twice.
- The slot is held while `pending_payment`, for 60 minutes.

---

## 7. Payments

- **Charge type: separate charges and transfers.**
  - The gamer pays Harbourly's platform account at booking.
  - After the release window, Harbourly transfers the coach's share to their Connect account.
  - Destination charges don't fit "pay the coach after the session", so they're not used.
- **Money is stored as whole cents plus a currency:** `2600` and `SGD`, never a decimal.
- **Idempotency keys:** `booking_{id}_charge`, `booking_{id}_transfer`, `booking_{id}_refund`.
- **Webhooks to handle:**
  - `checkout.session.completed`
  - `checkout.session.expired`
  - `payment_intent.payment_failed`
  - `charge.refunded`
  - `account.updated`
  - `transfer.created`
  - `payout.failed`
- **How to handle a webhook:**
  - Verify the signature.
  - Save the event ID.
  - Return 200 fast.
  - Process in the background.
  - Re-read the object from Stripe before acting, because events can arrive out of order.
- **Test and live keys are kept separate.** Live payments wait for Daniel (Section 13).

---

## 8. API contract (agree before coding)

### 8.1 Formats

| Item | Format |
|---|---|
| Money | `{ "amount_cents": 2600, "currency": "SGD" }`. A conversion adds `{ "display": { "amount_cents": 1950, "currency": "USD", "approx": true } }` |
| Time | ISO 8601 in UTC, e.g. `2027-01-09T12:00:00Z`. The client formats it |
| Errors | `{ "error": { "code": "SLOT_TAKEN", "message": "That time was just booked.", "field": null } }`. The front end maps each code to the copy in Section 3 and never shows a raw code |
| Lists | Cursor pagination: `{ "items": [...], "next_cursor": "..." }` |
| Status names | Exactly as in Section 6, shared as one enum file |

### 8.2 Endpoints by page

| Page | Reads | Writes |
|---|---|---|
| 3.4 Coach sign-up, 3.5 Log in | | `POST /auth` (Google / magic link), `POST /accept-terms` (18+ and terms, with timestamp) |
| 3.6 Profile builder | `GET /coach/me` | `PATCH /coach/me` (autosave per step), `POST /coach/me/photo`, `PUT /coach/me/games`, `PUT /coach/me/offerings`, `POST /coach/me/submit` |
| 3.7 Get approved | `GET /coach/me/checks` | `POST /coach/me/credentials`, `POST /coach/me/references`, *(Next)* `POST /coach/me/identity/social-code`, `POST /coach/me/identity/game-account`, `POST /coach/me/voice` |
| 3.3 Public profile | `GET /coaches/{slug}` (profile, games, offerings, credentials, reviews, external reviews, next availability) | `POST /notify` (booking opens soon) |
| 3.2 Directory | `GET /coaches?game=&rank=&price_min=&price_max=&lang=&sort=&cursor=` | `POST /notify` (empty game) |
| 3.1 Home | `GET /home` (games with coach counts, featured coaches) | |
| 3.8 Coach dashboard | `GET /coach/me/dashboard` (status, strength score, share link, views) | |
| 3.10 Weekly hours | `GET /coach/me/availability`, `GET /coaches/{slug}/slots?from=&to=` | `PUT /coach/me/availability`, *(Later)* `POST /coach/me/availability/exceptions` |
| 3.11–3.14 Booking | `GET /bookings`, `GET /bookings/{id}`, `GET /coach/me/sessions` | `POST /bookings` (creates pending_payment and a Stripe Checkout session), `POST /bookings/{id}/cancel`, *(Next)* `POST /bookings/{id}/report` |
| 3.9 Get paid, 3.15 Earnings | `GET /coach/me/earnings`, `GET /coach/me/payouts` | `POST /coach/me/stripe/onboarding-link` (a fresh Account Link on each tap) |
| 3.16 Admin | `GET /admin/review-queue`, `GET /admin/bookings` | `POST /admin/coaches/{id}/decision`, `POST /admin/bookings/{id}/refund`, `POST /admin/bookings/{id}/release`, `POST /admin/bookings/{id}/no-show` |
| Stripe | | `POST /webhooks/stripe` (signature checked, raw body) |

Endpoint names are suggestions and can be server actions or route handlers. `POST /accept-terms` replaces v1.3's `/coach/accept-terms` so gamers can use it too (P2). The `GET /coach/me/sessions`, `GET /coach/me/payouts` and admin booking endpoints are additions to cover pages v1.3 describes but gives no endpoint for.

---

## 9. Stack, security and privacy

### 9.1 Stack

| Layer | Default |
|---|---|
| Web app | Next.js on Vercel, Singapore region, server-rendered |
| Database and auth | Supabase Postgres (Singapore region) with Supabase Auth (Google and magic link) |
| Files | Supabase Storage. Public bucket for profile photos. Private bucket for voice recordings and review screenshots |
| Payments | Stripe Checkout plus Stripe Connect Express |
| Background jobs | Supabase Queues or a scheduled worker |
| Types | Generated database types plus one shared schema file (e.g. zod) per form or endpoint |
| Motion | Motion for React (`motion/react`), see `docs/app/DESIGN.md` |

### 9.2 Ground rules (non-negotiable)

1. **Contract first:** agree Sections 5, 6 and 8 before building screens.
2. **The server owns the truth.** Prices, fees, availability and booking status are calculated on the server.
3. **Money is whole cents plus a currency.**
4. **Times are stored in UTC.**
5. **Stripe webhooks decide payment status.** A browser landing on a success page decides nothing.
6. **Every money action can run twice safely.** Use idempotency keys and store processed event IDs.
7. **Row Level Security on every table:**
   - anyone can read approved public profile fields and active offerings
   - coaches read and write only their own rows
   - gamers read only their own bookings
   - admins act only through server functions that check the role
8. **Secrets stay on the server.** The Supabase service role key and the Stripe secret key live in Vercel environment variables.
9. **Slow work runs in a queue:** AI checks, transcription, emails, payouts.

### 9.3 Files and privacy

- **Profile photos:** public, 5 MB max, JPG or PNG, resized on upload.
- **Voice recordings and review screenshots:** private, read through short-lived signed links, only by the coach and admins.
- **Before any recording:** a consent screen saying what we record, why, who hears it (our team and an AI service) and how long we keep it.
- **Retention:** to be set, for example raw audio deleted 90 days after approval while the transcript and scores are kept. Confirm under Singapore's PDPA with Daniel.
- **Sign-in:** rate-limit magic link requests.

---

## 10. Accessibility and performance checklist

- WCAG 2.2 AA:
  - 4.5:1 text contrast
  - targets 24×24 minimum, 44×44 on mobile
  - a label on every input
  - full keyboard use
  - a visible focus ring
- Colour is never the only signal. Pair it with an icon or a word, e.g. "Paid out" plus a tick.
- Every page is designed at 390px first, then 1280px.
- Lighthouse mobile scores 90+ on the home page, the directory and one profile.
- Content is readable with JavaScript off.
- "Reduce motion" is respected everywhere.

---

## 11. Content and copy rules

- **Plain and direct.** Speak to "you". British spelling. Sentence case for headings and buttons. No emoji as bullets.
- **Specifics over hype.** No fake numbers, and no claim that isn't true the day it ships.
- **Errors say what happened and what to do next.** Never show a raw code.
- **The same action keeps the same label** on every page and in every email ("Book a session", "Get notified", "Set up payouts with Stripe").

---

## 12. Sunday 20 Dec build

### 12.1 In, built in this order (each step needs the one before)

1. Data model, status enums and Row Level Security (Sections 5, 6, 9), plus the design tokens from `docs/app/DESIGN.md`.
2. Coach sign-up with Google and magic link, and the 18+ and terms tick (3.4, 3.5).
3. Profile builder steps 1 to 5 with autosave (3.6). Collect the "Get approved" links without checking them (3.7).
4. Manual approval in admin (3.16). Nothing is public until approved.
5. Public profile, coach directory (game filter, price sort) and the new home page with "Get notified" per game (3.1 to 3.3).
6. Get paid setup with Stripe Connect Express (3.9).
7. Weekly hours (3.10).
8. Booking flow with Stripe Checkout in test mode, the webhook and the slot hold (3.11).
9. Confirmation, My bookings, Upcoming sessions, and cancel with the refund rules (3.12 to 3.14).
10. Earnings page, and the admin Refund and Release payout buttons (3.15, 3.16).

If time runs short, stop at the last step that fully works. Never ship half a payment flow: a booking must either complete in test mode or not be offered.

**Motion** (`docs/app/DESIGN.md`, Motion section) is polish. Add it only once the core flow works.

### 12.2 Cut from Sunday

- AI checks, the voice clip review and interview, the social code check, game account sign-in, and the Credentials section on profiles.
- Live payments, until Daniel confirms.
- Reviews after sessions, imported reviews on profiles, "Report a problem", reminders.
- Buffers, blocked or extra dates, more than one time block a day, Google Calendar sync.
- Currency conversion, featured rotation, the profile strength meter, referral links, generated share images (use one static image), confetti.
- Filters beyond game, and sorts beyond price. GrabPay, unless it's a simple switch in Stripe.

### 12.3 Sign-off before coding (v1.3, 7.11)

- [ ] The tables and fields in Section 5, including the `coach_references` rename.
- [ ] The state machines in Section 6, and who can trigger each arrow.
- [ ] The formats in 8.1.
- [ ] Which endpoints are in the Sunday build (8.2 and 12.1).
- [ ] Where secrets live (Vercel environment variables), with test and live Stripe keys kept separate.

---

## 13. Open items

### 13.1 Before real money moves (not blocking Sunday)

1. **Ask Daniel (LDU Asia) two things:**
   - Is the "incl. S$1 booking fee" wording right?
   - Is it fine for money to sit in Harbourly's Stripe balance between the charge and the coach's payout under the Payment Services Act?
2. **Release window:** 72 hours unless Joseph picks another number.
3. **Voice recording retention period:** needed before the voice checks are built.

### 13.2 Jayden's proposals for Joseph

| # | Proposal | Why |
|---|---|---|
| **P1** | On harbourly.gg, the Book button shows "Booking opens soon, get notified" until live payments are on. Test-mode booking runs only on a preview deployment. "Payment protected" and "Pay safely" show only once booking is live. | Otherwise real gamers could make fake test bookings, and the trust lines would break rule 5. |
| **P2** | Gamers tick "I'm 18 or older and I agree to the Terms" at first sign-in, stored with a timestamp. | Gamers get the coach's Discord handle after paying. The old spec was 18+ for everyone, and esports coaching carries a grooming risk. |
| **P3** | `references` is renamed `coach_references`. *(Applied in this spec.)* | `references` is a reserved word in Postgres. |
| **P4** | Section references in v1.3, 7.6 and 7.10 are corrected. *(Applied in this spec.)* | v1.3 labelled the booking screens 3.1–3.3 out of order, which could send the builder to the wrong screen. |
| **P5** | Until the new home page replaces it, the current landing page's line "Stripe or Xendit" becomes "Stripe". | We're on Stripe only now. |
| **P6** | Email the coach when they're approved, asked for changes or rejected. | The "within 1 day" promise needs a way to reach the coach. |
| **P7** | Check the margin per session against Stripe's actual Singapore pricing. | Harbourly keeps S$4 on a S$25 session, and card fees plus Connect Express account and payout fees come out of that. |
| **P8** | Terms, Coach Terms, Privacy and Refund policy pages are needed by Sunday, because sign-up, checkout and the footer link to them. Privacy must cover Stripe Connect, Supabase and, later, voice recordings. | v1.3 links to these pages but doesn't spec them. |

---

## 14. What this replaces

- **The waitlist landing page** (`landing.html`). It's replaced by the home page (3.1). The waitlist becomes "Get notified" per game. Email the people already on the waitlist at launch.
- **The marketplace design docs in `/design`** (`USER-FLOW.md`, `BUILD-ORDER.md`, `DECISIONS.md`, pages 01–10). They were written for the earlier Stripe and Xendit marketplace and differ on:
  - countries (now Singapore and Europe)
  - currency (now SGD only)
  - cancellation rules (now a 24-hour cutoff)
  - sign-in (no passwords or phone codes now)
  - fees (now 12% plus S$1)

  They're kept for reference only.
- **`design-system/README.md`.** It describes the waitlist site's look and still calls Harbourly "verified". The new app follows `docs/app/DESIGN.md`; the root DESIGN.md (once written) describes the waitlist landing page.
