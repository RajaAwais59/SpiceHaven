# Security

## Reporting a problem

Please email **awaisnad2@gmail.com** with the details. Do not open a public GitHub issue for security problems.

## What is built in

- The server re-prices every order from its own menu. Prices, totals and discounts sent by a browser are ignored.
- Staff accounts with roles (owner, manager, kitchen staff). Every permission is checked on the server.
- Passwords are stored as scrypt hashes. Wrong passwords are slowed down, each account locks for 15 minutes after 10 failures, and all sign-ins lock after 20 failures.
- Changing a role, switching an account off or resetting a password ends that person's sessions at once. Sessions expire after 12 idle hours.
- Activity log of sign-ins, failed sign-ins, order, menu, stock, settings and staff changes.
- Strict Content-Security-Policy with no inline scripts and no third-party hosts; fonts are self-hosted.
- Other headers: X-Frame-Options, nosniff, COOP, CORP, Referrer-Policy, Permissions-Policy, HSTS on HTTPS, no-store on the API.
- Rate limits on orders, sign-in, contact form and tracking. Client IPs from proxies are trusted only when `TRUST_PROXY` is set.
- Strict validation of every menu and settings field; uploads must be real JPG, PNG or WebP files (checked by file signature).
- Stripe webhooks are checked for signature, age and exact amount.
- Honeypot fields block simple bots. Order tracking needs a secret token or the order's phone number.
- Docker: non-root user, read-only file system, all Linux capabilities dropped, no-new-privileges.

## Your part

- Use a long owner password and give every person their own account.
- Keep `.env` private. It is in `.gitignore` and must never be uploaded.
- Run behind HTTPS (`docker-compose.prod.yml`) and keep Docker and the server updated.
- Copy backups off the server.
