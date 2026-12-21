/**
 * SpiceHaven — production server
 * Node 18+ · Express · JSON file storage (no database server needed)
 *
 *   npm install
 *   ADMIN_PASSWORD=choose-a-strong-one npm start
 *
 * Environment variables (see .env.example):
 *   PORT, PUBLIC_URL, ADMIN_PASSWORD, DATA_DIR,
 *   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
 */
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
let compression = null; try { compression = require('compression'); } catch (e) { /* optional */ }

try { require('./env').load(path.join(__dirname, '..', '.env')); } catch (e) { /* optional */ }

const P = require('../public/shared/pricing.js');
const SEED = require('../public/shared/seed.js');
const createStore = require('./store');
const mailer = require('./mailer');
const U = require('./users');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const STRIPE_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WH = process.env.STRIPE_WEBHOOK_SECRET || '';
const VERSION = require('../package.json').version;
const MAX_ORDER = Number(process.env.MAX_ORDER || 500);

function createApp(opts) {
  opts = opts || {};
  const store = createStore(opts.dataDir || DATA_DIR, SEED);
  const db = store.db;
  const app = express();
  app.disable('x-powered-by');
  if (compression) app.use(compression());
  // Only trust X-Forwarded-For when really behind a proxy (Render, Nginx, Caddy): set TRUST_PROXY=1
  const tp = opts.trustProxy != null ? opts.trustProxy : process.env.TRUST_PROXY;
  app.set('trust proxy', tp ? (isNaN(Number(tp)) ? tp : Number(tp)) : false);

  /* ---------- staff accounts (owner is created on first start) ---------- */
  const envPw = opts.adminPassword || process.env.ADMIN_PASSWORD;
  const generated = U.ensureOwner(db, envPw, opts); store.save();
  if (generated) console.log('\n  No ADMIN_PASSWORD set. Owner login: ' + db.users[0].username + ' / ' + generated + '\n  (set ADMIN_PASSWORD in .env to choose your own)\n');

  /* ---------- security headers ---------- */
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self' https://checkout.stripe.com; base-uri 'self'",
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin'
    });
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    if (PUBLIC_URL.startsWith('https://')) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  /* ---------- rate limiting (in-memory, per IP) ---------- */
  const buckets = new Map();
  function limit(name, max, windowMs) {
    return (req, res, next) => {
      if (opts.noRateLimit) return next();
      const key = name + '|' + req.ip, now = Date.now();
      const b = buckets.get(key) || { n: 0, reset: now + windowMs };
      if (now > b.reset) { b.n = 0; b.reset = now + windowMs; }
      b.n++; buckets.set(key, b);
      if (b.n > max) return res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.' });
      next();
    };
  }
  setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k); }, 60000).unref();

  /* ---------- Stripe webhook needs the raw body, so it is registered before json() ---------- */
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    if (!STRIPE_WH) return res.status(400).send('Webhook secret not configured');
    const sig = String(req.headers['stripe-signature'] || '');
    const parts = Object.fromEntries(sig.split(',').map(p => p.split('=')));
    const expected = crypto.createHmac('sha256', STRIPE_WH).update(parts.t + '.' + req.body.toString('utf8')).digest('hex');
    const ok = parts.v1 && parts.v1.length === expected.length && crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
    if (!ok || Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return res.status(400).send('Bad signature');
    let event; try { event = JSON.parse(req.body.toString('utf8')); } catch (e) { return res.status(400).send('Bad JSON'); }
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const s = event.data.object;
      const o = db.orders.find(x => x.id === (s.metadata && s.metadata.order_id));
      if (o && s.payment_status === 'paid') {
        if (s.amount_total === P.toPence(o.total) && String(s.currency).toLowerCase() === 'gbp') markPaid(o, s.payment_intent);
        else { o.paymentMismatch = { paid: s.amount_total, currency: s.currency }; store.save(); console.error('Payment amount mismatch on', o.id); }
      }
    }
    res.json({ received: true });
  });

  app.use('/api/admin/upload', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '200kb' }));

  /* ---------- helpers ---------- */
  const cardEnabled = () => !!(STRIPE_KEY || opts.fakeStripe) && db.settings.acceptCard !== false;
  const sessions = new Map(); // token -> { uid, exp }
  const SESSION_MS = 12 * 3600e3;
  const tokenOf = req => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  function auth(req, res, next) {
    const t = tokenOf(req), s = sessions.get(t);
    const user = s && s.exp > Date.now() && db.users.find(u => u.id === s.uid && u.active !== false);
    if (!user) { sessions.delete(t); return res.status(401).json({ error: 'Please sign in.' }); }
    s.exp = Date.now() + SESSION_MS; req.user = user; next();
  }
  /** auth + permission check, e.g. need('menu.edit') or need('menu.stock', 'menu.edit') = any of them */
  function need(...perms) {
    return (req, res, next) => auth(req, res, () => perms.some(p => U.can(req.user, p)) ? next() : res.status(403).json({ error: 'Your account does not have permission to do this.' }));
  }
  function endSessions(uid, except) { for (const [k, v] of sessions) if (v.uid === uid && k !== except) sessions.delete(k); }
  function publicOrder(o) {
    const { token, stripeSession, paymentIntent, ...rest } = o;
    return rest;
  }
  function newId() { let id; do { id = 'SH-' + randCode(6); } while (db.orders.some(o => o.id === id)); return id; }
  function randCode(n) { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += a[b[i] % a.length]; return s; }
  function setStatus(o, status) { if (o.status === status) return; o.status = status; o.history.push({ status, at: new Date().toISOString() }); }
  function markPaid(o, pi) {
    if (o.payment.status === 'paid') return;
    o.payment.status = 'paid'; o.paymentIntent = pi || o.paymentIntent;
    if (o.status === 'awaiting_payment') { setStatus(o, 'received'); notifyNew(o); }
    store.save();
  }
  function notifyNew(o) { mailer.orderPlaced(o, db.settings, db.menu).catch(e => console.error('mail error', e.message)); }
  const str = (v, max, multiline) => String(v == null ? '' : v).replace(multiline ? /[\u0000-\u0008\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);

  /* ================= public API ================= */
  app.get('/api/health', (req, res) => res.json({ app: 'spicehaven', version: VERSION, payments: { card: cardEnabled() }, time: new Date().toISOString() }));
  app.get('/api/menu', (req, res) => res.json(db.menu));
  app.get('/api/settings', (req, res) => res.json(db.settings));

  app.post('/api/quote', limit('quote', 120, 60e3), (req, res) => {
    const b = req.body || {};
    const q = P.quote({ lines: Array.isArray(b.lines) ? b.lines.slice(0, 60) : [], mode: b.mode, postcode: str(b.postcode, 10), promoCode: str(b.promoCode, 20) }, db.menu, db.settings, { isReturning: isReturning(b.phone) });
    res.json(q);
  });
  function isReturning(phone) { const n = P.normalisePhone(phone); return !!n && db.orders.some(o => o.customer.phone === n && ['cancelled', 'rejected', 'awaiting_payment'].indexOf(o.status) === -1); }

  app.post('/api/orders', limit('orders', 12, 10 * 60e3), async (req, res) => {
    const b = req.body || {}, errors = [];
    if (b.website) return res.status(400).json({ error: 'Invalid request.' }); // honeypot
    if (Array.isArray(b.lines) && b.lines.length > 40) return res.status(422).json({ error: 'Too many different items in one order. Please call us for large orders.' });
    const lines = Array.isArray(b.lines) ? b.lines.slice(0, 60).map(l => ({ itemId: str(l && l.itemId, 80), qty: Number(l && l.qty), choices: (l && typeof l.choices === 'object' && !Array.isArray(l.choices)) ? l.choices : {}, note: str(l && l.note, 200) })) : [];
    const mode = b.mode === 'collection' ? 'collection' : 'delivery';
    const c = b.customer || {}, a = b.address || {};
    const customer = { name: str(c.name, 80), phone: P.normalisePhone(c.phone), email: str(c.email, 120) };
    if (customer.name.length < 2) errors.push('Please enter your name.');
    if (!customer.phone) errors.push('Please enter a valid UK phone number.');
    if (!P.validEmail(customer.email)) errors.push('Please enter a valid email address.');
    let address = null;
    if (mode === 'delivery') {
      address = { line1: str(a.line1, 120), line2: str(a.line2, 120), town: str(a.town, 60) || db.settings.city };
      if (!address.line1) errors.push('Please enter your street address.');
    }
    if (db.settings.ordersPaused) errors.push(db.settings.pauseMessage || 'Online ordering is paused right now.');
    const q = P.quote({ lines, mode, postcode: str(b.postcode, 10), promoCode: str(b.promoCode, 20) }, db.menu, db.settings, { requirePostcode: true, isReturning: isReturning(customer.phone) });
    errors.push(...q.errors);
    const slot = str(b.slot, 20);
    if (!db.settings.ordersPaused && !P.slotIsValid(slot, db.settings, mode)) errors.push('That time slot is no longer available. Please choose another time.');
    const payment = b.payment === 'card' ? 'card' : 'cash';
    if (payment === 'cash' && db.settings.acceptCash === false) errors.push('Cash payment is not available. Please pay by card.');
    if (payment === 'card' && !cardEnabled()) errors.push('Card payment is not available right now. Please choose cash.');
    if (q.total > MAX_ORDER) errors.push('Online orders are limited to ' + P.money(MAX_ORDER) + '. For bigger orders please call ' + db.settings.phone + '.');
    if (errors.length) return res.status(422).json({ error: errors[0], errors });
    if (b.clientTotal != null && Math.abs(Number(b.clientTotal) - q.total) > 0.004) {
      return res.status(409).json({ error: 'Prices have just changed. Please check your basket total (' + P.money(q.total) + ') and place your order again.', errors: ['Prices have just changed. Please check your basket total (' + P.money(q.total) + ') and place your order again.'], quote: q });
    }
    if (address) address.postcode = q.zone.postcode;
    const now = new Date().toISOString();
    const order = {
      id: newId(), token: crypto.randomBytes(16).toString('hex'), createdAt: now,
      status: payment === 'card' ? 'awaiting_payment' : 'received', history: [{ status: payment === 'card' ? 'awaiting_payment' : 'received', at: now }],
      mode, slot, customer, address, zone: q.zone, instructions: str(b.instructions, 300),
      lines: q.lines.map(({ key, ...l }) => l), subtotal: q.subtotal, discount: q.discount, discountLabel: q.discountLabel,
      deliveryFee: q.deliveryFee, serviceFee: q.serviceFee, total: q.total, promoCode: q.promo && q.promo.ok ? q.promo.code : '',
      payment: { method: payment, status: payment === 'card' ? 'pending' : 'due' }, marketing: !!b.marketing
    };
    db.orders.unshift(order);
    let redirect = null;
    if (payment === 'card') {
      try {
        const s = opts.fakeStripe ? opts.fakeStripe(order) : await stripeCreateSession(order);
        order.stripeSession = s.id; redirect = s.url;
      } catch (e) {
        db.orders.shift();
        console.error('Stripe error', e.message);
        return res.status(502).json({ error: 'We couldn’t start the card payment. Please try again or choose cash.' });
      }
    } else notifyNew(order);
    store.save();
    res.status(201).json({ order: publicOrder(order), token: order.token, redirect });
  });

  async function stripeCreateSession(o) {
    const f = new URLSearchParams();
    f.set('mode', 'payment');
    f.set('success_url', PUBLIC_URL + '/#confirm');
    f.set('cancel_url', PUBLIC_URL + '/#checkout');
    f.set('customer_email', o.customer.email);
    f.set('metadata[order_id]', o.id);
    f.set('payment_intent_data[metadata][order_id]', o.id);
    f.set('line_items[0][quantity]', '1');
    f.set('line_items[0][price_data][currency]', 'gbp');
    f.set('line_items[0][price_data][unit_amount]', String(P.toPence(o.total)));
    f.set('line_items[0][price_data][product_data][name]', db.settings.name + ' order ' + o.id);
    f.set('line_items[0][price_data][product_data][description]', o.lines.map(l => l.qty + ' x ' + l.name).join(', ').slice(0, 500));
    f.set('expires_at', String(Math.floor(Date.now() / 1000) + 31 * 60));
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + STRIPE_KEY, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': o.id }, body: f });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ? j.error.message : 'Stripe request failed');
    return j;
  }
  async function stripeCheck(o) {
    if (!STRIPE_KEY || !o.stripeSession) return;
    try {
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + encodeURIComponent(o.stripeSession), { headers: { Authorization: 'Bearer ' + STRIPE_KEY } });
      const j = await r.json();
      if (r.ok && j.payment_status === 'paid' && j.amount_total === P.toPence(o.total)) markPaid(o, j.payment_intent);
      else if (r.ok && j.status === 'expired') { setStatus(o, 'cancelled'); o.cancelReason = 'Payment was not completed.'; store.save(); }
    } catch (e) { /* network issue: try again on next poll */ }
  }

  app.get('/api/orders/:id', limit('track', 60, 60e3), async (req, res) => {
    const id = str(req.params.id, 20).toUpperCase();
    const o = db.orders.find(x => x.id === id);
    const tokenOk = o && req.query.token && o.token.length === String(req.query.token).length && crypto.timingSafeEqual(Buffer.from(o.token), Buffer.from(String(req.query.token)));
    const phoneOk = o && req.query.phone && o.customer.phone === P.normalisePhone(req.query.phone);
    if (!o || !(tokenOk || phoneOk)) return res.status(404).json({ error: 'We couldn’t find an order with those details.' });
    if (o.status === 'awaiting_payment') await stripeCheck(o);
    res.json({ order: publicOrder(o) });
  });

  app.post('/api/contact', limit('contact', 5, 3600e3), (req, res) => {
    const b = req.body || {};
    const m = { at: new Date().toISOString(), name: str(b.name, 80), email: str(b.email, 120), topic: str(b.topic, 60), message: str(b.message, 2000, true) };
    if (b.website) return res.status(400).json({ error: 'Invalid request.' }); // honeypot: bots fill hidden fields
    if (m.name.length < 2 || !P.validEmail(m.email) || m.message.length < 10) return res.status(422).json({ error: 'Please fill in your name, a valid email and a message.' });
    db.messages.unshift(m); db.messages = db.messages.slice(0, 1000); store.save();
    mailer.contact(m, db.settings).catch(() => {});
    res.status(201).json({ ok: true });
  });

  /* ================= admin API ================= */
  const lock = { fails: [], until: 0 }, userFails = new Map();
  app.post('/api/admin/login', limit('login', 8, 15 * 60e3), (req, res) => {
    const now = Date.now(), b = req.body || {};
    const username = String(b.username || process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase().slice(0, 40);
    if (lock.until > now) return res.status(429).json({ error: 'Too many wrong passwords. Staff login is locked for ' + Math.ceil((lock.until - now) / 60000) + ' minutes.' });
    const uf = (userFails.get(username) || []).filter(t => t > now - 15 * 60e3);
    if (uf.length >= (opts.userLockAfter || 10)) return res.status(429).json({ error: 'This account is locked for 15 minutes after too many wrong passwords.' });
    const pw = String(b.password || '').slice(0, 200);
    const user = db.users.find(u => u.username === username);
    const ok = U.verifyPw(pw, user || U.DUMMY) && user && user.active !== false;
    if (!ok) {
      lock.fails = lock.fails.filter(t => t > now - 15 * 60e3).concat(now);
      userFails.set(username, uf.concat(now));
      if (lock.fails.length >= (opts.lockAfter || 20)) { lock.until = now + 15 * 60e3; lock.fails = []; console.warn('Staff login locked after repeated failures'); }
      U.audit(db, store, req, 'login.failed', { username });
      return setTimeout(() => res.status(401).json({ error: 'Incorrect username or password.' }), opts.noRateLimit ? 0 : 400);
    }
    lock.fails = []; userFails.delete(username);
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, { uid: user.id, exp: now + SESSION_MS });
    user.lastLogin = new Date().toISOString(); req.user = user;
    U.audit(db, store, req, 'login', null);
    res.json({ token, user: U.publicUser(user), perms: U.ROLES[user.role].perms });
  });
  app.post('/api/admin/logout', (req, res) => {
    const s = sessions.get(tokenOf(req));
    if (s) { req.user = db.users.find(u => u.id === s.uid); U.audit(db, store, req, 'logout', null); }
    sessions.delete(tokenOf(req)); res.json({ ok: true });
  });
  app.get('/api/admin/me', auth, (req, res) => res.json({ user: U.publicUser(req.user), perms: U.ROLES[req.user.role].perms, roles: Object.fromEntries(Object.entries(U.ROLES).map(([k, v]) => [k, { label: v.label, summary: v.summary }])) }));
  app.post('/api/admin/password', auth, (req, res) => {
    const b = req.body || {};
    if (!U.verifyPw(String(b.current || '').slice(0, 200), req.user)) return res.status(403).json({ error: 'Current password is wrong.' });
    const nx = String(b.next || '');
    if (nx.length < 10 || nx.length > 200) return res.status(422).json({ error: 'New password must be 10 or more characters.' });
    Object.assign(req.user, U.hashPw(nx));
    endSessions(req.user.id, tokenOf(req)); // sign out every other device
    U.audit(db, store, req, 'password.changed', null);
    res.json({ ok: true });
  });

  /* ---------- staff accounts (owner only) ---------- */
  app.get('/api/admin/users', need('users.manage'), (req, res) => res.json({ users: db.users.map(U.publicUser), roles: Object.fromEntries(Object.entries(U.ROLES).map(([k, v]) => [k, { label: v.label, summary: v.summary, perms: v.perms }])) }));
  app.post('/api/admin/users', need('users.manage'), (req, res) => {
    const b = req.body || {}, username = String(b.username || '').trim().toLowerCase(), name = str(b.name, 60), role = String(b.role || '');
    const pw = String(b.password || '');
    if (!U.USERNAME.test(username)) return res.status(422).json({ error: 'Username must be 3\u201330 characters: letters, numbers, dot, dash or underscore.' });
    if (db.users.some(u => u.username === username)) return res.status(409).json({ error: 'That username is already taken.' });
    if (!U.ROLES[role]) return res.status(422).json({ error: 'Choose a valid role.' });
    if (name.length < 2) return res.status(422).json({ error: 'Please enter the person\u2019s name.' });
    if (pw.length < 10 || pw.length > 200) return res.status(422).json({ error: 'Password must be 10 or more characters.' });
    if (db.users.length >= 50) return res.status(422).json({ error: 'Too many staff accounts.' });
    const u = Object.assign({ id: crypto.randomBytes(6).toString('hex'), username, name, role, active: true, createdAt: new Date().toISOString() }, U.hashPw(pw));
    db.users.push(u);
    U.audit(db, store, req, 'user.created', { username, role });
    res.status(201).json({ user: U.publicUser(u) });
  });
  app.patch('/api/admin/users/:id', need('users.manage'), (req, res) => {
    const u = db.users.find(x => x.id === req.params.id); const b = req.body || {};
    if (!u) return res.status(404).json({ error: 'User not found.' });
    const next = { role: b.role !== undefined ? String(b.role) : u.role, active: b.active !== undefined ? b.active === true : u.active !== false };
    if (!U.ROLES[next.role]) return res.status(422).json({ error: 'Choose a valid role.' });
    if (u.id === req.user.id && (next.role !== 'owner' || !next.active)) return res.status(422).json({ error: 'You can\u2019t remove your own owner access. Ask another owner.' });
    if (u.role === 'owner' && u.active !== false && (next.role !== 'owner' || !next.active) && U.activeOwners(db).length <= 1) return res.status(422).json({ error: 'There must always be at least one active owner.' });
    const changes = {};
    if (b.name !== undefined) { const n = str(b.name, 60); if (n.length < 2) return res.status(422).json({ error: 'Please enter the person\u2019s name.' }); u.name = n; changes.name = n; }
    if (next.role !== u.role) changes.role = next.role;
    if (next.active !== (u.active !== false)) changes.active = next.active;
    if (b.password !== undefined) {
      const pw = String(b.password);
      if (pw.length < 10 || pw.length > 200) return res.status(422).json({ error: 'Password must be 10 or more characters.' });
      Object.assign(u, U.hashPw(pw)); changes.password = 'reset';
    }
    u.role = next.role; u.active = next.active;
    if (changes.role || changes.active === false || changes.password) endSessions(u.id); // rights changed: sign them out
    U.audit(db, store, req, 'user.updated', Object.assign({ username: u.username }, changes));
    res.json({ user: U.publicUser(u) });
  });
  app.delete('/api/admin/users/:id', need('users.manage'), (req, res) => {
    const u = db.users.find(x => x.id === req.params.id);
    if (!u) return res.status(404).json({ error: 'User not found.' });
    if (u.id === req.user.id) return res.status(422).json({ error: 'You can\u2019t delete your own account.' });
    if (u.role === 'owner' && u.active !== false && U.activeOwners(db).length <= 1) return res.status(422).json({ error: 'There must always be at least one active owner.' });
    db.users = db.users.filter(x => x.id !== u.id); endSessions(u.id);
    U.audit(db, store, req, 'user.deleted', { username: u.username });
    res.json({ ok: true });
  });
  app.get('/api/admin/audit', need('audit.view'), (req, res) => res.json({ entries: db.audit.slice(0, 1000) }));

  app.get('/api/admin/menu', auth, (req, res) => res.json(db.menu));
  app.get('/api/admin/settings', auth, (req, res) => res.json(db.settings));
  app.get('/api/admin/orders', need('orders.view'), (req, res) => res.json({ orders: db.orders.slice(0, 2000).map(publicOrder) }));
  app.get('/api/admin/messages', need('messages.view'), (req, res) => res.json({ messages: db.messages }));

  const FLOW = { awaiting_payment: ['cancelled'], received: ['accepted', 'rejected', 'cancelled'], accepted: ['preparing', 'cancelled'], preparing: ['ready', 'out_for_delivery', 'cancelled'], ready: ['completed', 'cancelled'], out_for_delivery: ['completed', 'cancelled'], completed: [], cancelled: [], rejected: [] };
  app.patch('/api/admin/orders/:id', need('orders.update'), (req, res) => {
    const o = db.orders.find(x => x.id === req.params.id);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    const st = String((req.body || {}).status || '');
    if (st && st !== o.status) {
      if ((FLOW[o.status] || []).indexOf(st) === -1) return res.status(422).json({ error: 'Can’t move an order from ' + o.status + ' to ' + st + '.' });
      if (st === 'ready' && o.mode !== 'collection') return res.status(422).json({ error: 'Delivery orders go out for delivery.' });
      if (st === 'out_for_delivery' && o.mode !== 'delivery') return res.status(422).json({ error: 'Collection orders are marked ready.' });
      setStatus(o, st);
      if (st === 'cancelled' || st === 'rejected') o.cancelReason = str(req.body.cancelReason, 200) || 'Please call us for details.';
      if (st === 'completed' && o.payment.method === 'cash') o.payment.status = 'paid';
      mailer.statusChanged(o, db.settings).catch(() => {});
      U.audit(db, store, req, 'order.status', { order: o.id, status: st });
    }
    store.save();
    res.json({ order: publicOrder(o) });
  });

  app.put('/api/admin/menu', need('menu.edit'), (req, res) => {
    const m = req.body || {}, errs = validateMenu(m);
    if (errs.length) return res.status(422).json({ error: errs[0], errors: errs });
    db.menu = { categories: m.categories, items: m.items }; store.save();
    U.audit(db, store, req, 'menu.saved', { items: m.items.length });
    res.json(db.menu);
  });
  // Kitchen staff can mark a dish sold out / back in stock without full menu rights
  app.patch('/api/admin/menu/items/:id', need('menu.stock', 'menu.edit'), (req, res) => {
    const it = db.menu.items.find(i => i.id === req.params.id);
    if (!it) return res.status(404).json({ error: 'Dish not found.' });
    if (typeof (req.body || {}).available !== 'boolean') return res.status(422).json({ error: 'available must be true or false.' });
    it.available = req.body.available;
    U.audit(db, store, req, 'menu.stock', { item: it.id, available: it.available });
    res.json({ item: it });
  });
  app.put('/api/admin/settings', need('settings.edit'), (req, res) => {
    const s = req.body || {}, errs = validateSettings(s);
    if (errs.length) return res.status(422).json({ error: errs[0], errors: errs });
    const before = db.settings.ordersPaused;
    db.settings = Object.assign({}, db.settings, pick(s, SETTINGS_KEYS));
    U.audit(db, store, req, before !== db.settings.ordersPaused ? (db.settings.ordersPaused ? 'orders.paused' : 'orders.resumed') : 'settings.saved', null);
    res.json(db.settings);
  });
  app.post('/api/admin/upload', need('menu.edit'), (req, res) => {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String((req.body || {}).dataUrl || ''));
    if (!m) return res.status(422).json({ error: 'Please upload a JPG, PNG or WebP image.' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3 * 1024 * 1024) return res.status(413).json({ error: 'Image is too large (max 3 MB).' });
    const magic = { jpeg: b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF, png: b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), webp: b => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' };
    if (!magic[m[1]](buf)) return res.status(422).json({ error: 'That file is not a real image.' });
    const name = crypto.randomBytes(8).toString('hex') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    fs.writeFileSync(path.join(store.uploads, name), buf);
    res.json({ url: 'uploads/' + name });
  });

  /* ---------- static files ---------- */
  app.use('/uploads', express.static(store.uploads, { maxAge: '30d', immutable: true, dotfiles: 'deny', index: false }));
  app.use(express.static(path.join(__dirname, '..', 'public'), { dotfiles: 'deny', extensions: ['html'], setHeaders: (res, p) => { if (/\.(js|css|html)$/.test(p)) res.set('Cache-Control', 'no-cache'); } }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'public', 'index.html')));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
    console.error(err); res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });

  /* ---------- housekeeping: expire unpaid card orders ---------- */
  setInterval(() => {
    const cutoff = Date.now() - 45 * 60e3; let changed = false;
    db.orders.forEach(o => { if (o.status === 'awaiting_payment' && new Date(o.createdAt).getTime() < cutoff) { setStatus(o, 'cancelled'); o.cancelReason = 'Payment was not completed.'; changed = true; } });
    if (changed) store.save();
  }, 5 * 60e3).unref();

  app.locals.db = db; app.locals.store = store; app.locals.markPaid = markPaid;
  return app;
}

