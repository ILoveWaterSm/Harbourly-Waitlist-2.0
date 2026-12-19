# Harbourly design system

**Version:** 2.0, 19 Dec 2026
**Owner:** Joseph (CEO, UI/UX)
**Built from:** "Harbourly brand token handoff" v1.1 (colours, type, components, logo, motion) and the non-colour parts of "UI/UX handoff" v1.3, Part 4 (gamification, component list, accessibility). The pages and features are in [`PRODUCT-SPEC.md`](PRODUCT-SPEC.md).

**Precedence**
- Where v1.3 and the token handoff disagree on a colour, font, radius, glow or logo, the token handoff wins. This file already applies that rule.
- **Never use** violet, cyan, pink, Space Grotesk or Inter.
- The full brand guide, `harbourly-brand-guide.md`, sits in the harbourly-design folder. If it disagrees with this file, ask Joseph.

Items marked *(suggested)* are Jayden's defaults where neither handoff gives a value. Change them freely.

---

## 1. The look in one line

**Dark, calm SaaS structure with one sharp green, like a product that lives inside a game lobby.**

- The UI is **dark only** for now; there is no light mode. Emails and receipts use the light variant (Section 10).
- **Playful at the edges, serious in the middle.** Rank badges, game art and progress bars bring the energy. Money screens stay plain.
- **Depth comes from lighter surfaces, not shadows.**

## 2. Principles

1. **Mobile first.** Design every screen at 390px, then 1280px.
2. **One main action per screen.** Only one primary (green) button in view.
3. **Gamified for coaches, calm for money** (Section 8).
4. **Honest.** No "Verified" badge, no fake numbers, no fake urgency.
5. **Tokens only.** No hex values hard-coded in components.

---

## 3. Colour

### 3.1 Tokens

| Token | Hex | Use |
|---|---|---|
| `bg` | #0B0F14 | Page background |
| `surface-1` | #11161D | Cards, nav |
| `surface-2` | #171D26 | Raised cards, inputs, chips, secondary buttons |
| `surface-3` | #1F2733 | Hover, progress track, skeleton shimmer |
| `border` | #2A3340 | 1px borders |
| `text` | #E5E7EB | Main text |
| `text-muted` | #9CA3AF | Secondary text |
| `text-faint` | #6B7280 | **Placeholders and disabled only** |
| `green-500` | #22C55E | Primary buttons, active states, success (always with a tick and a word) |
| `green-300` | #4BEC86 | Hover, links, focus ring, XP fill, the one allowed glow |
| `green-700` | #166534 | Selected chips, tinted panels, "Live" badge, card hover border |
| `on-green` | #0B0F14 | Text on green buttons |
| `gold` | #FACC15 | Badges, stars, "New Coach" |
| `sky` | #38BDF8 | Info notes, game tags |
| `warning` | #F59E0B | Warning text and icons |
| `danger` | #F87171 | Error text on dark |
| `danger-fill` | #DC2626 | Destructive buttons, with white text |

### 3.2 Contrast (WCAG AA, 4.5:1 for normal text)

| Pair | Ratio | |
|---|---|---|
| text on bg | 15.5:1 | ✓ |
| text on surface-2 | 13.7:1 | ✓ |
| text-muted on bg | 7.6:1 | ✓ |
| on-green (bg) text on green-500 | 8.4:1 | ✓ |
| green-300 text on bg | 12.5:1 | ✓ |
| text on green-700 | 5.8:1 | ✓ |
| gold on bg | 12.6:1 | ✓ |
| sky on bg | 9.0:1 | ✓ |
| danger on bg | 7.0:1 | ✓ |
| warning on bg | 8.9:1 | ✓ |
| white on danger-fill | 4.8:1 | ✓ |
| **white on green-500** | **2.3:1** | ✗ **Never use** |
| text-faint on bg | 4.0:1 | ✗ Fails for body text. Placeholders and disabled only |

### 3.3 Colour rules

