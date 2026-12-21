# Deployment guide

## 1. On a Windows PC (testing, demos, or a PC in the shop)

1. Install Docker Desktop and start it (wait for "Engine running").
2. Copy the project to `D:\SpiceHaven`.
3. In PowerShell:

```powershell
cd D:\SpiceHaven
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
```

The site runs at <http://localhost:3000> and restarts by itself when the PC restarts (`restart: unless-stopped`), as long as Docker Desktop starts with Windows.

## 2. On a live server with your domain (recommended for real customers)

Any Linux VPS with Docker works (Hetzner, DigitalOcean, AWS Lightsail…). 1 GB RAM is enough.

1. In your domain's DNS, add an **A record** for `@` (and `www`) pointing to the server's IP address.
2. On the server:

```bash
git clone https://github.com/RajaAwais59/SpiceHaven.git
cd SpiceHaven
cp .env.example .env
nano .env          # set ADMIN_PASSWORD, DOMAIN=yourdomain.co.uk, PUBLIC_URL=https://yourdomain.co.uk
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

3. Open `https://yourdomain.co.uk`. Caddy requests the HTTPS certificate on first visit (needs ports 80 and 443 open).
4. Update `public/robots.txt` and `public/sitemap.xml` with your domain.

## 3. Card payments (Stripe)

1. Create a Stripe account and finish business verification.
2. Put the secret key in `STRIPE_SECRET_KEY`.
3. Stripe → Developers → Webhooks → add endpoint `https://yourdomain.co.uk/api/stripe/webhook` with events
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
4. Restart: `docker compose up -d`. The card option appears at checkout automatically.
   Test first with Stripe **test** keys and card `4242 4242 4242 4242`.

## 4. Order emails

Fill `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` (Gmail app password, Zoho, Brevo, Outlook…), then restart.

## 5. Data, backups and updates

- All data (orders, menu, settings, staff accounts, photos, activity log) lives in the Docker volume `spicehaven_spicehaven-data`.
  The server also keeps 30 daily copies inside it.
- Backup to a folder: `.\scripts\backup.ps1` (Windows) or `docker compose cp spicehaven:/data/. ./backups/today` (Linux).
  Copy backups off the machine regularly.
- Update: `.\scripts\update.ps1` (backs up first, pulls from GitHub, rebuilds).

## 6. Forgot the owner password

Set a new `ADMIN_PASSWORD` and `ADMIN_PASSWORD_RESET=1` in `.env`, run `docker compose up -d`, sign in, then set `ADMIN_PASSWORD_RESET=0` again.

## 7. Before you go live: checklist

- [ ] Strong owner password; staff get their own accounts (Staff & access)
- [ ] Street address, opening hours, delivery zones, fees and minimum order confirmed in Settings
- [ ] Every dish name, price and allergen confirmed with the kitchen; real photos added
- [ ] Halal wording and offers confirmed
- [ ] HTTPS working; Stripe live keys and webhook set; a test order placed for cash and card
- [ ] Order emails arrive
- [ ] Food business registered with West Northamptonshire Council at least 28 days before opening
- [ ] Late night refreshment: if you sell hot food after 23:00, get a premises licence first (default hours close at 23:00)
- [ ] Legal name, company number (if a company), VAT number (if registered) and full address filled in Settings → Legal details
- [ ] Allergen information checked against every recipe (14 UK allergens)
- [ ] No compulsory extra fees outside the menu price (DMCC Act 2024); delivery fee shown before checkout
- [ ] Food hygiene rating link added once you are inspected (optional in England)
- [ ] ICO data protection fee paid if required
- [ ] Backups copied off the server
