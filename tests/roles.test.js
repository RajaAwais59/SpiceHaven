'use strict';
/* Access & rights: staff accounts, roles, permissions, account safety and the activity log. */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os'), fs = require('fs'), path = require('path');
const { createApp } = require('../server/server.js');
const U = require('../server/users.js');

const H = { open: '00:00', close: '00:00' };
const OPEN = { mon: [H], tue: [H], wed: [H], thu: [H], fri: [H], sat: [H], sun: [H] };
const boots = [];
async function boot(extra, seedDb) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-roles-'));
  if (seedDb) fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(seedDb));
  const app = createApp(Object.assign({ dataDir: dir, noRateLimit: true }, extra));
  app.locals.db.settings.hours = OPEN;
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  boots.push({ server, app, dir });
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch (e) {}
    return { status: r.status, body: json };
  };
  const login = async (username, password) => (await call('POST', '/api/admin/login', { username, password })).body.token;
  return { app, call, login };
}
test.after(() => boots.forEach(b => { b.server.close(); b.app.locals.store.close(); fs.rmSync(b.dir, { recursive: true, force: true }); }));

let A, owner, manager, staff, ids = {};
test.before(async () => {
  A = await boot({ adminPassword: 'owner password 1', userLockAfter: 3 });
  owner = await A.login('admin', 'owner password 1');
});

test('first start creates exactly one owner; /me reports role and permissions', async () => {
  assert.equal(A.app.locals.db.users.length, 1);
  const me = await A.call('GET', '/api/admin/me', undefined, owner);
  assert.equal(me.body.user.role, 'owner'); assert.equal(me.body.user.username, 'admin');
  assert.ok(me.body.perms.includes('users.manage'));
  assert.equal(me.body.user.hash, undefined, 'no password hash leaked');
});

test('owner creates staff accounts; bad input refused', async () => {
  const bad = [
    { username: 'ab', name: 'Ab', role: 'staff', password: 'long enough 123' },
    { username: 'bad name', name: 'X Y', role: 'staff', password: 'long enough 123' },
    { username: '<script>', name: 'X Y', role: 'staff', password: 'long enough 123' },
    { username: 'sara', name: 'Sara', role: 'superadmin', password: 'long enough 123' },
    { username: 'sara', name: 'Sara', role: 'staff', password: 'short' },
    { username: 'sara', name: '', role: 'staff', password: 'long enough 123' }
  ];
  for (const b of bad) assert.equal((await A.call('POST', '/api/admin/users', b, owner)).status, 422, JSON.stringify(b));
  let r = await A.call('POST', '/api/admin/users', { username: 'Manager.Ali', name: 'Ali', role: 'manager', password: 'manager password 1' }, owner);
  assert.equal(r.status, 201); assert.equal(r.body.user.username, 'manager.ali'); ids.manager = r.body.user.id;
  r = await A.call('POST', '/api/admin/users', { username: 'kitchen1', name: 'Kitchen One', role: 'staff', password: 'kitchen password 1' }, owner);
  assert.equal(r.status, 201); ids.staff = r.body.user.id;
  assert.equal((await A.call('POST', '/api/admin/users', { username: 'kitchen1', name: 'Dup', role: 'staff', password: 'kitchen password 1' }, owner)).status, 409);
  const list = await A.call('GET', '/api/admin/users', undefined, owner);
  assert.equal(list.body.users.length, 3); assert.ok(list.body.users.every(u => !u.hash && !u.salt));
  manager = await A.login('manager.ali', 'manager password 1');
  staff = await A.login('kitchen1', 'kitchen password 1');
  assert.ok(manager && staff);
});

