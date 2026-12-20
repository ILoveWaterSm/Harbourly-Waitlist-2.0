# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Coaches (primary for this page).** Esports coaches, aged 18+, in Singapore, the UK, Europe, the US, Canada and Australia. They want a profile they can share today with students on Discord, WhatsApp or Instagram, and to get paid without chasing. Coach profiles open first, so coach sign-ups are what the waitlist page needs most right now.
- **Players (secondary).** Competitive and aspiring gamers in Southeast Asia (mainly Singapore, the Philippines and Malaysia) who want a coach they can trust and don't want to be scammed. Most arrive on a phone from a Discord, WhatsApp, TikTok or Instagram link.

## Product Purpose

Harbourly is where gamers find and book esports coaches. Each coach gets a public profile; gamers book and pay on it. Harbourly holds the payment until the session is done, then pays the coach.

This surface, `landing.html`, is the **waitlist landing page** (Persuade mode). Its job: get coaches to start a profile ("Start coaching", the coach path of the sign-up form) and get players to ask to be notified when booking opens ("Get notified"). Success means sign-ups through the form at `/api/waitlist`.

## Positioning

Every coach is reviewed by a person before their profile goes live, and the player's money is held until the session is done. No "Verified" badge is sold or shown; new coaches carry a "New Coach" label until 5 sessions. The founders built it because they got tired of the scams.

## Operating Context

- Static HTML page, no build step, deployed on Vercel (`/` rewrites to `/landing.html`).
- The sign-up form POSTs JSON `{role, games, country, name, email, reason}` to `/api/waitlist`, which writes to Google Sheets and sends a Resend email. The endpoint can reply `{result:'duplicate'}` when the email is already on the list.
- `data-preset="coach"` on a trigger opens the form straight on the coach path.
- Booking is not live yet: "Coach profiles open first. Booking opens soon."

## Capabilities and Constraints

### Fixed content (do not change wording, numbers or spelling)

- **Headline:** "Find the coach you can actually trust."
- **Trust claims:** our team reviews each coach's competitive record, coaching proof and a reference; Stripe checks ID (and we never see it); New Coach label until 5 sessions.
- **Prices:** S$25 session + S$1 booking fee = S$26 paid by the student; Harbourly 12% = S$3.00; coach gets S$22.00. Coaches set their own price from S$10.
- **Five game logos at launch:** Mobile Legends, Call of Duty: Mobile, Valorant, Teamfight Tactics, Riftbound.
- **Six testimonials** from real early testers (Wardz, Jhon Jocel, Alexis Marie, Jeo Sebial, Wiles Indaya, Tim Calayca). Keep word for word, including their spelling, lower case and punctuation. Never "correct" them.
- **Six FAQs** (verify coaches; cost and payment; cancellations; where sessions happen; coach fees and payout timing; when booking opens).
- **Coach eligibility line:** "Open to coaches aged 18+ in Singapore, the UK, Europe, the US, Canada and Australia."
- **Refund rules:** coach cancels or no-shows → full refund; player cancels >24h before → full refund; player cancels within 24h or no-shows → coach is paid. Coach payout released 72 hours after the session if no problem is reported.

### Hard rules

- Never add claims, numbers, statistics, coach counts or testimonials. No "Verified" badge. No fake urgency.
- "Payment protected" / "Pay safely" style lines only where true on the day.
- Sessions happen on Discord. Payment is by card or PayNow via Stripe.
- Content must be readable with JavaScript off. Respect reduced motion everywhere.
- The hero button must never follow the cursor.

## Brand Commitments

- Name: Harbourly. Logo and wordmark in `Images/logo&word-mark.png`.
- Voice: plain and direct, speaks to "you", British spelling, sentence case for headings and buttons, no emoji as bullets, specifics over hype. Errors say what happened and what to do next.
- The same action keeps the same label everywhere ("Get notified", "Start coaching").

## Evidence on Hand

- Six tester quotes with photos in `Images/` (one, Alexis Marie, has no photo).
- Game logos `Images/1.png`, `3.png`, `5.png`, `6.png`, `7.png`; social icons in `Images/Socials/`.
- Example coach "vertex" (Immortal 2, Valorant) is an illustrative mock, labelled "Example".
- There are no user counts, coach counts, ratings or press. Do not fabricate them.

## Product Principles

1. Never claim more trust than we've earned.
2. Show the price people actually pay, fees included.
3. Coaches first on this page: make starting a profile obvious and easy.
4. Mobile first: design and test at 390px before 1280px.
5. Calm for money: no hype or animation pressure around payments.

## Accessibility & Inclusion

WCAG 2.2 AA: 4.5:1 text contrast, targets at least 24×24 (aim 44×44 on mobile), a label on every input, full keyboard use, visible focus ring, colour never the only signal, reduced motion respected, readable with JavaScript off.
