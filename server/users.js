/* Staff accounts, roles, permissions and the activity (audit) log. */
'use strict';
const crypto = require('crypto');

/** Who can do what. Permissions are checked on the server for every request. */
const ROLES = {
  owner: {
    label: 'Owner',
    summary: 'Everything, including staff accounts and the activity log',
    perms: ['orders.view', 'orders.update', 'menu.stock', 'menu.edit', 'settings.edit', 'reports.view', 'messages.view', 'users.manage', 'audit.view']
  },
  manager: {
    label: 'Manager',
    summary: 'Orders, menu, prices, settings, reports and messages. No staff accounts',
    perms: ['orders.view', 'orders.update', 'menu.stock', 'menu.edit', 'settings.edit', 'reports.view', 'messages.view']
  },
  staff: {
    label: 'Kitchen / counter staff',
    summary: 'Live orders, order history and marking dishes sold out',
    perms: ['orders.view', 'orders.update', 'menu.stock']
  }
};
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,29}$/;

function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') }; }
function verifyPw(pw, rec) {
  if (!rec || !rec.salt || !rec.hash || !pw) return false;
  const h = crypto.scryptSync(String(pw), rec.salt, 64), r = Buffer.from(rec.hash, 'hex');
  return h.length === r.length && crypto.timingSafeEqual(h, r);
}
const DUMMY = hashPw(crypto.randomBytes(12).toString('hex')); // equal timing for unknown usernames

function can(user, perm) { return !!(user && user.active !== false && ROLES[user.role] && ROLES[user.role].perms.indexOf(perm) !== -1); }
function publicUser(u) { return { id: u.id, username: u.username, name: u.name, role: u.role, active: u.active !== false, createdAt: u.createdAt, lastLogin: u.lastLogin || null }; }
function activeOwners(db) { return db.users.filter(u => u.role === 'owner' && u.active !== false); }

/** Make sure there is at least one owner account (also upgrades v1 single-password installs). */
function ensureOwner(db, envPw, opts) {
  db.users = Array.isArray(db.users) ? db.users : [];
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  const username = String((opts && opts.adminUsername) || process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let created = null;
  if (envPw && (envPw.length < 10 || /change-me/i.test(envPw))) {
    console.warn('  ADMIN_PASSWORD is too weak or still the example value, so it was ignored. Use 10+ characters.');
    envPw = null;
  }
  if (!db.users.length) {
    let rec = null;
    if (envPw) rec = hashPw(envPw);
    else if (db.admin && db.admin.hash) rec = db.admin; // keep the password from version 1
    else { created = crypto.randomBytes(9).toString('base64url'); rec = hashPw(created); }
    db.users.push({ id: crypto.randomBytes(6).toString('hex'), username, name: 'Owner', role: 'owner', salt: rec.salt, hash: rec.hash, active: true, createdAt: new Date().toISOString() });
  } else if (envPw && (process.env.ADMIN_PASSWORD_RESET === '1' || (opts && opts.forceAdminPassword))) {
    // Recovery: ADMIN_PASSWORD_RESET=1 resets the owner account named ADMIN_USERNAME (and re-activates it).
    let u = db.users.find(x => x.username === username);
    if (!u) { u = { id: crypto.randomBytes(6).toString('hex'), username, name: 'Owner', createdAt: new Date().toISOString() }; db.users.push(u); }
    Object.assign(u, hashPw(envPw), { role: 'owner', active: true });
  }
  delete db.admin;
  return created;
}

function audit(db, store, req, action, detail) {
  db.audit.unshift({ at: new Date().toISOString(), user: req && req.user ? req.user.username : (detail && detail.username) || '-', action, detail: detail ? JSON.stringify(detail).slice(0, 300) : '', ip: req ? String(req.ip || '') : '' });
  if (db.audit.length > 3000) db.audit.length = 3000;
  store.save();
}

module.exports = { ROLES, USERNAME, hashPw, verifyPw, DUMMY, can, publicUser, activeOwners, ensureOwner, audit };
