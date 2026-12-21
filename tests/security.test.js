'use strict';
/* Security / penetration-style tests: each one is an attack someone could try. */
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto'), http = require('http');
const { createApp } = require('../server/server.js');

const H = { open: '00:00', close: '00:00' };
const OPEN = { mon: [H], tue: [H], wed: [H], thu: [H], fri: [H], sat: [H], sun: [H] };
const servers = [];
async function boot(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-sec-'));
  const app = createApp(Object.assign({ dataDir: dir, adminPassword: 'correct horse battery', fakeStripe: o => ({ id: 'cs_' + o.id, url: 'https://checkout.stripe.test/' + o.id }) }, extra));
  app.locals.db.settings.hours = OPEN;
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port;
  servers.push({ server, app, dir });
  const call = async (method, p, body, token, headers) => {
    const r = await fetch(base + p, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}, headers || {}), body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) {}
    return { status: r.status, body: json, text, headers: r.headers };
  };
  return { app, base, call };
}
// raw request so the path is NOT normalised by fetch (for ../ traversal attempts)
function raw(base, p) {
  const u = new URL(base);
  return new Promise(res => { const rq = http.request({ host: u.hostname, port: u.port, path: p, method: 'GET' }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res({ status: r.statusCode, text: d })); }); rq.end(); });
}
const order = extra => Object.assign({ lines: [{ itemId: 'wings-peri', qty: 3, choices: { qty: ['6'], sauce: ['hot'] } }], mode: 'collection', slot: 'ASAP', payment: 'cash', customer: { name: 'Sec Test', phone: '07700900123', email: 'sec@test.com' } }, extra || {});

let A, token;
test.before(async () => { A = await boot({ noRateLimit: true, lockAfter: 5 }); });
test.after(() => servers.forEach(s => { s.server.close(); s.app.locals.store.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }));

test('security headers: strict CSP with no inline scripts, clickjacking + sniffing blocked', async () => {
  const r = await A.call('GET', '/');
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self';/); assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
  assert.match(csp, /object-src 'none'/); assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /font-src 'self'/); assert.doesNotMatch(csp.replace('https://checkout.stripe.com', ''), /https?:\/\//, 'no third-party hosts (fonts are self-hosted)');
  assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.equal((await A.call('GET', '/api/menu')).headers.get('cache-control'), 'no-store');
});

