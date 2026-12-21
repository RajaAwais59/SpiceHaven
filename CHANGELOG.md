# Changelog

## 2.3.0 — 2026-12-21

- Hero showcase: the four dish tiles now cross-fade through signature dishes one by one (soft blur-to-sharp, caption slides in), breathe with a slow zoom, float out of sync, and tilt in 3D with the mouse.
- Promo cards beside the hero drift gently.
- Category, offer, "how it works" and dish cards tilt slightly toward the pointer with a soft light sheen.
- Showcase pauses when the tab is hidden or the hero is scrolled away; all motion switches off for visitors who choose reduced motion.

## 2.2.1 — 2026-12-21

- No cropped food photos anywhere: every photo now has breathing room around the dish, and every frame (hero, categories, menu, deal, story, dish window) is exactly 4:3.
- Hero tiles: single-line dish names on a soft gradient (no more wrapped labels).
- Coupon cards: clear "Apply" button that turns green "Added ✓" once the code is in the basket; whole-pound minimum spends (e.g. £15).
- Offers grid: 4 across on desktop, 2×2 on tablet, 1 per row on mobile (no orphan card).
- New browser tests: every photo loads and is shown uncropped on desktop and mobile (57 browser tests).

## 2.2.0 — 2026-12-21

- One warm colour system across the site: all offer cards share the same dark card with a red-to-saffron accent, instead of four different loud colours.
- Add-to-basket buttons in brand red; outlined step numbers; softer footer payment label ("Cash on delivery").
- Deal of the house panel matches the offer cards.
- Better text contrast on the "Remove" link (WCAG AA).
- Version bump; Docker image and GitHub bundle rebuilt.

## 2.1.0 — 2026-12-21

### Look and feel
- Real food photography for all 42 dishes, every category tile and the hero (one 4:3 size everywhere, same crop and colour grade).
- Hero photo mosaic with a staggered entrance; headline lines slide up on load.
- Smoother page transitions, staggered scroll reveals, card hover lift, "fly to basket" on quick add, price bump in the dish window.
- Mobile clean-up: postcode field full height, tidy checkout steps, cleaner header, menu photos fill their frame.
- Clearer fee line on the menu (delivery range, collection free, prices include VAT).

### UK / Northampton compliance
- No separate service fee (Digital Markets, Competition and Consumers Act 2024 – no drip pricing).
- Friday/Saturday now close at 23:00 by default; the dashboard warns if hours go past 23:00 (late night refreshment licence, West Northamptonshire Council).
- Allergen details shown on the dish, at checkout, on the receipt, in the email and on the kitchen ticket (FSA distance-selling guidance).
- Expected delivery/collection time shown on the confirmation.
- Trader identity (legal name, company number, VAT number, address) in the footer; optional food hygiene rating link.
- Launch checklist at the top of Settings.

## 2.0.0 (21 December 2026)

- Staff accounts with roles (owner, manager, kitchen staff), server-side permissions, password reset, account switch-off and an activity log
- Kitchen staff can mark dishes sold out without full menu rights
- Docker: production image (non-root, read-only, health check), Docker Compose, HTTPS setup with Caddy
- Windows PowerShell scripts: setup, stop, logs, backup, restore, update, run without Docker, publish to GitHub
- Self-hosted fonts (no Google requests), stricter CSP
- Studio-style dish illustrations, all the same size and centred; full description for every dish
- Graceful shutdown that saves data before stopping
- GitHub Actions: tests, browser tests and Docker build on every push
- 113 automated tests

## 1.1.0 (5 November 2026)

- Premium home page, quick add, reorder, checkout steps, social preview image, photo pipeline
- Security hardening and 21 security tests, accessibility audit, Lighthouse 96–100

## 1.0.0 (5 November 2026)

- Customer ordering website, staff dashboard, Node.js server, Stripe and email support
