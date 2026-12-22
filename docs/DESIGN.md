# Design direction

`design/*.html` shows the look: navy sidebar, blue accent, white top bar, white cards with a coloured top edge, soft badges, Inter. Keep that, layout and colours (decided again on 2026-12-22, after a short try with a teal palette).
This file lists what to change so the real app looks professional and works on a 360px phone.
If this file and a design page disagree, this file wins. `docs/RULES.md` wins over both for numbers and labels.

## 1. Mobile first
The design is built for desktop: a fixed 240px sidebar, 4-column card grids and wide tables that never wrap. At 360px it breaks.
- **Members** (`/my/[code]`): a bottom tab bar with 4 items (Overview, Savings, Loans, Reports). The main action ("Record saving") is a full-width button at the top of the page, not hidden in the top bar.
- **Admins** (`/org/[code]`): the sidebar becomes a drawer opened by a menu button (44×44px, `aria-label="Open menu"`). It stays fixed at 1024px and wider.
- Stat cards: 1 column under 480px, 2 columns from 480px, 4 columns from 1024px.
- Tables: under 640px each row becomes a card (name and amount on the first line, date and status on the second). Never scroll the page sideways.
- Modals: under 640px they open as full-screen sheets with the Save button fixed at the bottom. Use the native `<dialog>` element, which handles focus and the Escape key.
- Remove `white-space: nowrap` from buttons and labels: Kinyarwanda text is longer than English.

## 2. Colour: the design's palette, with contrast fixes (WCAG AA, 4.5:1 for normal text)
Values live in `globals.css`, named by role: `--color-sidebar` #0D1E35, `--color-primary` #1B5FE0 (links, active menu item),
`--color-button` #0D1E35 (the design's dark main buttons), `--color-accent` #0891B2 (fills only), `--color-admin` #7C3AED.

The design palette fails in several places. Same hues, darker shades for text:
The design palette fails in several places. Same hues, darker shades for text:

| Use | In the design | Ratio | Use instead | Ratio |
|---|---|---|---|---|
| Faint text `--light` on white | #94A3B8 | 2.6 ✗ | #64748B (decoration only: borders, icons) | 4.8 |
| Green text (money in, "Confirmed") | #059669 | 3.6 ✗ | #047857 | 5.5 |
| Amber text ("Pending") | #D97706 | 3.0 ✗ | #B45309 | 5.0 |
| Teal text | #0891B2 | 3.7 ✗ | #0E7490 | 5.4 |
| Sidebar section titles | white at 30% | 2.3 ✗ | white at 65% | 7+ |
| Sidebar user role | white at 40% | 2.9 ✗ | white at 65% | 7+ |

