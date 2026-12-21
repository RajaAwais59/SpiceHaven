# Testing

```bash
npm ci
npm test                         # 60 tests, about 10 seconds
npx playwright install chromium  # first time only
npm run test:e2e                 # 57 browser tests, about 2 minutes
```

Both suites also run on GitHub Actions on every push, together with a Docker build and a container health check.

| Suite | Tests | Covers |
| --- | --- | --- |
| `tests/unit.test.js` | 13 | Postcodes, phones, emails, zones, option pricing, required and maximum choices, minimum order, free delivery, best-discount rule, promo rules, sold-out items, pence rounding, opening hours (late closing, British Summer Time), time slots, menu data integrity |
| `tests/api.test.js` | 13 | Order validation, price tampering, stale totals, ordering and tracking, staff sign-in, order status flow, card orders, menu and settings validation, pause ordering, uploads, contact form, data on disk |
| `tests/security.test.js` | 22 | UK rules (no hidden service fee, FHRS link check), strict CSP with no third-party hosts, no inline scripts, path traversal (9 paths), forged tokens on every staff endpoint, brute-force lock, IP spoofing, quantity and option tricks, prototype pollution, discount stacking, order caps, XSS storage, malicious menu and settings data, fake and SVG uploads, oversized bodies, honeypots, order enumeration, forged, replayed and wrong-amount Stripe webhooks, status jumps, password change |
| `tests/roles.test.js` | 12 | Owner, manager and kitchen permissions on every staff endpoint, account creation rules, role change and switch-off sign people out, password reset, last-owner protection, per-account lockout, activity log contents, upgrade from version 1, owner password recovery |
| `tests/e2e.js` (Chrome) | 57 | Every dish photo loads and is shown whole on desktop and mobile, full desktop and mobile orders, postcode checker, search and filters, dish options and live prices, quick add, basket and promo codes, checkout validation, confirmation, reorder, tracking, staff workflow, sold-out toggle, settings, pause, password change, adding staff from the dashboard, kitchen-role screens, account switch-off, activity log, XSS in a real browser, no sideways scrolling on 10 mobile pages, keyboard focus trap, demo mode, zero JavaScript errors, and an axe-core WCAG 2.1 AA audit of 11 customer pages and 4 dashboard pages |

## Docker check

```bash
docker compose up -d --build
docker inspect --format '{{.State.Health.Status}}' spicehaven   # healthy
```

The container runs as a non-root user with a read-only file system; only `/data` is writable.