- **Text on green is always `on-green`, never white.**
- **Colour is never the only signal.** Pair it with an icon or a word ("Paid out" plus a tick, "Error" plus an icon).
- **Green means action, active or success.** Don't use it for decoration.
- **Gold is for achievement:** stars, "New Coach", milestone badges.
- **Sky is for information:** info notes, game tags.

---

## 4. Typography

Load from Google Fonts, or `next/font/google` in Next.js, **only these weights**:

| Font | Weights | Role |
|---|---|---|
| Sora | 600, 700 | Headings |
| Geist | 400, 500, 600 | Body and UI |
| Geist Mono | 500 | Prices, ranks, stats |

| Role | Font | Mobile | Desktop |
|---|---|---|---|
| Display | Sora 700, -2% letter spacing | 36px | 56px |
| H1 | Sora 600 | 28px | 40px |
| H2 | Sora 600 | 22px | 28px |
| H3, card title | Geist 600 | 18px | 18px |
| Body | Geist 400, line height 1.5 | 16px | 16px |
| Small, chips | Geist 500 | 14px | 14px |
| HUD label | Geist 600, uppercase, +8% letter spacing | 12px | 12px |
| Numbers | Geist Mono 500, tabular figures | as needed | as needed |

**Rules**
- Body text is never smaller than 16px on mobile.
- Prices, ranks, stats and times always use Geist Mono with tabular figures, so columns line up.
- HUD labels are uppercase through CSS (`text-transform`), never typed in capitals.
- Use sentence case for headings and buttons.

---

## 5. Shape, space and layout

### 5.1 Shape and depth

| Token | Value | Use |
|---|---|---|
| `radius-card` | 16px | Cards, sheets, modals |
| `radius-button` | 12px | Buttons, inputs |
| `radius-pill` | 999px | Chips, rank badges, labels, toggles |

- **Depth:** a lighter surface means a higher layer: `bg`, then `surface-1`, then `surface-2`, then `surface-3`. No drop shadows.
- **Borders:** 1px `border` on cards and inputs.
- **Glow:** `--glow` on **at most one element per screen**, and **never** on money screens (checkout, refunds, payouts, earnings).
- **Background texture (optional):** a dot grid at 4% opacity on `bg`, only on the home hero and on empty states.

### 5.2 Spacing and layout *(suggested)*

- **4px base grid.** Steps: 4, 8, 12, 16, 24, 32, 48, 64.
- **Page side padding:** 16px on mobile, 24px on tablet, 32px on desktop. Content is capped at 1200px wide.
- **Card padding:** 16px on mobile, 24px on desktop. Gap between cards: 16px.
- **Coach card grid:** 1 column below 640px, 2 up to 1024px, 3 to 4 above (v1.3 says 3 to 4 on desktop).
- **Section spacing:** 48px on mobile, 80px on desktop.
- **Tap targets:** at least 44×44px on mobile, and never under 24×24px.
- **The sticky bottom bar on mobile** (profile price plus Book) leaves room for the phone's safe area.

---

## 6. Components

Build each one once and reuse it. Every component uses tokens only.

### 6.1 Buttons

| Variant | Fill | Text | Border | Hover | Notes |
|---|---|---|---|---|---|
| **Primary** | green-500 | on-green | none | green-300 | One per screen. Min height 44px, radius 12, Geist 600 |
| **Secondary** | surface-2 | text | 1px border | surface-3 | |
| **Ghost** | none | green-300 | none | underline or surface-2 | For "View all", "Use a different email" |
| **Danger** | danger-fill | white | none | slightly darker | Destructive actions only, e.g. Cancel booking, Reject |

- **States:** default, hover, pressed, focus (`--focus-ring`), disabled (text-faint on surface-2), loading (spinner, disabled, same width).
- **Money buttons** ("Pay S$26", Cancel booking, refund and payout actions) use `money` mode: no bounce, only a colour change and a 0.98 press (Section 9).

### 6.2 Inputs and forms

