# SpiceHaven

Online ordering website and staff dashboard for **SpiceHaven**, a wings, pizza and spice-grill takeaway in Northampton, UK.
Customers order for delivery or collection; staff run the kitchen from a live dashboard with role-based access.

![SpiceHaven home page](docs/screenshots/home.jpg)

| Menu | Dish options | Phone |
| --- | --- | --- |
| ![Menu](docs/screenshots/menu.jpg) | ![Dish options](docs/screenshots/dish-options.jpg) | ![Mobile](docs/screenshots/mobile-home.jpg) |

| Live orders (staff) | Staff & access (owner) |
| --- | --- |
| ![Live orders](docs/screenshots/staff-orders.jpg) | ![Staff and access](docs/screenshots/staff-access.jpg) |

## Features

**Customers**
- Delivery or collection, UK postcode check with delivery zones, fees, minimum order and free-delivery threshold
- 42 dishes in 10 categories with sizes, flavours, meal upgrades, extras and notes; search and filters
- Basket, promo codes and an automatic discount (the best single discount always applies)
- Opening hours in UK time, ASAP or 15-minute pre-order slots for today and tomorrow
- Pay cash, or card / Apple Pay / Google Pay through Stripe (switches on when keys are added)
- Order number, live tracking, one-tap reorder; allergen guide (all 14 UK allergens), privacy, terms and cookie pages

**Staff dashboard** (`/admin.html`)
- Live order board with new-order sound, kitchen ticket printing, accept / cook / out for delivery / complete / cancel
- Menu editor (prices, stock, photos, options), settings (hours, zones, offers, pause ordering), reports, messages, CSV export
- **Access & rights:** individual staff accounts with three roles, password reset, account switch-off and an activity log

| Permission | Owner | Manager | Kitchen / counter staff |
| --- | :-: | :-: | :-: |
| See live orders and history | ✓ | ✓ | ✓ |
| Accept, cook, complete or cancel orders | ✓ | ✓ | ✓ |
| Mark dishes sold out | ✓ | ✓ | ✓ |
| Edit dishes, prices, photos, categories | ✓ | ✓ | |
| Hours, delivery zones, offers, pause ordering | ✓ | ✓ | |
| Sales reports and contact messages | ✓ | ✓ | |
| Add staff, change roles, reset passwords | ✓ | | |
| Activity log (who did what, when, from which IP) | ✓ | | |

Every permission is checked on the server, not only hidden in the screen.

## Quick start on Windows (Docker Desktop)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it.
2. Put the project in `D:\SpiceHaven`, open **PowerShell** and run:

```powershell
cd D:\SpiceHaven
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

The script asks for an owner password, creates `.env`, builds the image, starts the container and opens the site.

- Website: <http://localhost:3000>
- Staff dashboard: <http://localhost:3000/admin.html> (username `admin` + the password you chose)

| Task | Command |
| --- | --- |
| Start / rebuild | `docker compose up -d --build` |
| Stop (data is kept) | `.\scripts\stop.ps1` |
| Live logs | `.\scripts\logs.ps1` |
| Backup data | `.\scripts\backup.ps1` |
| Restore a backup | `.\scripts\restore.ps1 -Backup backups\2026-12-21_1030` |
| Update from GitHub | `.\scripts\update.ps1` |
| Run without Docker (Node.js 20+) | `.\scripts\run-without-docker.ps1` |

## Going live with HTTPS

On a server with Docker, point your domain at it, set `DOMAIN=yourdomain.co.uk` in `.env`, then:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Caddy gets a free HTTPS certificate automatically. Full guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Configuration (`.env`)

| Variable | What it does |
| --- | --- |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | First owner account, created on first start (10+ characters) |
| `ADMIN_PASSWORD_RESET=1` | Recovery: resets the owner password to `ADMIN_PASSWORD` on next start |
| `HOST_PORT`, `PUBLIC_URL`, `DOMAIN` | Port, public address, domain for HTTPS |
| `TRUST_PROXY=1` | Only behind a real proxy (set automatically in the HTTPS setup) |
| `MAX_ORDER` | Largest online order in £ (default 500) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Card payments |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Order emails |

Shop details, hours, zones, fees, offers and the menu are edited in the staff dashboard, not in code.

## Project structure

```
SpiceHaven/
├─ public/                 website (no build step)
│  ├─ index.html           customer site
│  ├─ admin.html           staff dashboard
│  ├─ assets/              CSS, JS, icons, social image
│  ├─ shared/              pricing rules, starter menu, food illustrations, photo map (used by browser AND server)
│  └─ fonts/               self-hosted fonts (no Google requests)
├─ server/                 Node.js + Express API, staff accounts & roles, Stripe, email, storage
├─ tests/                  unit, API, security, roles and browser tests
├─ scripts/                PowerShell helpers for Windows
├─ deploy/Caddyfile        HTTPS reverse proxy
├─ tools/                  photo pipeline, illustration measuring
├─ docs/                   deployment, staff guide, testing, screenshots
├─ Dockerfile, docker-compose.yml, docker-compose.prod.yml
└─ .github/workflows/ci.yml   tests + Docker build on every push
```

## Real food photos

Name photos after the dish id (see `public/shared/seed.js`), e.g. `wings-peri.jpg`, plus `hero.jpg` and `cat-wings.jpg`, then:

```bash
pip install pillow
python tools/prepare_photos.py path/to/photos
```

Photos are cropped to the same size, colour-matched and saved as WebP; dishes without a photo keep their illustration.
Staff can also upload a photo per dish in **Menu → Edit**.

## Tests

```bash
npm ci
npm test                      # 60 unit, API, security and access-rights tests
npx playwright install chromium
npm run test:e2e              # 54 browser tests incl. WCAG accessibility audit
```

See [docs/TESTING.md](docs/TESTING.md) for what is covered.

## Licence

Copyright © 2026 Hafiz Awais Nadeem. All rights reserved. The code is public to view; see [LICENSE](LICENSE).
Contact: awaisnad2@gmail.com · +44 7492 600348