test('kitchen staff: orders + sold-out only, everything else forbidden', async () => {
  const o = await A.call('POST', '/api/orders', { lines: [{ itemId: 'side-rings', qty: 5, choices: {} }], mode: 'collection', slot: 'ASAP', payment: 'cash', customer: { name: 'Role Test', phone: '07700900321', email: 'r@t.com' } });
  ids.order = o.body.order.id;
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, staff)).status, 200);
  assert.equal((await A.call('PATCH', '/api/admin/orders/' + ids.order, { status: 'accepted' }, staff)).status, 200);
  assert.equal((await A.call('PATCH', '/api/admin/menu/items/side-rings', { available: false }, staff)).status, 200);
  assert.equal(A.app.locals.db.menu.items.find(i => i.id === 'side-rings').available, false);
  assert.equal((await A.call('PATCH', '/api/admin/menu/items/side-rings', { available: 'no' }, staff)).status, 422);
  const menu = (await A.call('GET', '/api/admin/menu', undefined, staff)).body;
  const settings = (await A.call('GET', '/api/admin/settings', undefined, staff)).body;
  for (const [m, p, b] of [['PUT', '/api/admin/menu', menu], ['PUT', '/api/admin/settings', Object.assign({}, settings, { ordersPaused: true })], ['POST', '/api/admin/upload', { dataUrl: 'x' }], ['GET', '/api/admin/messages'], ['GET', '/api/admin/users'], ['POST', '/api/admin/users', { username: 'hacker', name: 'H H', role: 'owner', password: 'long enough 123' }], ['PATCH', '/api/admin/users/' + ids.staff, { role: 'owner' }], ['DELETE', '/api/admin/users/' + ids.manager], ['GET', '/api/admin/audit']]) {
    assert.equal((await A.call(m, p, b, staff)).status, 403, m + ' ' + p);
  }
  assert.equal(A.app.locals.db.settings.ordersPaused, false, 'staff could not pause orders');
  assert.equal(A.app.locals.db.users.find(u => u.id === ids.staff).role, 'staff', 'staff could not promote themselves');
});

test('manager: menu, settings, messages allowed; staff accounts and audit forbidden', async () => {
  const menu = (await A.call('GET', '/api/admin/menu', undefined, manager)).body;
  assert.equal((await A.call('PUT', '/api/admin/menu', menu, manager)).status, 200);
  const settings = (await A.call('GET', '/api/admin/settings', undefined, manager)).body;
  assert.equal((await A.call('PUT', '/api/admin/settings', settings, manager)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/messages', undefined, manager)).status, 200);
  for (const [m, p, b] of [['GET', '/api/admin/users'], ['POST', '/api/admin/users', { username: 'friend', name: 'Friend', role: 'owner', password: 'long enough 123' }], ['PATCH', '/api/admin/users/' + ids.manager, { role: 'owner' }], ['GET', '/api/admin/audit']]) {
    assert.equal((await A.call(m, p, b, manager)).status, 403, m + ' ' + p);
  }
});

test('changing a role signs that person out; new rights apply at next login', async () => {
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { role: 'manager' }, owner)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, staff)).status, 401, 'old session ended');
  staff = await A.login('kitchen1', 'kitchen password 1');
  assert.equal((await A.call('GET', '/api/admin/messages', undefined, staff)).status, 200);
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { role: 'staff' }, owner)).status, 200);
  staff = await A.login('kitchen1', 'kitchen password 1');
});

test('deactivated accounts cannot sign in and are signed out at once', async () => {
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { active: false }, owner)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, staff)).status, 401);
  assert.equal((await A.call('POST', '/api/admin/login', { username: 'kitchen1', password: 'kitchen password 1' })).status, 401);
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { active: true }, owner)).status, 200);
  staff = await A.login('kitchen1', 'kitchen password 1'); assert.ok(staff);
});

test('owner resets a forgotten password; old password stops working', async () => {
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { password: 'short' }, owner)).status, 422);
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ids.staff, { password: 'brand new kitchen 2' }, owner)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/orders', undefined, staff)).status, 401);
  assert.equal((await A.call('POST', '/api/admin/login', { username: 'kitchen1', password: 'kitchen password 1' })).status, 401);
  staff = await A.login('kitchen1', 'brand new kitchen 2'); assert.ok(staff);
});

