/* SpiceHaven — staff dashboard */
(function () {
  'use strict';
  var P = window.SHPricing, ART = window.SHArt, SEED = window.SHSeed, money = P.money;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var ls = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Browser storage is full — use smaller images'); return false; } }
  };
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }, del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} } };
  function toast(m) { var t = $('#toast'); $('span', t).textContent = m; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item'; }

  /* ================= roles (mirror of server/users.js; the server is the real gatekeeper) ================= */
  var ROLE_PERMS = {
    owner: ['orders.view', 'orders.update', 'menu.stock', 'menu.edit', 'settings.edit', 'reports.view', 'messages.view', 'users.manage', 'audit.view'],
    manager: ['orders.view', 'orders.update', 'menu.stock', 'menu.edit', 'settings.edit', 'reports.view', 'messages.view'],
    staff: ['orders.view', 'orders.update', 'menu.stock']
  };
  var ROLE_INFO = { owner: ['Owner', 'Everything, including staff accounts and the activity log'], manager: ['Manager', 'Orders, menu, prices, settings, reports and messages. No staff accounts'], staff: ['Kitchen / counter staff', 'Live orders, order history and marking dishes sold out'] };
  var DEMO_USERS = {
    admin: { user: { id: 'd1', username: 'admin', name: 'Owner (demo)', role: 'owner', active: true } },
    manager: { user: { id: 'd2', username: 'manager', name: 'Manager (demo)', role: 'manager', active: true } },
    kitchen: { user: { id: 'd3', username: 'kitchen', name: 'Kitchen (demo)', role: 'staff', active: true } }
  };
  var TAB_PERM = { orders: 'orders.view', history: 'orders.view', 'menu-editor': 'menu.stock', 'shop-settings': 'settings.edit', reports: 'reports.view', messages: 'messages.view', staff: 'users.manage', activity: 'audit.view', account: null };

  /* ================= data layer ================= */
  var D = {
    mode: 'demo', token: ss.get('sh_admin_token'), menu: null, settings: null, orders: [], messages: [],
    req: function (path, body, method) {
      return fetch(path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (D.token || '') }, body: body ? JSON.stringify(body) : undefined })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (r.status === 401) { logout(); throw new Error('Session expired. Please sign in again.'); } if (!r.ok) throw new Error(j.error || 'Request failed'); return j; }); });
    },
    detect: function () {
      return fetch('api/health').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (h) { if (h && h.app === 'spicehaven') { D.mode = 'api'; D.payments = h.payments || {}; } });
    },
    me: null, perms: [],
    can: function (p) { return D.perms.indexOf(p) !== -1; },
    login: function (user, pw) {
      if (D.mode === 'api') return D.req('api/admin/login', { username: user, password: pw }).then(function (j) { D.token = j.token; ss.set('sh_admin_token', j.token); D.me = j.user; D.perms = j.perms; });
      var u = DEMO_USERS[String(user).trim().toLowerCase()];
      if (!u || pw !== 'spicehaven') return Promise.reject(new Error('Incorrect username or password.'));
      D.token = 'demo'; ss.set('sh_admin_token', 'demo'); ss.set('sh_demo_user', String(user).trim().toLowerCase());
      D.me = u.user; D.perms = ROLE_PERMS[u.user.role]; return Promise.resolve();
    },
    whoami: function () {
      if (D.mode === 'api') return D.req('api/admin/me').then(function (j) { D.me = j.user; D.perms = j.perms; });
      var u = DEMO_USERS[ss.get('sh_demo_user') || 'admin']; D.me = u.user; D.perms = ROLE_PERMS[u.user.role]; return Promise.resolve();
    },
    setStock: function (id, available) {
      if (D.mode === 'api') return D.req('api/admin/menu/items/' + encodeURIComponent(id), { available: available }, 'PATCH').then(function (j) { var it = P.findItem(D.menu, id); if (it) it.available = j.item.available; });
      var it = P.findItem(D.menu, id); it.available = available; return D.saveMenu();
    },
    load: function () {
      if (D.mode === 'api') return D.whoami().then(function () { return Promise.all([D.req('api/admin/menu'), D.req('api/admin/settings'), D.req('api/admin/orders'), D.can('messages.view') ? D.req('api/admin/messages') : { messages: [] }]); }).then(function (r) { D.menu = r[0]; D.settings = r[1]; D.orders = r[2].orders; D.messages = r[3].messages; });
      D.whoami();
      D.menu = ls.get('sh_menu', null) || clone(SEED.menu); D.settings = ls.get('sh_settings', null) || clone(SEED.settings);
      D.orders = ls.get('sh_orders', []); D.messages = ls.get('sh_messages', []);
      return Promise.resolve();
    },
    pollOrders: function () {
      if (D.mode === 'api') return D.req('api/admin/orders').then(function (j) { D.orders = j.orders; });
      D.orders = ls.get('sh_orders', []); D.messages = ls.get('sh_messages', []); return Promise.resolve();
    },
    updateOrder: function (id, patch) {
      if (D.mode === 'api') return D.req('api/admin/orders/' + encodeURIComponent(id), patch, 'PATCH').then(function (j) { D.orders = D.orders.map(function (o) { return o.id === id ? j.order : o; }); });
      var orders = ls.get('sh_orders', []), now = new Date().toISOString();
      orders.forEach(function (o) {
        if (o.id !== id) return;
        if (patch.status && patch.status !== o.status) { o.status = patch.status; o.history = (o.history || []).concat([{ status: patch.status, at: now }]); }
        if (patch.cancelReason) o.cancelReason = patch.cancelReason;
        if (patch.status === 'completed' && o.payment.method === 'cash') o.payment.status = 'paid';
      });
      ls.set('sh_orders', orders); D.orders = orders; return Promise.resolve();
    },
    saveMenu: function () { if (D.mode === 'api') return D.req('api/admin/menu', D.menu, 'PUT').then(function (m) { D.menu = m; }); return ls.set('sh_menu', D.menu) ? Promise.resolve() : Promise.reject(new Error('Could not save')); },
    saveSettings: function () { if (D.mode === 'api') return D.req('api/admin/settings', D.settings, 'PUT').then(function (s) { D.settings = s; }); ls.set('sh_settings', D.settings); return Promise.resolve(); },
    upload: function (dataUrl) { if (D.mode === 'api') return D.req('api/admin/upload', { dataUrl: dataUrl }).then(function (j) { return j.url; }); return Promise.resolve(dataUrl); }
  };

  /* ================= auth ================= */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#demoHint').hidden = D.mode === 'api'; setTimeout(function () { $('#pw').focus(); }, 50); }
  function logout() { if (D.mode === 'api' && D.token) fetch('api/admin/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + D.token } }).catch(function () {}); D.token = null; D.me = null; D.perms = []; staffList = null; auditRows = null; ss.del('sh_admin_token'); ss.del('sh_demo_user'); showLogin(); }
  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); var pw = $('#pw').value; $('#loginMsg').innerHTML = '';
    D.login($('#user').value, pw).then(function () { $('#pw').value = ''; start(); }).catch(function (er) { $('#loginMsg').innerHTML = '<div class="alert err">' + esc(er.message) + '</div>'; });
  });
  $('#logout').addEventListener('click', logout);

  /* ================= shell ================= */
  var TABS = { orders: 'Live orders', history: 'Order history', 'menu-editor': 'Menu', 'shop-settings': 'Settings', reports: 'Reports', messages: 'Messages', staff: 'Staff & access', activity: 'Activity log', account: 'My account' };
  function allowed(t) { return TAB_PERM[t] === null || D.can(TAB_PERM[t]); }
  function tab() { var h = location.hash.replace('#', ''); return TABS[h] && allowed(h) ? h : 'orders'; }
  function render() {
    var t = tab();
    $('#tabTitle').textContent = TABS[t];
    $$('#admNav a').forEach(function (a) { var k = a.getAttribute('data-tab'); a.hidden = !allowed(k); a.classList.toggle('active', k === t); });
    $('#tab').innerHTML = R[t]();
    if (R[t + '_after']) R[t + '_after']();
    $('.adm-side').classList.remove('open');
    if (typeof closeModal === 'function') closeModal();
    chrome();
  }
  function chrome() {
    var st = P.openStatus(D.settings);
    var pill = $('#admStatus'); pill.classList.toggle('open', st.open); $('span', pill).textContent = st.label + ' · ' + st.detail;
    $('#pauseToggle').checked = !D.settings.ordersPaused;
    $('#pauseWrap').hidden = !D.can('settings.edit');
    if (D.me) $('#whoami').innerHTML = '<b>' + esc(D.me.name) + '</b>' + esc(D.me.username) + ' \u00b7 ' + esc((ROLE_INFO[D.me.role] || [D.me.role])[0]);
    $('#modeFlag').textContent = D.mode === 'api' ? 'Live server' + (D.payments && D.payments.card ? ' · Card payments ON' : ' · Card payments OFF') : 'Demo mode · data in this browser';
    var n = D.orders.filter(function (o) { return o.status === 'received'; }).length;
    $('#newBadge').textContent = n; $('#newBadge').hidden = !n;
    document.title = (n ? '(' + n + ') New order! — ' : '') + 'SpiceHaven Staff';
  }
  window.addEventListener('hashchange', render);
  $('#sideBtn').addEventListener('click', function () { $('.adm-side').classList.toggle('open'); });
  $('#pauseToggle').addEventListener('change', function () { D.settings.ordersPaused = !this.checked; D.saveSettings().then(function () { toast(D.settings.ordersPaused ? 'Online ordering paused' : 'Accepting orders again'); chrome(); }); });

  /* ---------- sound ---------- */
  var actx = null;
  function beep() {
    if (!$('#soundToggle').checked) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [0, .25, .5].forEach(function (t, i) { var o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = i === 2 ? 1046 : 784; g.gain.setValueAtTime(.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(.35, actx.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, actx.currentTime + t + .22); o.connect(g); g.connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + .25); });
    } catch (e) {}
  }

  /* ================= orders ================= */
  var NEXT = {
    received: [['accepted', 'Accept'], ['rejected', 'Reject']],
    accepted: [['preparing', 'Start cooking']],
    preparing: [['__ready', 'Ready']],
    ready: [['completed', 'Collected']], out_for_delivery: [['completed', 'Delivered']]
  };
  var LABEL = { awaiting_payment: 'Awaiting payment', received: 'New', accepted: 'Accepted', preparing: 'Cooking', ready: 'Ready to collect', out_for_delivery: 'Out for delivery', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected' };
  function when(o) { return o.slot === 'ASAP' ? 'ASAP' : o.slot.replace('T', ' '); }
  function ocard(o) {
    var acts = (NEXT[o.status] || []).map(function (a) {
      var s = a[0] === '__ready' ? (o.mode === 'delivery' ? 'out_for_delivery' : 'ready') : a[0];
      var lbl = a[0] === '__ready' ? (o.mode === 'delivery' ? 'Out for delivery' : 'Ready to collect') : a[1];
      return '<button class="btn btn-sm ' + (s === 'rejected' ? 'btn-ghost' : '') + '" data-st="' + s + '" data-id="' + esc(o.id) + '">' + lbl + '</button>';
    }).join('');
    return '<div class="ocard ' + o.status + '"><div class="top"><b>' + esc(o.id) + '</b><span class="pill ' + o.mode + '">' + o.mode + '</span></div>' +
      '<div class="meta">' + new Date(o.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' · for <b>' + esc(when(o)) + '</b> · ' + LABEL[o.status] + '<br>' + esc(o.customer.name) + ' · <a href="tel:' + esc(o.customer.phone) + '">' + esc(o.customer.phone) + '</a>' +
      (o.address ? '<br>' + esc([o.address.line1, o.address.line2, o.address.postcode].filter(Boolean).join(', ')) : '') + (o.instructions ? '<br><i>“' + esc(o.instructions) + '”</i>' : '') + '</div>' +
      '<ul>' + o.lines.map(function (l) { return '<li><b>' + l.qty + '×</b> ' + esc(l.name) + (l.options.length ? '<br><small>' + esc(l.options.map(function (x) { return x.name; }).join(', ')) + '</small>' : '') + (l.note ? '<br><small>Note: ' + esc(l.note) + '</small>' : '') + '</li>'; }).join('') + '</ul>' +
      '<div class="top" style="margin-bottom:10px"><b>' + money(o.total) + '</b><span class="pill ' + o.payment.status + '">' + o.payment.method + ' · ' + o.payment.status + '</span></div>' +
      '<div class="acts">' + acts + '<button class="btn btn-ghost btn-sm" data-print="' + esc(o.id) + '">Print</button>' + (['received', 'rejected', 'completed', 'cancelled'].indexOf(o.status) === -1 ? '<button class="btn btn-ghost btn-sm" data-st="cancelled" data-id="' + esc(o.id) + '">Cancel</button>' : '') + '</div></div>';
  }
  var R = {};
  function roleBadge(r) { return '<span class="role-badge ' + esc(r) + '">' + esc((ROLE_INFO[r] || [r])[0]) + '</span>'; }
  R.orders = function () {
    var cols = [['New', ['received']], ['In the kitchen', ['accepted', 'preparing']], ['Ready / on the way', ['ready', 'out_for_delivery']]];
    var today = P.londonParts().ymd;
    var done = D.orders.filter(function (o) { return o.status === 'completed' && P.londonParts(new Date(o.createdAt)).ymd === today; });
    return '<div class="stats">' + stat('New', D.orders.filter(function (o) { return o.status === 'received'; }).length) + stat('In progress', D.orders.filter(function (o) { return ['accepted', 'preparing', 'ready', 'out_for_delivery'].indexOf(o.status) !== -1; }).length) + stat('Completed today', done.length) + stat('Sales today', money(done.reduce(function (a, o) { return a + o.total; }, 0))) + '</div>' +
      '<div class="kanban">' + cols.map(function (c) {
        var list = D.orders.filter(function (o) { return c[1].indexOf(o.status) !== -1; }).sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });
        return '<div class="col"><h2>' + c[0] + '<span>' + list.length + '</span></h2>' + (list.map(ocard).join('') || '<div class="empty-col">No orders</div>') + '</div>';
      }).join('') + '</div>';
  };
  function stat(l, v) { return '<div class="stat"><small>' + l + '</small><b>' + v + '</b></div>'; }

  var hist = { q: '', status: '', range: '7' };
  R.history = function () {
    return '<div class="panel"><div class="toolbar"><input id="hq" placeholder="Search order no., name, phone, postcode" value="' + esc(hist.q) + '" style="flex:1;min-width:220px"><select id="hs"><option value="">All statuses</option>' + Object.keys(LABEL).map(function (k) { return '<option value="' + k + '"' + (hist.status === k ? ' selected' : '') + '>' + LABEL[k] + '</option>'; }).join('') + '</select><select id="hr"><option value="1"' + (hist.range === '1' ? ' selected' : '') + '>Today</option><option value="7"' + (hist.range === '7' ? ' selected' : '') + '>Last 7 days</option><option value="30"' + (hist.range === '30' ? ' selected' : '') + '>Last 30 days</option><option value="all"' + (hist.range === 'all' ? ' selected' : '') + '>All time</option></select><button class="btn btn-dark btn-sm" id="csvBtn">Export CSV</button><button class="btn btn-ghost btn-sm" id="csvCopy">Copy CSV</button></div><div id="histTable"></div></div>';
  };
  function histRows() {
    var q = hist.q.toLowerCase(), cutoff = hist.range === 'all' ? 0 : Date.now() - Number(hist.range) * 86400000;
    if (hist.range === '1') { var d = new Date(); d.setHours(0, 0, 0, 0); cutoff = d.getTime(); }
    return D.orders.filter(function (o) {
      if (new Date(o.createdAt).getTime() < cutoff) return false;
      if (hist.status && o.status !== hist.status) return false;
      if (q && [o.id, o.customer.name, o.customer.phone, o.customer.email, o.address && o.address.postcode].join(' ').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }
  R.history_after = function () {
    var draw = function () {
      var rows = histRows();
      $('#histTable').innerHTML = '<table class="tbl"><thead><tr><th>Order</th><th>Placed</th><th>Customer</th><th>Type</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr></thead><tbody>' +
        (rows.map(function (o) { return '<tr><td><b>' + esc(o.id) + '</b></td><td>' + new Date(o.createdAt).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) + '</td><td>' + esc(o.customer.name) + '<br><small class="muted">' + esc(o.customer.phone) + '</small></td><td><span class="pill ' + o.mode + '">' + o.mode + '</span></td><td>' + o.lines.reduce(function (a, l) { return a + l.qty; }, 0) + '</td><td><b>' + money(o.total) + '</b>' + (o.discount ? '<br><small class="muted">−' + money(o.discount) + '</small>' : '') + '</td><td><span class="pill ' + o.payment.status + '">' + o.payment.method + '</span></td><td><span class="pill ' + o.status + '">' + LABEL[o.status] + '</span></td><td><button class="btn btn-ghost btn-sm" data-view="' + esc(o.id) + '">View</button></td></tr>'; }).join('') || '<tr><td colspan="9" class="empty-col">No orders found</td></tr>') + '</tbody></table>';
    };
    draw();
    $('#hq').addEventListener('input', function () { hist.q = this.value; draw(); });
    $('#hs').addEventListener('change', function () { hist.status = this.value; draw(); });
    $('#hr').addEventListener('change', function () { hist.range = this.value; draw(); });
    $('#csvBtn').addEventListener('click', function () { var csv = toCSV(histRows()); try { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'spicehaven-orders.csv'; document.body.appendChild(a); a.click(); a.remove(); toast('CSV downloaded'); } catch (e) { toast('Download blocked — use Copy CSV'); } });
    $('#csvCopy').addEventListener('click', function () { var csv = toCSV(histRows()); (navigator.clipboard ? navigator.clipboard.writeText(csv) : Promise.reject()).then(function () { toast('CSV copied — paste into Excel'); }).catch(function () { openModal('<div class="modal-body"><h2>CSV</h2><textarea class="code" rows="16" style="width:100%">' + esc(csv) + '</textarea></div><div class="modal-foot"><button class="btn" data-close-m>Close</button></div>'); }); });
  };
  function toCSV(rows) {
    var head = ['Order', 'Placed', 'Status', 'Type', 'Slot', 'Customer', 'Phone', 'Email', 'Postcode', 'Items', 'Subtotal', 'Discount', 'Delivery', 'Total', 'Payment', 'Paid', 'Promo'];
    var c = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return [head.join(',')].concat(rows.map(function (o) { return [o.id, o.createdAt, o.status, o.mode, o.slot, o.customer.name, o.customer.phone, o.customer.email, o.address ? o.address.postcode : '', o.lines.map(function (l) { return l.qty + 'x ' + l.name; }).join('; '), o.subtotal, o.discount, o.deliveryFee, o.total, o.payment.method, o.payment.status, o.promoCode].map(c).join(','); })).join('\n');
  }
  function orderDetail(o) {
    return '<div class="modal-body"><h2>' + esc(o.id) + ' <span class="pill ' + o.status + '">' + LABEL[o.status] + '</span></h2>' + ocard(o).replace('class="ocard', 'style="box-shadow:none;border-left:0;padding:0" class="ocard') +
      '<h3 style="margin-top:16px">Timeline</h3><ul>' + (o.history || []).map(function (h) { return '<li>' + esc(LABEL[h.status] || h.status) + ' — ' + new Date(h.at).toLocaleString('en-GB') + '</li>'; }).join('') + '</ul>' + (o.cancelReason ? '<p><b>Reason:</b> ' + esc(o.cancelReason) + '</p>' : '') + '</div><div class="modal-foot"><button class="btn btn-ghost" data-close-m>Close</button></div>';
  }

  function printTicket(o) {
    $('#ticket').innerHTML = '<h2>SPICEHAVEN</h2><div>' + esc(D.settings.phone) + '</div><hr><h2>' + esc(o.id) + '</h2><div><b>' + o.mode.toUpperCase() + '</b> — ' + esc(when(o)) + '</div><div>' + new Date(o.createdAt).toLocaleString('en-GB') + '</div><hr>' +
      o.lines.map(function (l) { var it = P.findItem(D.menu, l.itemId); var al = ((it && it.allergens) || []).map(function (a) { var x = SEED.ALLERGENS.filter(function (z) { return z.id === a; })[0]; return x ? x.name : a; }); return '<div><b>' + l.qty + ' x ' + esc(l.name) + '</b> ' + money(l.total) + '</div>' + (al.length ? '<div>&nbsp;&nbsp;ALLERGENS: ' + esc(al.join(', ')) + '</div>' : '') + l.options.map(function (x) { return '<div>&nbsp;&nbsp;- ' + esc(x.name) + '</div>'; }).join('') + (l.note ? '<div>&nbsp;&nbsp;NOTE: ' + esc(l.note) + '</div>' : ''); }).join('') +
      '<hr><div>Subtotal ' + money(o.subtotal) + '</div>' + (o.discount ? '<div>Discount -' + money(o.discount) + '</div>' : '') + (o.deliveryFee ? '<div>Delivery ' + money(o.deliveryFee) + '</div>' : '') + '<h2>TOTAL ' + money(o.total) + '</h2><div>' + o.payment.method.toUpperCase() + ' — ' + o.payment.status.toUpperCase() + '</div><hr>' +
      '<div>' + esc(o.customer.name) + '<br>' + esc(o.customer.phone) + '</div>' + (o.address ? '<div>' + esc([o.address.line1, o.address.line2, o.address.town, o.address.postcode].filter(Boolean).join(', ')) + '</div>' : '') + (o.instructions ? '<div>NOTE: ' + esc(o.instructions) + '</div>' : '');
    try { window.print(); } catch (e) { toast('Printing is not available in this preview'); }
  }

  /* ================= menu editor ================= */
  var menuCat = '';
  R['menu-editor'] = function () {
    var m = D.menu;
    if (!D.can('menu.edit')) return '<div class="panel" id="stockEd"><h2>What\u2019s in stock</h2><p class="muted">Switch a dish off when it runs out. Customers will see \u201cSold out\u201d straight away. Prices and dishes are changed by a manager.</p><div class="toolbar"><input id="stockQ" placeholder="Search dishes" style="flex:1;min-width:200px"></div><table class="tbl"><thead><tr><th></th><th>Dish</th><th>Category</th><th>In stock</th></tr></thead><tbody>' +
      m.items.map(function (i) { var c = m.categories.filter(function (x) { return x.id === i.cat; })[0]; return '<tr data-name="' + esc(i.name.toLowerCase()) + '"><td><img alt="" src="' + ART.imageFor(i) + '"></td><td><b>' + esc(i.name) + '</b></td><td>' + esc(c ? c.name : '') + '</td><td><label class="switch"><input type="checkbox" data-stock="' + esc(i.id) + '"' + (i.available !== false ? ' checked' : '') + ' aria-label="' + esc(i.name) + ' in stock"><span></span></label></td></tr>'; }).join('') + '</tbody></table></div>';
    return '<div id="menuEd"><div class="panel"><div class="toolbar"><h2 style="margin:0;flex:1">Categories</h2><button class="btn btn-sm" id="addCat">+ Add category</button></div><table class="tbl"><thead><tr><th>Order</th><th>Name</th><th>Description</th><th>Items</th><th>Visible</th><th></th></tr></thead><tbody>' +
      m.categories.map(function (c, i) { return '<tr><td><button class="btn btn-ghost btn-sm" data-cup="' + i + '"' + (i ? '' : ' disabled') + '>↑</button> <button class="btn btn-ghost btn-sm" data-cdown="' + i + '"' + (i < m.categories.length - 1 ? '' : ' disabled') + '>↓</button></td><td><input data-cname="' + i + '" value="' + esc(c.name) + '" aria-label="Category name"></td><td><input data-cblurb="' + i + '" value="' + esc(c.blurb || '') + '" style="width:100%" aria-label="' + esc(c.name) + ' description"></td><td>' + m.items.filter(function (x) { return x.cat === c.id; }).length + '</td><td><label class="switch"><input type="checkbox" data-cav="' + i + '"' + (c.available !== false ? ' checked' : '') + ' aria-label="' + esc(c.name) + ' visible"><span></span></label></td><td><button class="btn btn-ghost btn-sm" data-cdel="' + i + '">Delete</button></td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="panel"><div class="toolbar"><h2 style="margin:0;flex:1">Dishes</h2><select id="mcat" aria-label="Filter by category"><option value="">All categories</option>' + m.categories.map(function (c) { return '<option value="' + c.id + '"' + (menuCat === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select><button class="btn btn-sm" id="addItem">+ Add dish</button></div>' +
      '<table class="tbl"><thead><tr><th></th><th>Dish</th><th>Category</th><th>Base price</th><th>In stock</th><th></th></tr></thead><tbody>' +
      m.items.filter(function (i) { return !menuCat || i.cat === menuCat; }).map(function (i) { var c = m.categories.filter(function (x) { return x.id === i.cat; })[0]; return '<tr><td><img alt="" src="' + ART.imageFor(i) + '"></td><td><b>' + esc(i.name) + '</b><br><small class="muted">' + (i.options || []).length + ' option groups</small></td><td>' + esc(c ? c.name : '—') + '</td><td><input type="number" step="0.01" min="0" data-price="' + esc(i.id) + '" value="' + i.price.toFixed(2) + '" aria-label="Price of ' + esc(i.name) + '"></td><td><label class="switch"><input type="checkbox" data-av="' + esc(i.id) + '"' + (i.available !== false ? ' checked' : '') + ' aria-label="' + esc(i.name) + ' in stock"><span></span></label></td><td><button class="btn btn-ghost btn-sm" data-edit="' + esc(i.id) + '">Edit</button></td></tr>'; }).join('') +
      '</tbody></table><p class="muted" style="font-size:.85rem;margin-top:12px">Changes to price and stock save instantly. Customers see them on their next page load.</p></div></div>';
  };
  R['menu-editor_after'] = function () {
    if (!D.can('menu.edit')) {
      $('#stockQ').addEventListener('input', function () { var q = this.value.toLowerCase(); $$('#stockEd tbody tr').forEach(function (tr) { tr.hidden = q && tr.getAttribute('data-name').indexOf(q) === -1; }); });
      $('#stockEd').addEventListener('change', function (e) { var id = e.target.getAttribute('data-stock'); if (!id) return; var on = e.target.checked; D.setStock(id, on).then(function () { toast(on ? 'Back in stock' : 'Marked as sold out'); }).catch(function (er) { e.target.checked = !on; toast(er.message); }); });
      return;
    }
    var m = D.menu, save = function (msg) { D.saveMenu().then(function () { toast(msg || 'Menu saved'); }).catch(function (e) { toast(e.message); }); };
    $('#mcat').addEventListener('change', function () { menuCat = this.value; render(); });
    $('#menuEd').addEventListener('change', function (e) {
      var t = e.target, id;
      if ((id = t.getAttribute('data-price'))) { var v = Math.round(Number(t.value) * 100) / 100; if (!(v >= 0)) { toast('Enter a valid price'); return; } P.findItem(m, id).price = v; save('Price updated'); }
      if ((id = t.getAttribute('data-av'))) { P.findItem(m, id).available = t.checked; save(t.checked ? 'Back in stock' : 'Marked as sold out'); }
      if (t.hasAttribute('data-cname')) { m.categories[+t.getAttribute('data-cname')].name = t.value.trim() || 'Untitled'; save(); }
      if (t.hasAttribute('data-cblurb')) { m.categories[+t.getAttribute('data-cblurb')].blurb = t.value.trim(); save(); }
      if (t.hasAttribute('data-cav')) { m.categories[+t.getAttribute('data-cav')].available = t.checked; save(); }
    });
    $('#menuEd').addEventListener('click', function (e) {
      var t = e.target, i;
      if (t.hasAttribute('data-cup')) { i = +t.getAttribute('data-cup'); m.categories.splice(i - 1, 0, m.categories.splice(i, 1)[0]); save(); render(); }
      if (t.hasAttribute('data-cdown')) { i = +t.getAttribute('data-cdown'); m.categories.splice(i + 1, 0, m.categories.splice(i, 1)[0]); save(); render(); }
      if (t.hasAttribute('data-cdel')) { i = +t.getAttribute('data-cdel'); var c = m.categories[i]; if (m.items.some(function (x) { return x.cat === c.id; })) { toast('Move or delete the dishes in this category first'); return; } confirmBox('Delete category “' + c.name + '”?', function () { m.categories.splice(i, 1); save('Category deleted'); render(); }); }
      if (t.id === 'addCat') { var nid = slug('cat ' + Date.now().toString(36)); m.categories.push({ id: nid, name: 'New category', blurb: '' }); save('Category added'); render(); }
      if (t.id === 'addItem') editItem(null);
      if (t.hasAttribute('data-edit')) editItem(t.getAttribute('data-edit'));
    });
  };
  function editItem(id) {
    var m = D.menu, isNew = !id;
    var it = isNew ? { id: '', cat: menuCat || m.categories[0].id, name: '', desc: '', price: 0, art: 'deal', tags: [], spice: 0, allergens: [], options: [], available: true } : clone(P.findItem(m, id));
    var TAGS = ['popular', 'signature', 'new', 'veg', 'halal', 'sharing', 'value'];
    openModal('<form id="itemForm" novalidate style="display:contents"><div class="modal-body"><h2>' + (isNew ? 'Add a dish' : 'Edit ' + esc(it.name)) + '</h2><div class="form-grid">' +
      '<div class="field"><label>Name</label><input name="name" required maxlength="80" value="' + esc(it.name) + '"></div>' +
      '<div class="field"><label>Category</label><select name="cat">' + m.categories.map(function (c) { return '<option value="' + c.id + '"' + (c.id === it.cat ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field full"><label>Description</label><textarea name="desc" rows="2" maxlength="240">' + esc(it.desc) + '</textarea></div>' +
      '<div class="field"><label>Base price (£)</label><input name="price" type="number" step="0.01" min="0" value="' + it.price.toFixed(2) + '"><span class="hint">If a “Size” option replaces the price, this is used as the “from” price only.</span></div>' +
      '<div class="field"><label>Spice level</label><select name="spice">' + [0, 1, 2, 3].map(function (n) { return '<option value="' + n + '"' + ((it.spice || 0) === n ? ' selected' : '') + '>' + (n ? new Array(n + 1).join('🌶️') : 'Not spicy') + '</option>'; }).join('') + '</select></div>' +
      '<div class="field full"><label>Photo</label><div style="display:flex;gap:14px;align-items:center"><img id="imgPrev" alt="" src="' + ART.imageFor(it) + '" style="width:140px;height:100px;object-fit:cover;border-radius:12px"><div><input type="file" id="imgFile" accept="image/*"><br><button type="button" class="link-btn" id="imgClear" style="margin-top:8px">Use illustration instead</button><p class="hint muted" style="margin:6px 0 0">JPG/PNG, landscape works best. Resized automatically.</p></div></div></div>' +
      '<div class="field full"><label>Labels</label><div class="chk-grid">' + TAGS.map(function (t) { return '<label><input type="checkbox" name="tag" value="' + t + '"' + ((it.tags || []).indexOf(t) !== -1 ? ' checked' : '') + '> ' + t + '</label>'; }).join('') + '</div></div>' +
      '<div class="field full"><label>Allergens (ingredients)</label><div class="chk-grid">' + SEED.ALLERGENS.map(function (a) { return '<label><input type="checkbox" name="allergen" value="' + a.id + '"' + ((it.allergens || []).indexOf(a.id) !== -1 ? ' checked' : '') + '> ' + esc(a.name) + '</label>'; }).join('') + '</div></div>' +
      '<div class="field full"><label>Options (advanced, JSON)</label><textarea name="options" class="code" rows="8">' + esc(JSON.stringify(it.options || [], null, 1)) + '</textarea><span class="hint">Each group: {"id","name","type":"single"|"multi","required":true|false,"max","replacesPrice","choices":[{"id","name","price"}]}</span><span class="msg" id="optErr" style="color:var(--err)"></span></div>' +
      '</div></div><div class="modal-foot">' + (isNew ? '' : '<button type="button" class="btn btn-ghost" id="delItem" style="flex:none;color:var(--err)">Delete</button>') + '<button type="button" class="btn btn-ghost" data-close-m style="flex:none">Cancel</button><button class="btn" type="submit">Save dish</button></div></form>');
    var img = it.image || '';
    $('#imgFile').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return;
      if (!/^image\//.test(f.type)) { toast('Please choose an image file'); return; }
      resizeImage(f, 900, function (url) { D.upload(url).then(function (u) { img = u; $('#imgPrev').src = u; }).catch(function (e) { toast(e.message); }); });
    });
    $('#imgClear').addEventListener('click', function () { img = ''; var t = clone(it); delete t.image; $('#imgPrev').src = ART.imageFor(t); });
    if (!isNew) $('#delItem').addEventListener('click', function () { confirmBox('Delete “' + it.name + '” from the menu?', function () { m.items = m.items.filter(function (x) { return x.id !== it.id; }); D.saveMenu().then(function () { toast('Dish deleted'); closeModal(); render(); }); }); });
    $('#itemForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target.elements;
      if (!f.name.value.trim()) { f.name.focus(); toast('Name is required'); return; }
      var opts;
      try { opts = JSON.parse(f.options.value || '[]'); if (!Array.isArray(opts)) throw new Error('Options must be a list [ ]'); opts.forEach(function (g) { if (!g.id || !g.name || !Array.isArray(g.choices)) throw new Error('Each group needs id, name and choices'); g.choices.forEach(function (c) { if (!c.id || !c.name || isNaN(Number(c.price))) throw new Error('Each choice needs id, name and price'); c.price = Number(c.price); }); }); }
      catch (er) { $('#optErr').textContent = 'Options error: ' + er.message; return; }
      it.name = f.name.value.trim(); it.cat = f.cat.value; it.desc = f.desc.value.trim(); it.price = Math.round(Number(f.price.value) * 100) / 100 || 0; it.spice = Number(f.spice.value);
      it.tags = $$('input[name=tag]:checked').map(function (x) { return x.value; }); it.allergens = $$('input[name=allergen]:checked').map(function (x) { return x.value; }); it.options = opts;
      if (img) it.image = img; else delete it.image;
      if (isNew) { var base = slug(it.name), nid = base, n = 2; while (P.findItem(m, nid)) nid = base + '-' + n++; it.id = nid; var cat = it.cat; it.art = { deals: 'deal', wings: 'wings', pizza: 'pizza', burgers: 'burger', wraps: 'wrap', grill: 'skewer', sides: 'fries', kids: 'bites', desserts: 'cake', drinks: 'can' }[cat] || 'deal'; m.items.push(it); }
      else m.items = m.items.map(function (x) { return x.id === it.id ? it : x; });
      D.saveMenu().then(function () { toast('Dish saved'); closeModal(); render(); }).catch(function (er) { toast(er.message); });
    });
  }
  function resizeImage(file, max, cb) {
    var r = new FileReader();
    r.onload = function () { var im = new Image(); im.onload = function () { var s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL('image/jpeg', 0.82)); }; im.onerror = function () { toast('Could not read that image'); }; im.src = r.result; };
    r.readAsDataURL(file);
  }

  /* ================= launch checklist (UK / Northampton) ================= */
  function lateNight(hours) {
    return Object.keys(hours || {}).some(function (d) { return (hours[d] || []).some(function (w) { var o = P.hm(w.open), c = P.hm(w.close); return c <= o || c > 23 * 60 || o < 5 * 60; }); });
  }
  function launchChecklist(s) {
    var items = [
      [!!s.addressLine && !!s.postcode, 'Full shop address and postcode (required for online selling and for collection orders)'],
      [!!s.legalName, 'Legal business name (shown in the footer and terms)'],
      [!lateNight(s.hours), 'Hours end by 23:00, or you hold a late night refreshment licence from West Northamptonshire Council'],
      [!!(D.payments && D.payments.card), 'Card payments switched on (Stripe keys on the server)'],
      [!!s.fhrsRating, 'Food hygiene rating added (optional in England, but builds trust)']
    ];
    var todo = items.filter(function (x) { return !x[0]; }).length;
    return '<div class="panel launch"><h2>' + (todo ? 'Before you go live: ' + todo + ' to check' : 'Ready to go live') + '</h2><ul class="checklist">' + items.map(function (x) { return '<li class="' + (x[0] ? 'ok' : 'todo') + '">' + (x[0] ? '\u2713 ' : '\u25CB ') + esc(x[1]) + '</li>'; }).join('') + '</ul><p class="muted" style="font-size:.85rem;margin:0">Also register the business with West Northamptonshire Council at least 28 days before opening.</p></div>';
  }

  /* ================= settings ================= */
  R['shop-settings'] = function () {
    var s = D.settings, order = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    function f(name, label, val, type, cls, hint) { return '<div class="field ' + (cls || '') + '"><label for="set-' + name + '">' + label + '</label><input id="set-' + name + '" name="' + name + '" type="' + (type || 'text') + '" value="' + esc(val == null ? '' : val) + '"' + (type === 'number' ? ' step="0.01" min="0"' : '') + '>' + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>'; }
    return '<form id="setForm" novalidate>' + launchChecklist(s) +
      '<div class="panel"><h2>Restaurant details</h2><div class="form-grid">' + f('name', 'Restaurant name', s.name) + f('tagline', 'Tagline', s.tagline) + f('phone', 'Phone', s.phone, 'tel') + f('email', 'Email (orders & receipts)', s.email, 'email') + f('addressLine', 'Street address', s.addressLine, 'text', '', 'Shown for collection orders. Leave blank until confirmed.') + f('postcode', 'Postcode', s.postcode) + f('city', 'Town / city', s.city) + f('announcement', 'Announcement bar', s.announcement, 'text', 'full') +
      '</div><h3 style="margin-top:22px">Legal details (shown in the footer and terms)</h3><p class="muted">UK distance-selling rules require your business name and full geographic address on the site; add company and VAT numbers if you have them.</p><div class="form-grid">' +
      f('legalName', 'Legal business name (e.g. SpiceHaven Ltd or your own name)', s.legalName) + f('companyNumber', 'Company number (if a limited company)', s.companyNumber) + f('vatNumber', 'VAT number (if VAT registered)', s.vatNumber) +
      '<div class="field"><label for="set-fhrsRating">Food hygiene rating (FSA)</label><select id="set-fhrsRating" name="fhrsRating"><option value="">Not shown</option>' + ['5', '4', '3', '2', '1', '0', 'Awaiting inspection'].map(function (r) { return '<option' + (s.fhrsRating === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select></div>' +
      f('fhrsUrl', 'Link to your rating on ratings.food.gov.uk', s.fhrsUrl, 'url', 'full') +
      '<label class="check full"><input type="checkbox" name="halal"' + (s.halal ? ' checked' : '') + '> Show “100% halal” messaging</label></div></div>' +
      '<div class="panel"><h2>Ordering</h2><div class="form-grid">' + f('collectionMins', 'Collection time (minutes)', s.collectionMins, 'number') + f('deliveryMins', 'Delivery time (minutes)', s.deliveryMins, 'number') + f('collectionMinOrder', 'Collection minimum order (£)', s.collectionMinOrder, 'number') +
      '<p class="muted full" style="font-size:.85rem;margin:0">No service fee is charged: under the Digital Markets, Competition and Consumers Act 2024 any compulsory fee must be included in the menu prices.</p>' +
      f('pauseMessage', 'Message when orders are paused', s.pauseMessage, 'text', 'full') +
      '<label class="check"><input type="checkbox" name="acceptCash"' + (s.acceptCash !== false ? ' checked' : '') + '> Accept cash</label><label class="check"><input type="checkbox" name="acceptCard"' + (s.acceptCard ? ' checked' : '') + '> Accept card (needs Stripe keys on the server)</label></div></div>' +
      '<div class="panel"><h2>Opening hours</h2><p class="muted">Times are UK time. A closing time earlier than the opening time means after midnight (e.g. 17:00 → 02:00). Use 00:00 for midnight.</p><div class="alert" id="lnrWarn"' + (lateNight(s.hours) ? '' : ' hidden') + '>Selling hot food between 23:00 and 05:00 needs a premises licence for late night refreshment (Licensing Act 2003) from West Northamptonshire Council. Make sure you have one, or close at 23:00.</div><div class="hgrid"><b>Day</b><b>Opens</b><b>Closes</b><b>Closed</b>' +
      order.map(function (d) { var w = (s.hours[d] || [])[0]; return '<span>' + P.DAY_NAMES[d] + '</span><input type="time" name="o-' + d + '" value="' + (w ? w.open : '12:00') + '"><input type="time" name="c-' + d + '" value="' + (w ? w.close : '23:00') + '"><label class="check" style="margin:0"><input type="checkbox" name="x-' + d + '"' + (w ? '' : ' checked') + '> Closed</label>'; }).join('') + '</div></div>' +
      '<div class="panel"><h2>Delivery zones</h2><p class="muted">Postcode districts are the first half of a postcode (e.g. NN2). Separate with commas.</p><table class="tbl" id="zt"><thead><tr><th>Zone name</th><th>Districts</th><th>Fee £</th><th>Min order £</th><th>Free over £</th><th>Active</th><th></th></tr></thead><tbody>' +
      s.zones.map(zoneRow).join('') + '</tbody></table><button type="button" class="btn btn-ghost btn-sm" id="addZone" style="margin-top:10px">+ Add zone</button></div>' +
      '<div class="panel"><h2>Automatic offer</h2><div class="form-grid"><label class="check full"><input type="checkbox" name="aoActive"' + (s.autoOffer && s.autoOffer.active ? ' checked' : '') + '> Enabled</label>' + f('aoPercent', 'Percent off', s.autoOffer ? s.autoOffer.percent : 10, 'number') + f('aoMin', 'Minimum subtotal (£)', s.autoOffer ? s.autoOffer.minSubtotal : 25, 'number') + f('aoLabel', 'Label shown to customers', s.autoOffer ? s.autoOffer.label : '', 'text', 'full') + '</div></div>' +
      '<div class="panel"><h2>Promo codes</h2><table class="tbl" id="pt"><thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min £</th><th>First order</th><th>Only for</th><th>Expires</th><th>Label</th><th>Active</th><th></th></tr></thead><tbody>' + (s.promos || []).map(promoRow).join('') + '</tbody></table><button type="button" class="btn btn-ghost btn-sm" id="addPromo" style="margin-top:10px">+ Add promo code</button></div>' +
      '<div style="position:sticky;bottom:12px;display:flex;justify-content:flex-end"><button class="btn" type="submit" style="box-shadow:var(--sh-3)">Save all settings</button></div></form>' +
'';
  };
  function zoneRow(z) { return '<tr><td><input data-z="name" value="' + esc(z.name) + '" style="width:100%"></td><td><input data-z="districts" value="' + esc((z.districts || []).join(', ')) + '"></td><td><input data-z="fee" type="number" step="0.01" min="0" value="' + z.fee + '"></td><td><input data-z="minOrder" type="number" step="0.01" min="0" value="' + z.minOrder + '"></td><td><input data-z="freeOver" type="number" step="0.01" min="0" value="' + (z.freeOver || '') + '"></td><td><input data-z="active" type="checkbox"' + (z.active !== false ? ' checked' : '') + '></td><td><button type="button" class="link-btn" data-rm>Remove</button></td></tr>'; }
  function promoRow(p) { return '<tr><td><input data-p="code" value="' + esc(p.code) + '" style="width:110px;text-transform:uppercase"></td><td><select data-p="type"><option value="percent"' + (p.type === 'percent' ? ' selected' : '') + '>%</option><option value="fixed"' + (p.type === 'fixed' ? ' selected' : '') + '>£</option></select></td><td><input data-p="value" type="number" step="0.01" min="0" value="' + p.value + '" style="width:70px"></td><td><input data-p="minSubtotal" type="number" step="0.01" min="0" value="' + (p.minSubtotal || 0) + '" style="width:70px"></td><td><input data-p="firstOrderOnly" type="checkbox"' + (p.firstOrderOnly ? ' checked' : '') + '></td><td><select data-p="mode"><option value="">Any</option><option value="delivery"' + (p.mode === 'delivery' ? ' selected' : '') + '>Delivery</option><option value="collection"' + (p.mode === 'collection' ? ' selected' : '') + '>Collection</option></select></td><td><input data-p="expires" type="date" value="' + esc(p.expires || '') + '"></td><td><input data-p="label" value="' + esc(p.label || '') + '"></td><td><input data-p="active" type="checkbox"' + (p.active !== false ? ' checked' : '') + '></td><td><button type="button" class="link-btn" data-rm>Remove</button></td></tr>'; }
  R['shop-settings_after'] = function () {

    $('#addZone').addEventListener('click', function () { $('#zt tbody').insertAdjacentHTML('beforeend', zoneRow({ name: 'New zone', districts: [], fee: 0, minOrder: 0, active: true })); });
    $('#addPromo').addEventListener('click', function () { $('#pt tbody').insertAdjacentHTML('beforeend', promoRow({ code: '', type: 'percent', value: 10, active: true })); });
    $('#setForm').addEventListener('click', function (e) { if (e.target.hasAttribute('data-rm')) e.target.closest('tr').remove(); });
    $('#setForm').addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target.elements, s = clone(D.settings), errs = [];
      ['name', 'tagline', 'phone', 'email', 'addressLine', 'postcode', 'city', 'announcement', 'pauseMessage'].forEach(function (k) { s[k] = f[k].value.trim(); });
      ['collectionMins', 'deliveryMins', 'collectionMinOrder'].forEach(function (k) { s[k] = Math.max(0, Number(f[k].value) || 0); });
      s.serviceFee = 0;
      ['legalName', 'companyNumber', 'vatNumber', 'fhrsUrl'].forEach(function (k) { s[k] = f[k].value.trim(); });
      s.fhrsRating = f.fhrsRating.value;
      if (s.fhrsUrl && !/^https:\/\/ratings\.food\.gov\.uk\//.test(s.fhrsUrl)) errs.push('The hygiene rating link must start with https://ratings.food.gov.uk/');
      s.halal = f.halal.checked; s.acceptCash = f.acceptCash.checked; s.acceptCard = f.acceptCard.checked;
      if (!P.normalisePhone(s.phone)) errs.push('Phone number is not a valid UK number.');
      if (!P.validEmail(s.email)) errs.push('Email address is not valid.');
      if (!s.acceptCash && !s.acceptCard) errs.push('Accept at least one payment method.');
      s.hours = {};
      ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach(function (d) { s.hours[d] = f['x-' + d].checked ? [] : [{ open: f['o-' + d].value || '12:00', close: f['c-' + d].value || '23:00' }]; });
      s.zones = $$('#zt tbody tr').map(function (tr, i) { var g = function (k) { return $('[data-z=' + k + ']', tr); }; return { id: 'z' + (i + 1), name: g('name').value.trim() || 'Zone ' + (i + 1), districts: g('districts').value.toUpperCase().split(/[\s,]+/).filter(Boolean), fee: Number(g('fee').value) || 0, minOrder: Number(g('minOrder').value) || 0, freeOver: Number(g('freeOver').value) || null, active: g('active').checked }; });
      s.zones.forEach(function (z) { z.districts.forEach(function (d) { if (!/^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(d)) errs.push('“' + d + '” is not a valid postcode district.'); }); });
      s.autoOffer = { active: f.aoActive.checked, percent: Math.min(90, Number(f.aoPercent.value) || 0), minSubtotal: Number(f.aoMin.value) || 0, label: f.aoLabel.value.trim() };
      var seen = {};
      s.promos = $$('#pt tbody tr').map(function (tr) { var g = function (k) { return $('[data-p=' + k + ']', tr); }; return { code: g('code').value.trim().toUpperCase(), type: g('type').value, value: Number(g('value').value) || 0, minSubtotal: Number(g('minSubtotal').value) || 0, firstOrderOnly: g('firstOrderOnly').checked, mode: g('mode').value || undefined, expires: g('expires').value || undefined, label: g('label').value.trim(), active: g('active').checked }; }).filter(function (p) { return p.code; });
      s.promos.forEach(function (p) { if (!/^[A-Z0-9]{3,20}$/.test(p.code)) errs.push('Promo code “' + p.code + '” must be 3–20 letters/numbers.'); if (seen[p.code]) errs.push('Duplicate promo code ' + p.code + '.'); seen[p.code] = 1; if (p.type === 'percent' && p.value > 90) errs.push(p.code + ': percent must be 90 or less.'); });
      if (errs.length) { openModal('<div class="modal-body"><h2>Please fix these</h2>' + errs.map(function (x) { return '<div class="alert err">' + esc(x) + '</div>'; }).join('') + '</div><div class="modal-foot"><button class="btn" data-close-m>OK</button></div>'); return; }
      D.settings = s; D.saveSettings().then(function () { toast('Settings saved'); chrome(); }).catch(function (er) { toast(er.message); });
    });
  };

  /* ================= reports ================= */
  var repRange = '7';
  R.reports = function () {
    var cutoff = Date.now() - Number(repRange) * 86400000;
    var os = D.orders.filter(function (o) { return new Date(o.createdAt).getTime() >= cutoff && ['cancelled', 'rejected', 'awaiting_payment'].indexOf(o.status) === -1; });
    var rev = os.reduce(function (a, o) { return a + o.total; }, 0);
    var del = os.filter(function (o) { return o.mode === 'delivery'; }).length;
    var items = {}; os.forEach(function (o) { o.lines.forEach(function (l) { items[l.name] = items[l.name] || { q: 0, v: 0 }; items[l.name].q += l.qty; items[l.name].v += l.total; }); });
    var top = Object.keys(items).map(function (k) { return [k, items[k]]; }).sort(function (a, b) { return b[1].q - a[1].q; }).slice(0, 10);
    var byHour = new Array(24).fill(0); os.forEach(function (o) { byHour[Math.floor(P.londonParts(new Date(o.createdAt)).minutes / 60)] += o.total; });
    var mx = Math.max.apply(null, byHour) || 1;
    var promos = {}; os.forEach(function (o) { if (o.promoCode) promos[o.promoCode] = (promos[o.promoCode] || 0) + 1; });
    return '<div class="toolbar"><select id="rr"><option value="1"' + (repRange === '1' ? ' selected' : '') + '>Last 24 hours</option><option value="7"' + (repRange === '7' ? ' selected' : '') + '>Last 7 days</option><option value="30"' + (repRange === '30' ? ' selected' : '') + '>Last 30 days</option><option value="365"' + (repRange === '365' ? ' selected' : '') + '>Last 12 months</option></select><span class="muted">Excludes cancelled and unpaid orders.</span></div>' +
      '<div class="stats">' + stat('Orders', os.length) + stat('Revenue', money(rev)) + stat('Average order', money(os.length ? rev / os.length : 0)) + stat('Delivery / collection', del + ' / ' + (os.length - del)) + '</div>' +
      '<div class="panel"><h2>Sales by hour of day</h2><div class="bars" style="margin-bottom:24px">' + byHour.map(function (v, h) { return '<div style="height:' + (v / mx * 100) + '%" data-v="' + money(v) + '"><span>' + (h % 3 === 0 ? h : '') + '</span></div>'; }).join('') + '</div></div>' +
      '<div class="info-grid"><div class="panel"><h2>Top dishes</h2><table class="tbl"><thead><tr><th>Dish</th><th>Sold</th><th>Sales</th></tr></thead><tbody>' + (top.map(function (t) { return '<tr><td>' + esc(t[0]) + '</td><td>' + t[1].q + '</td><td>' + money(t[1].v) + '</td></tr>'; }).join('') || '<tr><td colspan="3" class="empty-col">No sales yet</td></tr>') + '</tbody></table></div>' +
      '<div class="panel"><h2>Promo code use</h2><table class="tbl"><thead><tr><th>Code</th><th>Orders</th></tr></thead><tbody>' + (Object.keys(promos).map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + promos[k] + '</td></tr>'; }).join('') || '<tr><td colspan="2" class="empty-col">No promo codes used</td></tr>') + '</tbody></table></div></div>';
  };
  R.reports_after = function () { $('#rr').addEventListener('change', function () { repRange = this.value; render(); }); };

  R.messages = function () {
    return '<div class="panel">' + (D.messages.length ? '<table class="tbl"><thead><tr><th>Received</th><th>From</th><th>Topic</th><th>Message</th></tr></thead><tbody>' + D.messages.map(function (m) { return '<tr><td>' + new Date(m.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) + '</td><td><b>' + esc(m.name) + '</b><br><a href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a></td><td>' + esc(m.topic) + '</td><td style="white-space:pre-wrap">' + esc(m.message) + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty-col">No messages yet. Messages from the website contact form appear here.</div>') + '</div>';
  };

  /* ================= my account ================= */
  R.account = function () {
    var me = D.me || {};
    return '<div class="panel"><h2>' + esc(me.name) + '</h2><p>' + roleBadge(me.role) + ' <span class="muted">Signed in as <b>' + esc(me.username) + '</b></span></p><p class="muted">' + esc((ROLE_INFO[me.role] || ['', ''])[1]) + '.</p></div>' +
      '<div class="panel"><h2>Change my password</h2>' + (D.mode === 'api' ? '<form id="pwForm" class="form-grid" novalidate><div class="field"><label for="pwCur">Current password</label><input id="pwCur" type="password" autocomplete="current-password"></div><div class="field"><label for="pwNew">New password (10+ characters)</label><input id="pwNew" type="password" autocomplete="new-password" minlength="10"></div><div class="full"><button class="btn btn-dark" type="submit">Change password</button> <span class="muted" style="font-size:.85rem">Your other signed-in devices will be signed out.</span><div id="pwMsg" style="margin-top:10px"></div></div></form>' : '<p class="muted">Password changes work on the live server. Demo passwords are fixed.</p>') + '</div>';
  };
  R.account_after = function () {
    var pf = $('#pwForm');
    if (pf) pf.addEventListener('submit', function (e) {
      e.preventDefault(); var msg = $('#pwMsg');
      if ($('#pwNew').value.length < 10) { msg.innerHTML = '<div class="alert err">New password must be 10 or more characters.</div>'; return; }
      D.req('api/admin/password', { current: $('#pwCur').value, next: $('#pwNew').value }).then(function () { pf.reset(); msg.innerHTML = '<div class="alert ok">Password changed.</div>'; }).catch(function (er) { msg.innerHTML = '<div class="alert err">' + esc(er.message) + '</div>'; });
    });
  };

  /* ================= staff & access (owner) ================= */
  var PERM_LABEL = [['orders.view', 'See live orders and history'], ['orders.update', 'Accept, cook, complete or cancel orders'], ['menu.stock', 'Mark dishes sold out'], ['menu.edit', 'Edit dishes, prices, photos, categories'], ['settings.edit', 'Hours, delivery zones, offers, pause ordering'], ['reports.view', 'Sales reports'], ['messages.view', 'Contact-form messages'], ['users.manage', 'Add staff, change roles, reset passwords'], ['audit.view', 'Activity log']];
  var staffList = null;
  R.staff = function () {
    var users = D.mode === 'api' ? (staffList || []) : Object.keys(DEMO_USERS).map(function (k) { return DEMO_USERS[k].user; });
    return '<div class="panel"><div class="toolbar"><h2 style="margin:0;flex:1">Staff accounts</h2>' + (D.mode === 'api' ? '<button class="btn btn-sm" id="addUser">+ Add staff member</button>' : '') + '</div>' +
      (D.mode === 'api' ? '' : '<div class="alert">Demo mode shows three example accounts. On the live server the owner adds, edits and removes real staff here.</div>') +
      '<table class="tbl" id="userTbl"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Active</th><th>Last sign-in</th><th></th></tr></thead><tbody>' +
      users.map(function (u) {
        var me = D.me && u.id === D.me.id, live = D.mode === 'api';
        return '<tr class="' + (u.active === false ? 'inactive' : '') + '"><td><b>' + esc(u.name) + '</b>' + (me ? ' <span class="muted">(you)</span>' : '') + '</td><td>' + esc(u.username) + '</td><td>' + (live && !me ? '<select data-role="' + esc(u.id) + '" aria-label="Role for ' + esc(u.name) + '">' + Object.keys(ROLE_INFO).map(function (r) { return '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + ROLE_INFO[r][0] + '</option>'; }).join('') + '</select>' : roleBadge(u.role)) + '</td>' +
          '<td>' + (live && !me ? '<label class="switch"><input type="checkbox" data-active="' + esc(u.id) + '"' + (u.active !== false ? ' checked' : '') + ' aria-label="' + esc(u.name) + ' active"><span></span></label>' : (u.active !== false ? 'Yes' : 'No')) + '</td>' +
          '<td>' + (u.lastLogin ? new Date(u.lastLogin).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '<span class="muted">Never</span>') + '</td>' +
          '<td>' + (live && !me ? '<button class="btn btn-ghost btn-sm" data-reset="' + esc(u.id) + '">Reset password</button> <button class="btn btn-ghost btn-sm" data-deluser="' + esc(u.id) + '" style="color:var(--err)">Remove</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table><p class="muted" style="font-size:.85rem;margin-top:12px">Changing someone\u2019s role, switching them off or resetting their password signs them out at once. There is always at least one active owner.</p></div>' +
      '<div class="panel"><h2>What each role can do</h2><table class="perm-grid"><thead><tr><th>Permission</th>' + Object.keys(ROLE_INFO).map(function (r) { return '<th>' + ROLE_INFO[r][0] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      PERM_LABEL.map(function (p) { return '<tr><td>' + p[1] + '</td>' + Object.keys(ROLE_PERMS).map(function (r) { var y = ROLE_PERMS[r].indexOf(p[0]) !== -1; return '<td class="' + (y ? 'y' : 'n') + '">' + (y ? '\u2713' : '\u2014') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  };
  R.staff_after = function () {
    if (D.mode !== 'api') return;
    if (staffList === null) { D.req('api/admin/users').then(function (j) { staffList = j.users; render(); }).catch(function (e) { toast(e.message); }); }
    var reload = function (msg) { return D.req('api/admin/users').then(function (j) { staffList = j.users; if (msg) toast(msg); render(); }); };
    var fail = function (e) { toast(e.message); reload(); };
    $('#userTbl').addEventListener('change', function (e) {
      var t = e.target, id;
      if ((id = t.getAttribute('data-role'))) D.req('api/admin/users/' + id, { role: t.value }, 'PATCH').then(function () { return reload('Role changed'); }).catch(fail);
      if ((id = t.getAttribute('data-active'))) D.req('api/admin/users/' + id, { active: t.checked }, 'PATCH').then(function () { return reload(t.checked ? 'Account switched on' : 'Account switched off'); }).catch(fail);
    });
    $('#userTbl').addEventListener('click', function (e) {
      var t = e.target, id;
      if ((id = t.getAttribute('data-deluser'))) confirmBox('Remove this staff account?', function () { D.req('api/admin/users/' + id, undefined, 'DELETE').then(function () { return reload('Account removed'); }).catch(fail); });
      if ((id = t.getAttribute('data-reset'))) {
        openModal('<form id="resetForm" style="display:contents" novalidate><div class="modal-body"><h2>Reset password</h2><div class="field"><label for="rpw">New password (10+ characters)</label><input id="rpw" type="text" autocomplete="off" minlength="10"></div><p class="muted">Give this password to the person. They can change it in \u201cMy account\u201d.</p><div id="rMsg"></div></div><div class="modal-foot"><button type="button" class="btn btn-ghost" data-close-m>Cancel</button><button class="btn" type="submit">Set password</button></div></form>');
        $('#resetForm').addEventListener('submit', function (ev) { ev.preventDefault(); D.req('api/admin/users/' + id, { password: $('#rpw').value }, 'PATCH').then(function () { closeModal(); reload('Password reset'); }).catch(function (er) { $('#rMsg').innerHTML = '<div class="alert err">' + esc(er.message) + '</div>'; }); });
      }
    });
    var add = $('#addUser');
    if (add) add.addEventListener('click', function () {
      openModal('<form id="userForm" style="display:contents" novalidate><div class="modal-body"><h2>Add a staff member</h2><div class="form-grid"><div class="field"><label for="uName">Full name</label><input id="uName" autocomplete="off"></div><div class="field"><label for="uUser">Username</label><input id="uUser" autocomplete="off" autocapitalize="none" placeholder="e.g. sara.k"></div>' +
        '<div class="field"><label for="uRole">Role</label><select id="uRole">' + Object.keys(ROLE_INFO).map(function (r) { return '<option value="' + r + '"' + (r === 'staff' ? ' selected' : '') + '>' + ROLE_INFO[r][0] + ' \u2014 ' + ROLE_INFO[r][1] + '</option>'; }).join('') + '</select></div><div class="field"><label for="uPw">Starting password (10+ characters)</label><input id="uPw" type="text" autocomplete="off"></div></div><div id="uMsg" style="margin-top:10px"></div></div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-ghost" data-close-m>Cancel</button><button class="btn" type="submit">Create account</button></div></form>');
      $('#userForm').addEventListener('submit', function (ev) {
        ev.preventDefault();
        D.req('api/admin/users', { name: $('#uName').value, username: $('#uUser').value, role: $('#uRole').value, password: $('#uPw').value }).then(function () { closeModal(); reload('Staff account created'); }).catch(function (er) { $('#uMsg').innerHTML = '<div class="alert err">' + esc(er.message) + '</div>'; });
      });
    });
  };

  /* ================= activity log (owner) ================= */
  var ACT = { login: 'Signed in', logout: 'Signed out', 'login.failed': 'Wrong password', 'password.changed': 'Changed own password', 'user.created': 'Added staff account', 'user.updated': 'Changed staff account', 'user.deleted': 'Removed staff account', 'order.status': 'Order status', 'menu.saved': 'Saved menu', 'menu.stock': 'Stock change', 'settings.saved': 'Saved settings', 'orders.paused': 'Paused online orders', 'orders.resumed': 'Resumed online orders' };
  var auditRows = null, auditQ = '';
  function detailText(d) { if (!d) return ''; try { var o = JSON.parse(d); return Object.keys(o).map(function (k) { return k + ': ' + o[k]; }).join(' \u00b7 '); } catch (e) { return d; } }
  R.activity = function () {
    if (D.mode !== 'api') return '<div class="panel"><h2>Activity log</h2><p class="muted">On the live server every sign-in, wrong password, order change, menu or settings change and staff change is recorded here with the person\u2019s name, time and IP address.</p></div>';
    return '<div class="panel"><div class="toolbar"><input id="aq" placeholder="Filter by person, action or order" value="' + esc(auditQ) + '" style="flex:1;min-width:220px"><button class="btn btn-ghost btn-sm" id="aRefresh">Refresh</button></div><div id="auditTbl">' + (auditRows ? '' : '<p class="muted">Loading\u2026</p>') + '</div></div>';
  };
  R.activity_after = function () {
    if (D.mode !== 'api') return;
    var draw = function () {
      var q = auditQ.toLowerCase(), rows = (auditRows || []).filter(function (e) { return !q || (e.user + ' ' + e.action + ' ' + (ACT[e.action] || '') + ' ' + e.detail).toLowerCase().indexOf(q) !== -1; }).slice(0, 400);
      $('#auditTbl').innerHTML = '<table class="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th><th>IP</th></tr></thead><tbody>' + (rows.map(function (e) { return '<tr><td>' + new Date(e.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'medium' }) + '</td><td><b>' + esc(e.user) + '</b></td><td' + (e.action === 'login.failed' ? ' style="color:var(--err)"' : '') + '>' + esc(ACT[e.action] || e.action) + '</td><td>' + esc(detailText(e.detail)) + '</td><td class="muted">' + esc(e.ip) + '</td></tr>'; }).join('') || '<tr><td colspan="5" class="empty-col">Nothing yet</td></tr>') + '</tbody></table>';
    };
    var load = function () { D.req('api/admin/audit').then(function (j) { auditRows = j.entries; draw(); }).catch(function (e) { toast(e.message); }); };
    if (auditRows) draw(); load();
    $('#aq').addEventListener('input', function () { auditQ = this.value; draw(); });
    $('#aRefresh').addEventListener('click', load);
  };

  /* ================= modal + global handlers ================= */
  function openModal(html) { $('#admModal').innerHTML = html; $('#admModalBg').classList.add('open'); }
  function closeModal() { $('#admModalBg').classList.remove('open'); }
  function confirmBox(msg, ok, withReason) {
    openModal('<div class="modal-body"><h2>' + esc(msg) + '</h2>' + (withReason ? '<div class="field"><label for="reason">Reason (shown to the customer)</label><input id="reason" value="Sorry, we can’t fulfil this order right now."></div>' : '') + '</div><div class="modal-foot"><button class="btn btn-ghost" data-close-m>Back</button><button class="btn" id="okBtn">Confirm</button></div>');
    $('#okBtn').addEventListener('click', function () { var r = withReason ? $('#reason').value : null; closeModal(); ok(r); });
  }
  $('#admModalBg').addEventListener('click', function (e) { if (e.target.id === 'admModalBg' || e.target.hasAttribute('data-close-m')) closeModal(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-st],[data-print],[data-view]'); if (!t) return;
    var find = function (id) { return D.orders.filter(function (o) { return o.id === id; })[0]; };
    if (t.hasAttribute('data-print')) { printTicket(find(t.getAttribute('data-print'))); return; }
    if (t.hasAttribute('data-view')) { openModal(orderDetail(find(t.getAttribute('data-view')))); return; }
    var id = t.getAttribute('data-id'), st = t.getAttribute('data-st');
    var go = function (reason) { t.disabled = true; D.updateOrder(id, { status: st, cancelReason: reason || undefined }).then(function () { toast(id + ' → ' + LABEL[st]); closeModal(); render(); }).catch(function (er) { t.disabled = false; toast(er.message); }); };
    if (st === 'cancelled' || st === 'rejected') confirmBox((st === 'rejected' ? 'Reject ' : 'Cancel ') + id + '?', go, true); else go();
  });

  /* ================= polling ================= */
  var known = null;
  function poll() {
    D.pollOrders().then(function () {
      var ids = D.orders.filter(function (o) { return o.status === 'received'; }).map(function (o) { return o.id; });
      if (known && ids.some(function (i) { return known.indexOf(i) === -1; })) { beep(); toast('New order received!'); }
      known = ids;
      var t = tab();
      if (t === 'orders' && !$('#admModalBg').classList.contains('open')) render(); else chrome();
    }).catch(function () {});
  }
  window.addEventListener('storage', function (e) { if (D.mode === 'demo' && (e.key === 'sh_orders' || e.key === 'sh_messages')) poll(); });

  /* ================= boot ================= */
  var started = false;
  function start() {
    D.load().then(function () {
      $('#login').hidden = true; $('#app').hidden = false; render();
      known = D.orders.filter(function (o) { return o.status === 'received'; }).map(function (o) { return o.id; });
      if (!started) { started = true; setInterval(poll, D.mode === 'api' ? 5000 : 4000); }
    }).catch(function (e) { $('#loginMsg').innerHTML = '<div class="alert err">' + esc(e.message) + '</div>'; showLogin(); });
  }
  D.detect().then(function () { if (D.token && (D.mode === 'api' || D.token === 'demo')) start(); else showLogin(); });
})();