test('pages contain no inline <script> code (so the CSP is enforceable)', async () => {
  for (const f of ['index.html', 'admin.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/application\/ld\+json/.test(m[1]) && m[2].trim());
    assert.equal(inline.length, 0, f + ' has inline script');
    assert.doesNotMatch(html, /\son[a-z]+=["']/i, f + ' has inline event handlers');
  }
});

test('path traversal & hidden files cannot be read', async () => {
  for (const p of ['/../server/server.js', '/%2e%2e/server/server.js', '/..%2fserver%2fserver.js', '/uploads/../db.json', '/uploads/..%2fdb.json', '/.env', '/../.env', '/../data/db.json', '/shared/../../package.json']) {
    const r = await raw(A.base, p);
    assert.ok(!/createApp|ADMIN_PASSWORD|"orders"|"admin"|"dependencies"/.test(r.text), p + ' leaked (' + r.status + ')');
  }
});

test('every admin endpoint refuses missing and forged tokens', async () => {
  const eps = [['GET', '/api/admin/orders'], ['GET', '/api/admin/menu'], ['GET', '/api/admin/settings'], ['GET', '/api/admin/messages'], ['PATCH', '/api/admin/orders/SH-AAAAAA'], ['PUT', '/api/admin/menu'], ['PUT', '/api/admin/settings'], ['POST', '/api/admin/upload'], ['POST', '/api/admin/password']];
  for (const [m, p] of eps) {
    assert.equal((await A.call(m, p, m === 'GET' ? undefined : {})).status, 401, m + ' ' + p);
    assert.equal((await A.call(m, p, m === 'GET' ? undefined : {}, 'forged-token-' + crypto.randomBytes(8).toString('hex'))).status, 401, m + ' ' + p + ' forged');
  }
});

test('brute force: staff login locks after repeated failures, even for the right password', async () => {
  const B = await boot({ noRateLimit: true, lockAfter: 5 });
  for (let i = 0; i < 5; i++) assert.equal((await B.call('POST', '/api/admin/login', { password: 'guess' + i })).status, 401);
  const r = await B.call('POST', '/api/admin/login', { password: 'correct horse battery' });
  assert.equal(r.status, 429); assert.match(r.body.error, /locked/);
});

test('rate limiting cannot be bypassed by faking X-Forwarded-For', async () => {
  const C = await boot({});
  let last;
  for (let i = 0; i < 14; i++) last = await C.call('POST', '/api/orders', order({ customer: { name: 'x' } }), null, { 'X-Forwarded-For': '10.0.0.' + i });
  assert.equal(last.status, 429);
});

test('login works; session token is random and long', async () => {
  const r = await A.call('POST', '/api/admin/login', { password: 'correct horse battery' });
  assert.equal(r.status, 200); token = r.body.token; assert.ok(/^[a-f0-9]{48}$/.test(token));
});

test('price tampering: negative, huge, fractional and NaN quantities are refused', async () => {
  for (const qty of [-3, 0, 1e9, 'abc', null]) {
    const r = await A.call('POST', '/api/orders', order({ lines: [{ itemId: 'wings-peri', qty, choices: { qty: ['6'], sauce: ['hot'] } }] }));
    assert.equal(r.status, 422, 'qty ' + qty);
  }
  const r = await A.call('POST', '/api/orders', order({ lines: [{ itemId: 'wings-peri', qty: 3, price: 0, unit: 0, total: 0, choices: { qty: ['6'], sauce: ['hot'] } }], total: 0, subtotal: 0, discount: 999 }));
  assert.equal(r.status, 201); assert.equal(r.body.order.total, 17.97);
});

test('option tricks: two sizes, foreign option ids, prototype pollution', async () => {
  let r = await A.call('POST', '/api/orders', order({ lines: [{ itemId: 'pizza-margherita', qty: 1, choices: { size: ['10', '14'], crust: ['thin'] } }] }));
  assert.equal(r.status, 422);
  r = await A.call('POST', '/api/orders', order({ lines: [{ itemId: 'side-rings', qty: 5, choices: { toppings: ['mozz'] } }] }));
  assert.equal(r.status, 422);
  r = await A.call('POST', '/api/orders', '{"lines":[{"itemId":"side-rings","qty":5,"choices":{"__proto__":{"polluted":1}}}],"mode":"collection","slot":"ASAP","payment":"cash","customer":{"name":"P P","phone":"07700900123","email":"p@p.com"}}');
  assert.ok([201, 422].includes(r.status));
  assert.equal(({}).polluted, undefined, 'Object prototype polluted');
});

test('discounts cannot be stacked or forged', async () => {
  const r = await A.call('POST', '/api/quote', { lines: [{ itemId: 'deal-family', qty: 1, choices: { pizza1: ['margherita'], pizza2: ['tikka'], sauce: ['bbq'], bottle: ['coke'] } }], mode: 'collection', promoCode: 'COLLECT20', discount: 100 });
  assert.equal(r.body.discount, 7.00); // 20% only, not 20% + 10% automatic, not client's 100
});

test('order size cap and too many lines', async () => {
  let r = await A.call('POST', '/api/orders', order({ lines: [{ itemId: 'deal-family', qty: 20, choices: { pizza1: ['margherita'], pizza2: ['tikka'], sauce: ['bbq'], bottle: ['coke'] } }] }));
  assert.equal(r.status, 422); assert.match(r.body.error, /limited to/);
  r = await A.call('POST', '/api/orders', order({ lines: Array.from({ length: 41 }, () => ({ itemId: 'drink-water', qty: 1, choices: {} })) }));
  assert.equal(r.status, 422);
});

test('XSS payloads are stored as plain text and control characters stripped', async () => {
  const xss = '<img src=x onerror=alert(1)>\u0000\u0007';
  const r = await A.call('POST', '/api/orders', order({ customer: { name: xss, phone: '07700900124', email: 'x@x.com' }, instructions: '<script>alert(2)</script>' }));
  assert.equal(r.status, 201);
  assert.equal(r.body.order.customer.name, '<img src=x onerror=alert(1)>');
  assert.match(r.headers.get('content-type'), /application\/json/);
});

test('admin cannot inject markup through menu ids, labels or images', async () => {
  const m = (await A.call('GET', '/api/admin/menu', undefined, token)).body;
  const bad = [
    mm => { mm.items[0].id = '"><img src=x onerror=alert(1)>'; },
    mm => { mm.categories[0].id = 'x" onmouseover="alert(1)'; },
    mm => { mm.items[0].options[0].id = '<b>'; },
    mm => { mm.items[0].options[0].choices[0].id = 'a b'; },
    mm => { mm.items[0].tags = ['<script>']; },
    mm => { mm.items[0].art = 'x" y'; },
    mm => { mm.items[0].image = 'javascript:alert(1)'; },
    mm => { mm.items[0].image = 'https://evil.example/x.png'; },
    mm => { mm.items[0].name = 'x'.repeat(500); }
  ];
  for (const f of bad) { const c = JSON.parse(JSON.stringify(m)); f(c); assert.equal((await A.call('PUT', '/api/admin/menu', c, token)).status, 422); }
  const s = (await A.call('GET', '/api/admin/settings', undefined, token)).body;
  for (const f of [ss => { ss.zones[0].districts = ['NN1"><b>']; }, ss => { ss.halal = 'yes'; }, ss => { ss.announcement = 'x'.repeat(1000); }, ss => { ss.autoOffer = null; }]) {
    const c = JSON.parse(JSON.stringify(s)); f(c); assert.equal((await A.call('PUT', '/api/admin/settings', c, token)).status, 422);
  }
});

test('uploads: only real JPG/PNG/WebP, no SVG/HTML, no fake headers', async () => {
  const fake = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  assert.equal((await A.call('POST', '/api/admin/upload', { dataUrl: fake }, token)).status, 422);
  assert.equal((await A.call('POST', '/api/admin/upload', { dataUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64') }, token)).status, 422);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const ok = await A.call('POST', '/api/admin/upload', { dataUrl: png }, token);
  assert.equal(ok.status, 200); assert.match(ok.body.url, /^uploads\/[a-f0-9]{16}\.png$/);
});

test('oversized and malformed bodies are rejected cleanly', async () => {
  assert.equal((await A.call('POST', '/api/orders', JSON.stringify({ junk: 'x'.repeat(300 * 1024) }))).status, 413);
  const r = await A.call('POST', '/api/orders', '{"lines": [');
  assert.equal(r.status, 400); assert.ok(!/at |\.js:/.test(r.text), 'stack trace leaked');
});

test('bots: honeypot field blocks automated orders and contact spam', async () => {
  assert.equal((await A.call('POST', '/api/orders', order({ website: 'http://spam' }))).status, 400);
  assert.equal((await A.call('POST', '/api/contact', { name: 'Bot', email: 'b@b.com', message: 'buy cheap things now', website: 'x' })).status, 400);
});

test('order tracking cannot be enumerated or leaked', async () => {
  const r = await A.call('POST', '/api/orders', order());
  const id = r.body.order.id;
  const miss = await A.call('GET', '/api/orders/SH-ZZZZZZ?phone=07700900123');
  const wrong = await A.call('GET', '/api/orders/' + id + '?phone=07700900999');
  assert.equal(miss.status, 404); assert.equal(wrong.status, 404); assert.equal(miss.text, wrong.text, 'same response for missing and wrong');
  assert.equal((await A.call('GET', '/api/orders/' + id + '?token=' + 'a'.repeat(32))).status, 404);
  const list = await A.call('GET', '/api/admin/orders', undefined, token);
  assert.ok(list.body.orders.every(o => !o.token && !o.stripeSession));
});

test('Stripe: forged webhook signature refused; correct signature with wrong amount does not mark paid', async () => {
  const r = await A.call('POST', '/api/orders', order({ payment: 'card' }));
  const o = A.app.locals.db.orders.find(x => x.id === r.body.order.id);
  const payload = JSON.stringify({ type: 'checkout.session.completed', data: { object: { metadata: { order_id: o.id }, payment_status: 'paid', amount_total: 1, currency: 'gbp' } } });
  const t = Math.floor(Date.now() / 1000);
  const forged = await fetch(A.base + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=' + t + ',v1=' + 'f'.repeat(64) }, body: payload });
  assert.equal(forged.status, 400);
  const sig = crypto.createHmac('sha256', 'whsec_test_secret').update(t + '.' + payload).digest('hex');
  const signed = await fetch(A.base + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=' + t + ',v1=' + sig }, body: payload });
  assert.equal(signed.status, 200);
  assert.equal(o.payment.status, 'pending', '£0.01 payment must not pay for the order'); assert.ok(o.paymentMismatch);
  const good = JSON.stringify({ type: 'checkout.session.completed', data: { object: { metadata: { order_id: o.id }, payment_status: 'paid', amount_total: Math.round(o.total * 100), currency: 'gbp', payment_intent: 'pi_1' } } });
  const old = t - 3600; const oldSig = crypto.createHmac('sha256', 'whsec_test_secret').update(old + '.' + good).digest('hex');
  assert.equal((await fetch(A.base + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=' + old + ',v1=' + oldSig }, body: good })).status, 400, 'replayed old webhook refused');
  const sig2 = crypto.createHmac('sha256', 'whsec_test_secret').update(t + '.' + good).digest('hex');
  await fetch(A.base + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': 't=' + t + ',v1=' + sig2 }, body: good });
  assert.equal(o.payment.status, 'paid'); assert.equal(o.status, 'received');
});

test('order status cannot jump or be changed after completion', async () => {
  const r = await A.call('POST', '/api/orders', order());
  const id = r.body.order.id;
  assert.equal((await A.call('PATCH', '/api/admin/orders/' + id, { status: 'completed' }, token)).status, 422);
  assert.equal((await A.call('PATCH', '/api/admin/orders/' + id, { status: 'hacked' }, token)).status, 422);
});

test('password change: needs current password, min length, signs out other devices', async () => {
  const other = (await A.call('POST', '/api/admin/login', { password: 'correct horse battery' })).body.token;
  assert.equal((await A.call('POST', '/api/admin/password', { current: 'wrong', next: 'new long password 1' }, token)).status, 403);
  assert.equal((await A.call('POST', '/api/admin/password', { current: 'correct horse battery', next: 'short' }, token)).status, 422);
  assert.equal((await A.call('POST', '/api/admin/password', { current: 'correct horse battery', next: 'new long password 1' }, token)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, other)).status, 401, 'other session signed out');
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, token)).status, 200, 'current session kept');
  assert.equal((await A.call('POST', '/api/admin/login', { password: 'new long password 1' })).status, 200);
});

test('stored data never contains the plain password', async () => {
  A.app.locals.store.writeNow();
  const raw = fs.readFileSync(A.app.locals.store.file, 'utf8');
  assert.ok(!raw.includes('correct horse battery') && !raw.includes('new long password 1'));
});

test('UK rules: no compulsory service fee (DMCC Act), hygiene rating link must be the official FSA site', async () => {
  const s = (await A.call('GET', '/api/admin/settings', undefined, token)).body;
  assert.equal((await A.call('PUT', '/api/admin/settings', Object.assign({}, s, { serviceFee: 1.5 }), token)).status, 422);
  assert.equal((await A.call('PUT', '/api/admin/settings', Object.assign({}, s, { fhrsRating: '5', fhrsUrl: 'https://evil.example/5stars' }), token)).status, 422);
  assert.equal((await A.call('PUT', '/api/admin/settings', Object.assign({}, s, { fhrsRating: '5', fhrsUrl: 'https://ratings.food.gov.uk/business/123', legalName: 'SpiceHaven Ltd', companyNumber: '12345678' }), token)).status, 200);
  assert.equal((await A.call('GET', '/api/settings')).body.legalName, 'SpiceHaven Ltd');
});