test('there is always at least one active owner', async () => {
  const ownerId = A.app.locals.db.users.find(u => u.role === 'owner').id;
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ownerId, { role: 'manager' }, owner)).status, 422);
  assert.equal((await A.call('PATCH', '/api/admin/users/' + ownerId, { active: false }, owner)).status, 422);
  assert.equal((await A.call('DELETE', '/api/admin/users/' + ownerId, undefined, owner)).status, 422);
  // a second owner can be added, and then one owner may be removed by the other
  const r = await A.call('POST', '/api/admin/users', { username: 'owner2', name: 'Second Owner', role: 'owner', password: 'second owner pw 1' }, owner);
  const o2 = await A.login('owner2', 'second owner pw 1');
  assert.equal((await A.call('PATCH', '/api/admin/users/' + r.body.user.id, { role: 'manager' }, owner)).status, 200);
  assert.equal((await A.call('GET', '/api/admin/users', undefined, o2)).status, 401, 'demoted owner signed out');
  assert.equal((await A.call('DELETE', '/api/admin/users/' + r.body.user.id, undefined, owner)).status, 200);
});

test('per-account lockout does not lock out other staff', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await A.call('POST', '/api/admin/login', { username: 'manager.ali', password: 'wrong ' + i })).status, 401);
  const r = await A.call('POST', '/api/admin/login', { username: 'manager.ali', password: 'manager password 1' });
  assert.equal(r.status, 429);
  assert.ok(await A.login('kitchen1', 'brand new kitchen 2'), 'other accounts still work');
  const ghost = await A.call('POST', '/api/admin/login', { username: 'nobody', password: 'whatever pw' });
  assert.equal(ghost.status, 401); assert.equal(ghost.body.error, 'Incorrect username or password.');
});

test('activity log records who did what (owner only)', async () => {
  const log = (await A.call('GET', '/api/admin/audit', undefined, owner)).body.entries;
  const has = (action, user) => log.some(e => e.action === action && (!user || e.user === user));
  assert.ok(has('login', 'admin')); assert.ok(has('login.failed', 'manager.ali'));
  assert.ok(has('user.created', 'admin')); assert.ok(has('user.updated', 'admin')); assert.ok(has('user.deleted', 'admin'));
  assert.ok(has('order.status', 'kitchen1')); assert.ok(has('menu.stock', 'kitchen1'));
  assert.ok(has('menu.saved', 'manager.ali')); assert.ok(has('settings.saved', 'manager.ali'));
  assert.ok(!JSON.stringify(log).includes('kitchen password') && !JSON.stringify(log).includes('brand new kitchen'), 'no passwords in the log');
});

test('upgrade from version 1 keeps the old password as the owner account', async () => {
  const v1 = Object.assign({ orders: [], messages: [] }, { admin: U.hashPw('old v1 password'), menu: require('../public/shared/seed.js').menu, settings: require('../public/shared/seed.js').settings });
  const B = await boot({}, v1);
  assert.equal(B.app.locals.db.admin, undefined);
  assert.ok(await B.login('admin', 'old v1 password'));
});

test('ADMIN_PASSWORD_RESET recovers a locked-out owner', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-reset-'));
  const a1 = createApp({ dataDir: dir, adminPassword: 'first password 1' }); a1.locals.store.close();
  const db = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8')); db.users[0].active = false; fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(db));
  const a2 = createApp({ dataDir: dir, adminPassword: 'ignored unless reset' });
  assert.ok(!U.verifyPw('ignored unless reset', a2.locals.db.users[0]), 'env password does not silently overwrite');
  a2.locals.store.close();
  const a3 = createApp({ dataDir: dir, adminPassword: 'recovered password', forceAdminPassword: true });
  assert.ok(U.verifyPw('recovered password', a3.locals.db.users[0])); assert.equal(a3.locals.db.users[0].active, true);
  a3.locals.store.close(); fs.rmSync(dir, { recursive: true, force: true });
});