The bright shades (#059669, #D97706, #0891B2) stay for fills: card top borders, chart bars, badge dots.

Name colours by meaning in `globals.css`, not by hue: `--color-money-in`, `--color-money-out`, `--color-status-pending`, `--color-status-confirmed`, `--color-status-rejected`, `--color-status-reversed`, `--color-danger`. Components never use a raw hex value.

**Light mode only.** The dark super admin page becomes light like the others, with purple only on the role label and the active menu item. One theme is less work and looks more consistent.

## 2b. Motion
Chosen on 2026-12-22: numbers count up on stat cards, charts grow in, cards and list rows fade up one after another,
and the public page hero fades in with a gently floating dashboard drawing; sections appear on scroll.
- Motion is decoration only. With `prefers-reduced-motion: reduce` everything is still (`globals.css`, `CountUp`, `Chart`, `Reveal`).
- Content is never hidden without JavaScript: the server sends final numbers and visible sections.
- The public page drawing shows grey bars, not figures (CLAUDE.md "Public page").

## 3. Type and numbers
- Font: keep **Inter**, loaded with `next/font` (no request to Google from the browser, no layout jump).
- Body text 16px on phones (the design uses 13px). Nothing smaller than 12px. Labels in sentence case at 14px, not 11px uppercase.
- Every amount uses `font-variant-numeric: tabular-nums` and is right-aligned in tables, so the digits line up.
- One money formatter for the whole app: `formatRWF(1234000)` → `RWF 1,234,000`. No "K" or "M" in tables (fine on chart axes only).
- A negative loan balance shows as `Credit RWF 15,483` in green, never as a warning sign.
- Show the direction with a sign as well as a colour: `+ RWF 50,000` / `− RWF 910,000`. Never use colour alone.

## 4. Icons
The design uses emoji (💰 🏦 ⚡). They look different on every phone and are read out oddly by screen readers.
Use one set of plain SVG icons with a 1.75px stroke, in `src/components/icons/`. Icons next to text get `aria-hidden="true"`. Icon-only buttons need an `aria-label`.
(Lucide is a good icon library, but CLAUDE.md says to ask before adding a library. Hand-written SVG components work too.)

## 5. Touch, focus and motion
- Every button and link is at least 44px tall. The design's `.btn-sm` is about 28px: use it only on desktop.
- Leave at least 8px between tap targets.
- The design removes the focus outline on inputs (`outline: none`). Add a visible ring with `:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }`.
- Remove the decorative motion: the 3D tilted hero card, the floating badge and the cards that jump up on hover. Keep short fades of 150 to 200ms.
- Respect `prefers-reduced-motion`.

## 6. Status and money states
The design only shows "Confirmed". The app needs all of these, each as a badge with text, never colour alone:
`Pending` (amber) · `Confirmed` (green) · `Rejected` (red) · `Reversed` (grey, struck through, with a link to the reversing record) · `Closed period` (grey, lock icon).
Pending amounts are shown in a separate "Waiting for treasurer" box and are never added to totals.

## 7. Forms
- Visible labels above inputs. Never use the placeholder as the label.
- Amount fields: `inputmode="numeric"`, with the formatted value shown under the field ("RWF 50,000") so typing mistakes are easy to spot.
- Phone fields: a fixed `+250` prefix.
- Show errors under the field that has the problem, in plain words, and keep what the person typed.
- While saving, disable the Save button and show "Saving…". This also stops double clicks (step 5).
- Before saving money, show a short confirm screen: "Record a deposit of RWF 50,000 for Member 3, period March 2025?"

## 8. Loading, empty and error states
- While loading, show grey placeholder blocks the same size as the real content, so nothing jumps.
- Empty: one sentence and the next action ("No savings yet this period. Record a saving").
- Error: what went wrong, plus a Try again button. Never show a blank page.

## 9. Charts (Chart.js)
- The design's "Loan status by member" doughnut actually shows deposits. Use a stacked bar per member instead: principal owed + interest owed.
- Set chart height in CSS on the wrapper (`aspect-ratio`), with `maintainAspectRatio: false`.
- Tooltips show the full amount in RWF. Add a legend whenever there is more than one data series.
- Under every chart, put a small table or a "View as table" link: screen readers cannot read a canvas.

## 10. Page notes
- **Login:** one card with "Phone number or email", "Password" (with a show/hide button) and "Sign in". No role picker. A small note: "No account? Ask your group's treasurer for an invite link."
- **Dashboard:** put the 4 most important numbers first: cash in the group, total shares, loans owed (principal + interest), net profit so far. Charts come after that.
- **Member overview:** start with "Your savings", "You owe" and "Your estimated profit". Label the estimate clearly as an estimate (RULES.md §4).
- **Transactions:** filters sit in a "Filters" sheet on phones. Each row opens a detail drawer. The design's "Edit record" button becomes "Reverse" (RULES: confirmed records are never edited).
- **Settings → Danger zone:** only "Archive group", with the group name typed to confirm. No reset or delete.
- **Public page:** remove the testimonials, the "Trusted by" logos, 99.9% and the sample group figures (CLAUDE.md). Without them the page is shorter: hero, how it works, features, pricing, FAQ, footer. Every link must point to a page that exists.

## 11. Spacing and shape tokens
- Spacing: 4, 8, 12, 16, 24, 32, 48px.
- Radius: 8px for inputs and buttons, 12px for cards, 16px for sheets and modals. The design mixes 7 to 24px.
- Shadow: one soft shadow for raised items (drawer, modal, toast), none on resting cards (use a border).

## Checklist before a page is done
- [ ] Works at 360px with no sideways scrolling
- [ ] Text contrast is 4.5:1 or better, with a visible focus ring
- [ ] Tap targets are 44px or larger
- [ ] Has loading, empty and error states
- [ ] Amounts use `formatRWF` and tabular numbers
- [ ] No emoji icons, and colour is never the only signal
- [ ] Labels match `docs/RULES.md` (interest owed ≠ interest paid)
