/* JSON-file storage with atomic writes and daily backups. Good for a single restaurant
   (thousands of orders). Swap for a database later without changing the API. */
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function createStore(dir, seed) {
  fs.mkdirSync(dir, { recursive: true });
  const uploads = path.join(dir, 'uploads');
  const backups = path.join(dir, 'backups');
  fs.mkdirSync(uploads, { recursive: true });
  fs.mkdirSync(backups, { recursive: true });
  const file = path.join(dir, 'db.json');
  let db;
  if (fs.existsSync(file)) {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    db = { menu: JSON.parse(JSON.stringify(seed.menu)), settings: JSON.parse(JSON.stringify(seed.settings)), orders: [], messages: [], admin: null };
  }
  db.orders = db.orders || []; db.messages = db.messages || [];

  let timer = null;
  function writeNow() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
    const day = new Date().toISOString().slice(0, 10);
    const bk = path.join(backups, 'db-' + day + '.json');
    if (!fs.existsSync(bk)) {
      fs.copyFileSync(file, bk);
      const all = fs.readdirSync(backups).filter(f => f.startsWith('db-')).sort();
      all.slice(0, Math.max(0, all.length - 30)).forEach(f => fs.unlinkSync(path.join(backups, f)));
    }
  }
  function save() { clearTimeout(timer); timer = setTimeout(writeNow, 50); }
  process.on('exit', () => { if (timer) { clearTimeout(timer); try { writeNow(); } catch (e) { /* ignore */ } } });
  writeNow();
  function close() { if (timer) { clearTimeout(timer); timer = null; writeNow(); } }
  return { db, save, writeNow, close, uploads, file };
};