- **Input:** surface-2 fill, 1px border, radius 12, 16px text, `--focus-ring` on focus.
- **Label above** every input. Placeholder text is text-faint and never replaces the label.
- **Error:** a 1px danger border, plus danger text under the field with an icon. Say what's wrong and how to fix it.
- **Helper text:** text-muted, 14px.
- **Autosave note:** a quiet "Saved" in text-muted next to the step title.
- **Tickbox:** 24px box. The label is clickable. Ticked shows green-500 with an on-green tick.
- **Toggle** (weekly hours, Pause bookings): pill. On is green-500, off is surface-3.
- **Photo upload:** a circle with the coach's initials as a placeholder, plus an "Add a photo" secondary button.

### 6.3 Chips and badges

- **Game chip:** pill, surface-2, game name in Geist 500 14px. Sky is optional for game tags.
- **Rank badge:** pill, surface-2, with the rank in Geist Mono ("Immortal 2").
- **"New Coach" label:** pill, gold text on gold at 10% opacity.
- **"Live" badge:** pill, green-700 fill, text colour.
- **Status label** (Confirmed, Refunded, Paid out, In review, Changes needed): a word plus an icon or dot. Never colour alone.
- **Applied filter chip:** pill, green-700 fill, text colour, × button with a 44px tap area.

### 6.4 Rating

- Stars in gold, the number in Geist Mono, and **always the count**: "4.8 (23 reviews)".
- With no reviews: no stars at all. Show the "New Coach" label instead.

### 6.5 Coach card

- surface-1, 1px border, radius 16. On hover, the border turns green-700 and the card lifts 2px (Section 9).
- **Contents, top to bottom:**
  1. photo (with an initials fallback)
  2. name (one line, cut off if too long)
  3. game chip and rank badge
  4. languages
  5. rating and count, or "New Coach"
  6. "From S$26" in Geist Mono
  7. a one-line tagline in text-muted
- **The whole card is one link** to the profile.

### 6.6 Offering card

- surface-1, radius 16, 1px border.
- **Contents:** title (H3), length and format chips, up to 3 "what you get" bullets, price in Geist Mono, and a "Book" button. The button is secondary when the profile's main Book button is visible, otherwise primary.

### 6.7 Price block

- **Headline price:** the total including the fee, in Geist Mono ("S$26").
- **Breakdown on review screens:** session price, "S$1 booking fee", and the total in bold.
- **For coaches:** "Gamers pay S$26. You get S$22.00 after our 12%."
- **Conversions** *(Next)*: "S$33 (about US$25)", with the "about" part in text-muted.

### 6.8 Progress bar ("XP bar") and stepper

- **Progress bar:** surface-3 track, green-300 fill, pill-shaped. It fills when it comes into view (Section 9).
- **Stepper:** a HUD label ("STEP 2 OF 5") above an H2 ("Your games"). Earlier steps can be clicked to jump back.

### 6.9 Navigation

- **Top nav:** surface-1, with the logo on the left.
  - Logged out: "Find a coach" and "Coach on Harbourly", then Log in.
  - Logged in: links for the role, then an avatar menu.
- **Mobile:** a menu sheet. The current page is marked with green-300 text plus an indicator, never colour alone.
- **Coach dashboard on desktop:** a side nav on surface-1 with Dashboard, Profile, Get paid, Hours, Sessions and Earnings *(suggested order)*. On mobile it becomes a top tab bar.

### 6.10 Filter sheet

- **Mobile:** a full-screen sheet on surface-1, with a "Show 12 coaches" primary button that shows the live count.
- **Desktop:** filters sit in a row above the list.
- **Multi-select options** are chips. Selected chips are green-700.

### 6.11 Sticky book bar (mobile profile)

- surface-1 with a 1px top border.
- Price in Geist Mono on the left, "Book a session" primary button on the right.
- Always visible on the profile on mobile.

### 6.12 Feedback patterns

- **Toast:** surface-2, radius 12, icon plus a short message, at the bottom on mobile. Closes itself after a few seconds, except for errors.
- **Notice / banner:**
  - Info: sky icon.
  - Warning: warning icon and text.
  - Error: danger icon and text.
  - Success: green tick plus a word.
  - All on surface-2 with a 1px border in the matching colour.
