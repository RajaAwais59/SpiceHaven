'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { createApp } = require('../server/server.js');

let server, base, app, dir;
const ALWAYS_OPEN = { mon: [{ open: '00:00', close: '00:00' }], tue: [{ open: '00:00', close: '00:00' }], wed: [{ open: '00:00', close: '00:00' }], thu: [{ open: '00:00', close: '00:00' }], fri: [{ open: '00:00', close: '00:00' }], sat: [{ open: '00:00', close: '00:00' }], sun: [{ open: '00:00', close: '00:00' }] };

async function call(method, p, body, token) {
  const r = await fetch(base + p, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { /* not json */ }
  return { status: r.status, body: j, headers: r.headers };
}
const wings = n => ({ itemId: 'wings-peri', qty: n, choices: { qty: ['6'], sauce: ['hot'] } });
const goodOrder = (extra) => Object.assign({
  lines: [wings(3)], mode: 'delivery', postcode: 'nn2 6bu', slot: 'ASAP', payment: 'cash',
  customer: { name: 'Test Customer', phone: '07700 900123', email: 'test@example.com' },
  address: { line1: '1 Test Street', town: 'Northampton' }
}, extra || {});

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-'));
  app = createApp({ dataDir: dir, adminPassword: 'correct horse', noRateLimit: true, fakeStripe: o => ({ id: 'cs_test_' + o.id, url: 'https://checkout.stripe.test/' + o.id }) });
  app.locals.db.settings.hours = ALWAYS_OPEN;
  app.locals.db.settings.autoOffer.active = false;
  await new Promise(r => { server = app.listen(0, r); });
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => { server.close(); app.locals.store.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('health, menu, settings and security headers', async () => {
  const h = await call('GET', '/api/health');
  assert.equal(h.body.app, 'spicehaven'); assert.equal(h.body.payments.card, true);
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(h.headers.get('content-security-policy'));
  assert.equal(h.headers.get('x-powered-by'), null);
  assert.ok((await call('GET', '/api/menu')).body.items.length > 30);
  assert.equal((await call('GET', '/api/settings')).body.phone, '+44 7492 600348');
  const page = await fetch(base + '/'); assert.equal(page.status, 200); assert.match(await page.text(), /SpiceHaven/);
  assert.equal((await call('GET', '/api/nope')).status, 404);
});

test('quote endpoint mirrors shared pricing', async () => {
  const q = await call('POST', '/api/quote', { lines: [wings(3)], mode: 'delivery', postcode: 'NN2 6BU' });
  assert.equal(q.body.total, 19.96);
});

test('order validation rejects bad input', async () => {
  let r = await call('POST', '/api/orders', goodOrder({ customer: { name: 'A', phone: '123', email: 'x' } }));
  assert.equal(r.status, 422); assert.ok(r.body.errors.length >= 3);
  r = await call('POST', '/api/orders', goodOrder({ address: { line1: '' } }));
  assert.equal(r.status, 422);
  r = await call('POST', '/api/orders', goodOrder({ postcode: 'MK1 1AA' }));
  assert.equal(r.status, 422); assert.match(r.body.error, /deliver/);
  r = await call('POST', '/api/orders', goodOrder({ lines: [wings(1)] }));
  assert.match(r.body.error, /Minimum order/);
  r = await call('POST', '/api/orders', goodOrder({ slot: '2020-01-01T12:00' }));
  assert.match(r.body.errors.join(' '), /time slot/);
  r = await call('POST', '/api/orders', goodOrder({ lines: [{ itemId: 'wings-peri', qty: 3, choices: { qty: ['6'] } }] }));
  assert.match(r.body.error, /flavour/);
  r = await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.equal(r.status, 400);
});

test('server ignores client prices and detects stale totals', async () => {
  const tampered = goodOrder({ lines: [Object.assign(wings(3), { price: 0.01, total: 0.01 })], total: 0.01 });
  let r = await call('POST', '/api/orders', tampered);
  assert.equal(r.status, 201); assert.equal(r.body.order.total, 19.96);
  r = await call('POST', '/api/orders', goodOrder({ clientTotal: 1.00 }));
  assert.equal(r.status, 409); assert.match(r.body.error, /changed/);
});

let order, token, adminToken;
test('place a cash order, then track it by token and by phone', async () => {
  const r = await call('POST', '/api/orders', goodOrder({ clientTotal: 19.96, promoCode: 'nothing' }));
  assert.equal(r.status, 201);
  order = r.body.order; token = r.body.token;
  assert.match(order.id, /^SH-[A-Z2-9]{6}$/); assert.equal(order.status, 'received');
  assert.equal(order.address.postcode, 'NN2 6BU'); assert.equal(order.customer.phone, '07700900123');
  assert.equal(order.token, undefined, 'token never echoed inside order');
  assert.equal((await call('GET', '/api/orders/' + order.id + '?token=' + token)).status, 200);
  assert.equal((await call('GET', '/api/orders/' + order.id.toLowerCase() + '?phone=07700900123')).status, 200);
  assert.equal((await call('GET', '/api/orders/' + order.id + '?phone=07700900999')).status, 404);
  assert.equal((await call('GET', '/api/orders/' + order.id + '?token=wrong')).status, 404);
});

test('WELCOME10 refused for a returning phone number', async () => {
  const r = await call('POST', '/api/quote', { lines: [wings(3)], mode: 'collection', promoCode: 'WELCOME10', phone: '07700900123' });
  assert.equal(r.body.promo.ok, false);
  const r2 = await call('POST', '/api/quote', { lines: [wings(3)], mode: 'collection', promoCode: 'WELCOME10', phone: '07700900555' });
  assert.equal(r2.body.promo.ok, true);
});

test('admin auth', async () => {
  assert.equal((await call('GET', '/api/admin/orders')).status, 401);
  assert.equal((await call('POST', '/api/admin/login', { password: 'wrong' })).status, 401);
  const r = await call('POST', '/api/admin/login', { password: 'correct horse' });
  assert.equal(r.status, 200); adminToken = r.body.token;
  const o = await call('GET', '/api/admin/orders', null, adminToken);
  assert.ok(o.body.orders.some(x => x.id === order.id));
  assert.ok(o.body.orders.every(x => x.token === undefined));
});

test('order status workflow enforces valid transitions', async () => {
  const p = (st) => call('PATCH', '/api/admin/orders/' + order.id, { status: st }, adminToken);
  assert.equal((await p('completed')).status, 422, 'cannot skip to completed');
  assert.equal((await p('accepted')).status, 200);
  assert.equal((await p('preparing')).status, 200);
  assert.equal((await p('ready')).status, 422, 'delivery orders cannot be "ready to collect"');
  assert.equal((await p('out_for_delivery')).status, 200);
  const done = await p('completed');
  assert.equal(done.body.order.payment.status, 'paid', 'cash marked paid on completion');
  assert.deepEqual(done.body.order.history.map(h => h.status), ['received', 'accepted', 'preparing', 'out_for_delivery', 'completed']);
  assert.equal((await p('cancelled')).status, 422, 'completed is final');
});

test('card order: awaiting payment until Stripe confirms', async () => {
  const r = await call('POST', '/api/orders', goodOrder({ payment: 'card' }));
  assert.equal(r.status, 201); assert.equal(r.body.order.status, 'awaiting_payment');
  assert.match(r.body.redirect, /checkout\.stripe\.test/);
  const o = app.locals.db.orders.find(x => x.id === r.body.order.id);
  app.locals.markPaid(o, 'pi_123');
  const t = await call('GET', '/api/orders/' + o.id + '?token=' + r.body.token);
  assert.equal(t.body.order.status, 'received'); assert.equal(t.body.order.payment.status, 'paid');
});

test('stripe webhook rejects unsigned requests', async () => {
  const r = await fetch(base + '/api/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(r.status, 400);
});

test('menu & settings updates are validated', async () => {
  const m = (await call('GET', '/api/admin/menu', null, adminToken)).body;
  m.items[0].price = -5;
  assert.equal((await call('PUT', '/api/admin/menu', m, adminToken)).status, 422);
  m.items[0].price = 12.49; m.items[0].available = false;
  assert.equal((await call('PUT', '/api/admin/menu', m, adminToken)).status, 200);
  const q = await call('POST', '/api/orders', goodOrder({ lines: [{ itemId: m.items[0].id, qty: 2, choices: { sauce: ['hot'], drink: ['coke'] } }] }));
  assert.match(q.body.error, /sold out/);
  assert.equal((await call('PUT', '/api/admin/menu', { categories: 'x' }, adminToken)).status, 422);
  const s = (await call('GET', '/api/admin/settings', null, adminToken)).body;
  assert.equal((await call('PUT', '/api/admin/settings', Object.assign({}, s, { phone: 'nope' }), adminToken)).status, 422);
  assert.equal((await call('PUT', '/api/admin/settings', Object.assign({}, s, { promos: [{ code: 'x', type: 'percent', value: 5 }] }), adminToken)).status, 422);
  assert.equal((await call('PUT', '/api/admin/settings', Object.assign({}, s, { ordersPaused: true, admin: { hash: 'x' }, users: [] }), adminToken)).status, 200);
  assert.ok(app.locals.db.admin === undefined && app.locals.db.users.length === 1 && app.locals.db.users[0].hash !== 'x', 'non-whitelisted keys ignored');
  const r = await call('POST', '/api/orders', goodOrder());
  assert.equal(r.status, 422); assert.match(r.body.error, /break|paused/i);
  await call('PUT', '/api/admin/settings', Object.assign({}, s, { ordersPaused: false }), adminToken);
});

test('image upload & contact form', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const u = await call('POST', '/api/admin/upload', { dataUrl: png }, adminToken);
  assert.equal(u.status, 200);
  assert.equal((await fetch(base + '/' + u.body.url)).status, 200);
  assert.equal((await call('POST', '/api/admin/upload', { dataUrl: 'data:text/html;base64,PGgxPg==' }, adminToken)).status, 422);
  assert.equal((await call('POST', '/api/contact', { name: 'A', email: 'bad', message: 'x' })).status, 422);
  assert.equal((await call('POST', '/api/contact', { name: 'Awais', email: 'a@b.co', topic: 'General', message: 'Hello there, testing' })).status, 201);
  assert.equal((await call('GET', '/api/admin/messages', null, adminToken)).body.messages.length, 1);
});

test('data persisted to disk', async () => {
  app.locals.store.writeNow();
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.ok(saved.orders.length >= 3);
  assert.ok(saved.users[0].hash && !JSON.stringify(saved).includes('correct horse'), 'password stored hashed');
});