/* ---------- validation ---------- */
const SETTINGS_KEYS = ['legalName', 'companyNumber', 'vatNumber', 'fhrsRating', 'fhrsUrl', 'name', 'tagline', 'phone', 'email', 'addressLine', 'city', 'postcode', 'halal', 'ordersPaused', 'pauseMessage', 'collectionMins', 'deliveryMins', 'collectionMinOrder', 'serviceFee', 'acceptCash', 'acceptCard', 'hours', 'zones', 'autoOffer', 'promos', 'announcement', 'social'];
function pick(o, keys) { const r = {}; keys.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
const isMoney = v => typeof v === 'number' && isFinite(v) && v >= 0 && v < 10000;
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function validateSettings(s) {
  const e = [];
  if (s.serviceFee !== undefined && Number(s.serviceFee) !== 0) e.push('A compulsory service fee must be included in menu prices (DMCC Act 2024), so it must be 0.');
  if (s.fhrsRating !== undefined && ['', '0', '1', '2', '3', '4', '5', 'Awaiting inspection'].indexOf(s.fhrsRating) === -1) e.push('Invalid food hygiene rating.');
  if (s.fhrsUrl && !/^https:\/\/ratings\.food\.gov\.uk\/[^\s"'<>]*$/.test(s.fhrsUrl)) e.push('The hygiene rating link must be on ratings.food.gov.uk.');
  const lens = { legalName: 120, companyNumber: 12, vatNumber: 20, fhrsUrl: 200, name: 60, tagline: 140, phone: 30, email: 120, addressLine: 120, city: 60, postcode: 10, pauseMessage: 200, announcement: 200 };
  Object.keys(lens).forEach(k => { if (!okStr(s[k], lens[k])) e.push(k + ' is too long.'); });
  ['halal', 'ordersPaused', 'acceptCash', 'acceptCard'].forEach(k => { if (s[k] !== undefined && typeof s[k] !== 'boolean') e.push(k + ' must be true or false.'); });
  if (Array.isArray(s.zones) && s.zones.length > 20) e.push('Too many zones.');
  if (Array.isArray(s.promos) && s.promos.length > 50) e.push('Too many promo codes.');
  if (Array.isArray(s.zones)) s.zones.forEach(z => { if (z && (!ID.test(String(z.id)) || !okStr(z.name, 80) || (Array.isArray(z.districts) && z.districts.some(d => !/^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(d))))) e.push('Invalid zone details.'); });
  if (Array.isArray(s.promos)) s.promos.forEach(p => { if (p && !okStr(p.label, 80)) e.push('Promo label too long.'); });
  if (s.autoOffer !== undefined && (!s.autoOffer || typeof s.autoOffer !== 'object' || !isMoney(Number(s.autoOffer.percent)) || Number(s.autoOffer.percent) > 90 || !okStr(s.autoOffer.label, 80))) e.push('Invalid automatic offer.');
  if (s.phone !== undefined && !P.normalisePhone(s.phone)) e.push('Invalid phone number.');
  if (s.email !== undefined && !P.validEmail(s.email)) e.push('Invalid email address.');
  ['collectionMins', 'deliveryMins', 'collectionMinOrder', 'serviceFee'].forEach(k => { if (s[k] !== undefined && !isMoney(s[k])) e.push(k + ' must be a positive number.'); });
  if (s.hours !== undefined) {
    if (typeof s.hours !== 'object') e.push('Invalid opening hours.');
    else P.DAYS.forEach(d => { const w = s.hours[d]; if (!Array.isArray(w) || w.length > 3) e.push('Missing or invalid hours for ' + d + '.'); else w.forEach(x => { if (!isTime(x.open) || !isTime(x.close)) e.push('Invalid time on ' + d + '.'); }); });
  }
  if (s.zones !== undefined) {
    if (!Array.isArray(s.zones)) e.push('Invalid zones.');
    else s.zones.forEach(z => { if (!z || !z.id || !Array.isArray(z.districts) || !isMoney(z.fee) || !isMoney(z.minOrder)) e.push('Invalid delivery zone ' + (z && z.name) + '.'); });
  }
  if (s.promos !== undefined) {
    if (!Array.isArray(s.promos)) e.push('Invalid promo codes.');
    else s.promos.forEach(p => { if (!/^[A-Z0-9]{3,20}$/.test(String(p.code)) || ['percent', 'fixed'].indexOf(p.type) === -1 || !isMoney(p.value) || (p.type === 'percent' && p.value > 90)) e.push('Invalid promo code ' + p.code + '.'); });
  }
  return e;
}
const ID = /^[a-z0-9][a-z0-9_-]{0,59}$/i;
const okStr = (v, max) => v === undefined || v === null || (typeof v === 'string' && v.length <= max);
const TAGS = ['popular', 'signature', 'new', 'veg', 'halal', 'sharing', 'value'];
const ALLERGEN_IDS = SEED.ALLERGENS.map(a => a.id);
function validateMenu(m) {
  const e = [];
  if (!Array.isArray(m.categories) || !Array.isArray(m.items)) return ['Menu must have categories and items.'];
  if (m.categories.length > 60 || m.items.length > 600) return ['Menu is too large.'];
  m.categories.forEach(c => { if (c && (!ID.test(String(c.id)) || !okStr(c.name, 60) || !okStr(c.blurb, 200))) e.push('Invalid category ' + (c && c.name)); });
  m.items.forEach(i => {
    if (!i) return;
    if (!ID.test(String(i.id))) e.push('Invalid dish id.');
    if (!okStr(i.name, 80) || !okStr(i.desc, 300) || !okStr(i.art, 20) || !okStr(i.hue, 20)) e.push((i.name || 'A dish') + ' has text that is too long.');
    if (i.art && !/^[a-z0-9]+$/.test(i.art)) e.push(i.name + ' has an invalid illustration.');
    if (i.hue && !/^[a-z0-9]+$/.test(i.hue)) e.push(i.name + ' has an invalid colour.');
    if (i.tags && (!Array.isArray(i.tags) || i.tags.some(t => TAGS.indexOf(t) === -1))) e.push(i.name + ' has an invalid label.');
    if (i.allergens && (!Array.isArray(i.allergens) || i.allergens.some(a => ALLERGEN_IDS.indexOf(a) === -1))) e.push(i.name + ' has an invalid allergen.');
    if (i.spice !== undefined && [0, 1, 2, 3].indexOf(i.spice) === -1) e.push(i.name + ' has an invalid spice level.');
    if (i.options && (!Array.isArray(i.options) || i.options.length > 12)) e.push(i.name + ' has too many option groups.');
    (Array.isArray(i.options) ? i.options : []).forEach(g => { if (!g || !ID.test(String(g.id)) || !okStr(g.name, 60) || !Array.isArray(g.choices) || g.choices.length > 40) e.push(i.name + ': invalid option group.'); else g.choices.forEach(c => { if (!c || !ID.test(String(c.id)) || !okStr(c.name, 60)) e.push(i.name + ': invalid choice.'); }); });
  });
  if (e.length) return e;
  const catIds = new Set(), itemIds = new Set();
  m.categories.forEach(c => { if (!c || !c.id || !c.name) e.push('Every category needs an id and name.'); if (catIds.has(c.id)) e.push('Duplicate category ' + c.id); catIds.add(c.id); });
  m.items.forEach(i => {
    if (!i || !i.id || !i.name) { e.push('Every dish needs an id and name.'); return; }
    if (itemIds.has(i.id)) e.push('Duplicate dish id ' + i.id); itemIds.add(i.id);
    if (!catIds.has(i.cat)) e.push(i.name + ' is in an unknown category.');
    if (!isMoney(i.price)) e.push(i.name + ' has an invalid price.');
    if (i.image && !/^(uploads\/[a-f0-9]+\.(jpg|png|webp)|data:image\/(jpeg|png|webp);base64,)/.test(i.image)) e.push(i.name + ' has an invalid image.');
    (i.options || []).forEach(g => { if (!g.id || !g.name || ['single', 'multi'].indexOf(g.type) === -1 || !Array.isArray(g.choices)) e.push(i.name + ': invalid option group.'); else g.choices.forEach(c => { if (!c.id || !c.name || !isMoney(c.price)) e.push(i.name + ': invalid choice in ' + g.name + '.'); }); });
  });
  return e;
}

/* ---------- passwords (scrypt) ---------- */

module.exports = { createApp, validateMenu, validateSettings };

if (require.main === module) {
  const app = createApp();
  const server = app.listen(PORT, () => {
    console.log('SpiceHaven running on ' + PUBLIC_URL + '  (staff: ' + PUBLIC_URL + '/admin.html)');
    console.log('Card payments: ' + (STRIPE_KEY ? 'ON' : 'OFF (set STRIPE_SECRET_KEY)') + ' · Email: ' + (mailer.enabled() ? 'ON' : 'OFF (set SMTP_*)'));
  });
  // Graceful stop (docker stop / Ctrl+C): finish requests, write data to disk, then exit
  const stop = sig => {
    console.log(sig + ' received, saving data and shutting down…');
    server.close(() => { app.locals.store.close(); process.exit(0); });
    setTimeout(() => { app.locals.store.close(); process.exit(0); }, 8000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}