- **Skeleton:** blocks the shape of the real content, with a shimmer from surface-2 to surface-3. Never a spinner on a blank page.
- **Empty state:**
  - an optional dot-grid background
  - a mascot or icon
  - one line on why it's empty
  - one action ("No sessions yet. Share your profile link.")
- **Error state:** what happened, what to do, and a "Try again" button. Never a raw error code.
- **Confirm step:** a modal or sheet with a clear question ("You won't get a refund. Cancel anyway?"), Danger and Secondary buttons, and no motion flourishes.

### 6.13 Section header

A HUD label above an H2, for example "STEP 2 OF 6" over "Your games", or "HOW IT WORKS" over "Book a coach in three steps".

### 6.14 Icons *(carried over from the waitlist site)*

- **Line icons only:** 2px stroke, rounded caps and joins, a 24px grid, `currentColor`.
- **No filled icons. No emoji.**

---

## 7. Accessibility

- **WCAG 2.2 AA.** Text contrast at least 4.5:1 (see 3.2).
- **Focus:** `--focus-ring` (a 2px bg gap, then a 2px green-300 ring) on every focusable element. Never remove outlines without a replacement.
- **Targets:** 24×24px minimum, 44×44px on mobile.
- **Labels** on every input. Icon-only buttons get an `aria-label`.
- **Full keyboard use**, including the filter sheet, the stepper and the booking date strip.
- **Times always carry a zone label.** Statuses always carry a word.
- **"Reduce motion" is respected** (Section 9).

---

## 8. Gamification: where it goes and where it doesn't

| Use it | Never |
|---|---|
| Profile strength bar and steps in the builder | Points or streaks for gamers spending money |
| Milestone badges for coaches (First session, 5 reviews, 50 sessions) | Fake urgency ("Only 2 slots left!") unless it's literally true |
| Rank badges and game art on cards | Leaderboards that rank coaches publicly by earnings |
| Mascot happy face plus green confetti at real milestones: profile approved, first booking, first review, first payout | Animations, glow, texture or confetti on checkout, refunds or payouts |

Game mechanics help coaches finish setup and grow. They never push gamers to spend.

---

## 9. Motion

**Motion is polish.** Ship the core flow first, then add it. It must never delay the Sunday build.

### 9.1 Library

**Motion for React** (formerly Framer Motion):
- Install with `npm install motion`, import from `motion/react`. Docs: https://motion.dev/docs/react
- In the Next.js App Router, files that use it need `"use client"`.

### 9.2 Tokens

```css
:root {
  --dur-fast: 120ms;   /* press, money buttons */
  --dur-base: 200ms;   /* hover colour, page change */
  --dur-slow: 320ms;   /* scroll reveal */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
}
```

```ts
// lib/motion.ts
export const springBouncy = { type: "spring", stiffness: 400, damping: 17 } as const; // buttons
export const springSoft   = { type: "spring", stiffness: 300, damping: 25 } as const; // cards
export const easeOut      = [0.22, 1, 0.36, 1] as const;
```

### 9.3 What moves, and how

| Element | Behaviour | Timing |
|---|---|---|
| All buttons | Hover scale 1.03, press scale 0.96, springs back | `springBouncy` |
| Money buttons (Pay, Cancel booking, refund and payout actions) | No bounce. Colour change, press scale 0.98 | 120ms `easeOut` |
| Cards | Hover y -2px, border to `--green-700` | `springSoft` |
| Sections | On first scroll into view: opacity 0 to 1, y 16px to 0 | 320ms `easeOut`, once |
| Lists (coach cards, reviews) | Same as sections, staggered 40ms, first 8 items only | 320ms |
| Page change | Opacity plus an 8px slide | 200ms |
| Skeleton loading | Shimmer from `--surface-2` to `--surface-3` | 1.2s loop |
| XP bar and stats | Fill or count up when in view | 600ms `easeOut` |
| Level-up (profile approved, first booking, first review, first payout) | Mascot happy face plus green confetti | under 1.5s |

### 9.4 Rules

- **Animate only `transform` (scale, x, y) and `opacity`.** Never width, height or top. Lighthouse mobile 90+ still applies.
- **Wrap the app in `MotionConfig reducedMotion="user"`,** and add this CSS fallback:
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
  }
  ```
- **Nothing bounces on checkout, refunds or payouts.** Use `money` on those buttons.
- **Content must be readable with JavaScript off.** Server-render it visible, and animate only on the client.

### 9.5 Snippets

```tsx
// app/providers.tsx  (wrap the app once; respects the OS "reduce motion" setting)
"use client";
import { MotionConfig } from "motion/react";
export function Providers({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
```

```tsx
// components/ui/Button.tsx
"use client";
import { motion } from "motion/react";
import { springBouncy, easeOut } from "@/lib/motion";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Props = React.ComponentProps<typeof motion.button> & { variant?: Variant; money?: boolean };

const styles: Record<Variant, string> = {
  primary:   "bg-green-500 text-on-green hover:bg-green-300",
  secondary: "bg-surface-2 text-text border border-border hover:bg-surface-3",
  ghost:     "bg-transparent text-green-300 hover:underline",
  danger:    "bg-danger-fill text-white",
};

export function Button({ variant = "primary", money = false, className = "", ...props }: Props) {
  return (
    <motion.button
      whileHover={money ? undefined : { scale: 1.03 }}
      whileTap={{ scale: money ? 0.98 : 0.96 }}
      transition={money ? { duration: 0.12, ease: easeOut } : springBouncy}
      className={`min-h-11 rounded-button px-5 font-body font-semibold focus-visible:outline-none focus-visible:shadow-focus disabled:bg-surface-2 disabled:text-text-faint ${styles[variant]} ${className}`}
      {...props}
    />
  );
}
```

The token handoff's `Button` covered the primary style only. This version adds the four variants from 6.1 and the focus and disabled states, with the same motion.

```tsx
// components/ui/Reveal.tsx  (scroll reveal for sections and list items)
"use client";
import { motion } from "motion/react";
import { easeOut } from "@/lib/motion";

export function Reveal({ children, index = 0 }: { children: React.ReactNode; index?: number }) {
  const delay = index < 8 ? index * 0.04 : 0;
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10% 0px" }}
      transition={{ duration: 0.32, ease: easeOut, delay }}
    >
      {children}
    </motion.div>
  );
}
```

**JavaScript off:** `initial={{ opacity: 0 }}` is rendered on the server, so content would stay hidden without JavaScript. Either start visible and animate only after hydration, or add a `<noscript>` style that forces opacity 1. Test with JavaScript disabled.

---

## 10. Logo

- **Keep the current logo unchanged:** the green handheld-console mascot and the "Harbourly" wordmark.
- **Wordmark colour:** #E5E7EB on dark, #0B0F14 on light.
- **Favicon and app icon:** the mascot alone, on a #0B0F14 or #166534 square.
- **Minimum size:** 24px tall.
- **Never** recolour it, add a glow or add an outline.

## 11. Light variant (emails and receipts only)

| Token | Hex | Notes |
|---|---|---|
| background | #FFFFFF | |
| text | #0B0F14 | |
| links and buttons | #166534 | 7.1:1 on white; white text on it is also 7.1:1 |
| muted text | #4B5563 | |

The fonts are the same, falling back to system fonts in email clients. No glow and no texture.

---

## 12. Code setup

### 12.1 CSS variables (global stylesheet)

```css
:root {
  /* base */
  --bg: #0B0F14;
  --surface-1: #11161D;
  --surface-2: #171D26;
  --surface-3: #1F2733;
  --border: #2A3340;

  /* text */
  --text: #E5E7EB;
  --text-muted: #9CA3AF;
  --text-faint: #6B7280;

  /* brand green */
  --green-700: #166534;
  --green-500: #22C55E;
  --green-300: #4BEC86;
  --on-green: #0B0F14;    /* text on green buttons */

  /* accents and states */
  --gold: #FACC15;
  --sky: #38BDF8;
  --warning: #F59E0B;
  --danger: #F87171;
  --danger-fill: #DC2626;

  /* shape */
  --radius-card: 16px;
  --radius-button: 12px;
  --radius-pill: 999px;

  /* focus and glow */
  --focus-ring: 0 0 0 2px var(--bg), 0 0 0 4px var(--green-300);
  --glow: 0 0 24px rgba(34, 197, 94, 0.35); /* max one element per screen, never on money screens */

  /* type */
  --font-heading: 'Sora', system-ui, sans-serif;
  --font-body: 'Geist', system-ui, sans-serif;
  --font-mono: 'Geist Mono', ui-monospace, monospace;

  /* motion */
  --dur-fast: 120ms;
  --dur-base: 200ms;
  --dur-slow: 320ms;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
}

body { background: var(--bg); color: var(--text); font-family: var(--font-body); }
```

### 12.2 Tailwind theme

```js
// tailwind.config.js -> theme.extend
colors: {
  bg: 'var(--bg)',
  surface: { 1: 'var(--surface-1)', 2: 'var(--surface-2)', 3: 'var(--surface-3)' },
  border: 'var(--border)',
  text: { DEFAULT: 'var(--text)', muted: 'var(--text-muted)', faint: 'var(--text-faint)' },
  green: { 300: 'var(--green-300)', 500: 'var(--green-500)', 700: 'var(--green-700)' },
  'on-green': 'var(--on-green)',
  gold: 'var(--gold)',
  sky: 'var(--sky)',
  warning: 'var(--warning)',
  danger: { DEFAULT: 'var(--danger)', fill: 'var(--danger-fill)' },
},
borderRadius: { card: '16px', button: '12px', pill: '999px' },
fontFamily: {
  heading: ['Sora', 'system-ui', 'sans-serif'],
  body: ['Geist', 'system-ui', 'sans-serif'],
  mono: ['Geist Mono', 'ui-monospace', 'monospace'],
},
boxShadow: { glow: '0 0 24px rgba(34,197,94,0.35)', focus: 'var(--focus-ring)' },
```

Overriding Tailwind's built-in `green` scale is intentional, so `bg-green-500` gives the brand green. `shadow-focus` was added to the token handoff's theme so components can use the focus ring as a class (`focus-visible:shadow-focus`).

On Tailwind v4, put the same values in an `@theme` block in CSS instead of `tailwind.config.js`.

---

## 13. Moving from the waitlist site

The waitlist site (`landing.html`, `design-system/`) uses an older version of the same look. When reusing anything from it:

| Waitlist site | New app |
|---|---|
| `--green` #22d66f | `--green-500` #22C55E |
| `--bg` #030b17 | `--bg` #0B0F14 |
| `--amber` for warnings and errors | `--warning` for warnings, `--danger` for errors |
| Pill-shaped buttons | 12px radius buttons. Pills are for chips only |
| Film grain, line grid, breathing glow, glowing buttons | Dropped. Only the optional 4% dot grid on the hero and empty states, and one glow per screen |
| Sora 800, Geist 700, Geist Mono 400–600 | Only the weights in Section 4 |
| "Verified" mark and check badges | Dropped. There is no Verified badge |

The fonts (Sora, Geist, Geist Mono) and the mascot logo carry over unchanged.

---

## 14. Done when

- [ ] No hex values are hard-coded in components; everything uses the tokens above.
- [ ] No violet, cyan, pink, Space Grotesk or Inter left in the codebase.
- [ ] No white text on green-500 anywhere.
- [ ] At most one glow per screen, and none on money screens.
- [ ] The contrast checker passes AA on the home page, the directory and one profile.
- [ ] Every button uses the shared `Button` and springs on hover and press. Money buttons don't bounce.
- [ ] Home, directory and profile sections reveal on scroll, and coach cards stagger.
- [ ] Turning on "reduce motion" on a phone removes the movement and nothing breaks.
- [ ] Content is readable with JavaScript off.
- [ ] Lighthouse mobile scores 90+ on the home page, the directory and one profile.
- [ ] Screenshots at 390px and 1280px go to Joseph.
