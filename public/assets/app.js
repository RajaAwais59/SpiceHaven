/* SpiceHaven — customer ordering app (vanilla JS, no build step) */
(function () {
  'use strict';
  var P = window.SHPricing, ART = window.SHArt, SEED = window.SHSeed;
  var money = P.money;

  /* ================= helpers ================= */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(id, cls) { return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>'; }
  var ls = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  };
  function telHref(p) { return 'tel:' + String(p).replace(/[^0-9+]/g, ''); }
  function displayPhone(p) { var n = P.normalisePhone(p); return n ? n.replace(/^(\d{5})(\d{6})$/, '$1 $2') : p; }
  function fetchT(url, opts, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 8000);
    opts = opts || {}; if (ctl) opts.signal = ctl.signal;
    return fetch(url, opts).finally(function () { clearTimeout(t); });
  }
  function api(path, body, method) {
    return fetchT(path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, 15000)
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong. Please try again.'); e.data = j; throw e; } return j; }); });
  }
  function toast(msg) {
    var t = $('#toast'); $('span', t).textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function randomCode(n) { var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; var buf = new Uint32Array(n); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(buf) : buf.forEach(function (_, i) { buf[i] = Math.random() * 1e9; }); for (var i = 0; i < n; i++) s += a[buf[i] % a.length]; return s; }

  /* ================= data store (API when served by the Node server, demo otherwise) ================= */
  var Store = {
    mode: 'demo', menu: null, settings: null, payments: { card: false },
    init: function () {
      var self = this;
      return fetchT('api/health', {}, 1500).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (h) {
        if (h && h.app === 'spicehaven') {
          self.mode = 'api'; self.payments = h.payments || {};
          return Promise.all([api('api/menu'), api('api/settings')]).then(function (r) { self.menu = r[0]; self.settings = r[1]; });
        }
        self.menu = ls.get('sh_menu', null) || SEED.menu;
        self.settings = ls.get('sh_settings', null) || SEED.settings;
        self.payments = { card: false, demo: true };
      });
    },
    refresh: function () {
      if (this.mode === 'api') { var self = this; return Promise.all([api('api/menu'), api('api/settings')]).then(function (r) { self.menu = r[0]; self.settings = r[1]; }).catch(function () {}); }
      this.menu = ls.get('sh_menu', null) || SEED.menu; this.settings = ls.get('sh_settings', null) || SEED.settings; return Promise.resolve();
    },
    isReturning: function (phone) {
      var n = P.normalisePhone(phone); if (!n) return ls.get('sh_my_orders', []).length > 0;
      return ls.get('sh_orders', []).concat(ls.get('sh_my_orders', [])).some(function (o) { return o.phone === n || (o.customer && o.customer.phone === n); });
    },
    placeOrder: function (payload) {
      if (this.mode === 'api') return api('api/orders', payload);
      // DEMO: same validation as the server, stored in this browser only
      var s = this.settings, m = this.menu;
      return new Promise(function (resolve, reject) {
        var q = P.quote(payload, m, s, { requirePostcode: true, isReturning: Store.isReturning(payload.customer.phone) });
        var errs = q.errors.slice();
        if (!P.slotIsValid(payload.slot, s, q.mode)) errs.push('That time slot is no longer available. Please pick another.');
        if (payload.payment !== 'cash') errs.push('Card payments are only available on the live site.');
        if (payload.website) errs.push('Invalid request.');
        if (errs.length) { var e = new Error(errs[0]); e.data = { errors: errs }; return reject(e); }
        var orders = ls.get('sh_orders', []);
        var now = new Date().toISOString();
        var order = {
          id: 'SH-' + randomCode(6), token: randomCode(16), createdAt: now, status: 'received', history: [{ status: 'received', at: now }],
          mode: q.mode, slot: payload.slot, customer: { name: payload.customer.name.trim(), phone: P.normalisePhone(payload.customer.phone), email: payload.customer.email.trim() },
          address: q.mode === 'delivery' ? { line1: payload.address.line1, line2: payload.address.line2 || '', town: payload.address.town || 'Northampton', postcode: q.zone.postcode } : null,
          instructions: String(payload.instructions || '').slice(0, 300), lines: q.lines, subtotal: q.subtotal, discount: q.discount, discountLabel: q.discountLabel,
          deliveryFee: q.deliveryFee, serviceFee: q.serviceFee, total: q.total, promoCode: q.promo && q.promo.ok ? q.promo.code : '',
          payment: { method: 'cash', status: 'due' }, marketing: !!payload.marketing, zone: q.zone, demo: true
        };
        orders.unshift(order); ls.set('sh_orders', orders.slice(0, 500));
        setTimeout(function () { resolve({ order: order, token: order.token }); }, 500);
      });
    },
    getOrder: function (id, token, phone) {
      if (this.mode === 'api') return api('api/orders/' + encodeURIComponent(id) + '?' + (token ? 'token=' + encodeURIComponent(token) : 'phone=' + encodeURIComponent(phone || '')));
      var o = ls.get('sh_orders', []).filter(function (x) { return x.id === String(id).toUpperCase().trim(); })[0];
      if (!o || (token ? o.token !== token : o.customer.phone !== P.normalisePhone(phone))) return Promise.reject(new Error('We couldn’t find an order with those details.'));
      return Promise.resolve({ order: o });
    }
  };

  /* ================= basket ================= */
  var Cart = {
    s: ls.get('sh_cart', { mode: 'delivery', postcode: '', lines: [], promo: '' }),
    save: function () { ls.set('sh_cart', this.s); renderBasketAll(); },
    count: function () { return this.s.lines.reduce(function (a, l) { return a + l.qty; }, 0); },
    add: function (itemId, choices, qty, note) {
      var key = P.lineKey(itemId, choices) + '|' + (note || '');
      var ex = this.s.lines.filter(function (l) { return l.key === key; })[0];
      if (ex) ex.qty = Math.min(50, ex.qty + qty); else this.s.lines.push({ key: key, itemId: itemId, choices: choices, qty: qty, note: note || '' });
      this.save();
    },
    setQty: function (key, qty) {
      this.s.lines = this.s.lines.map(function (l) { if (l.key === key) l.qty = qty; return l; }).filter(function (l) { return l.qty > 0; });
      this.save();
    },
    clear: function () { this.s.lines = []; this.s.promo = ''; this.save(); },
    quote: function (extra) {
      var input = Object.assign({ lines: this.s.lines, mode: this.s.mode, postcode: this.s.postcode, promoCode: this.s.promo }, extra || {});
      return P.quote(input, Store.menu, Store.settings, { isReturning: Store.isReturning(extra && extra.phone) });
    }
  };

  /* ================= header / chrome ================= */
  function renderChrome() {
    var s = Store.settings;
    var st = P.openStatus(s);
    var pill = $('#statusPill'); pill.classList.toggle('open', st.open); $('span', pill).textContent = st.label; pill.title = st.detail;
    $('#announce').innerHTML = esc(s.announcement || '').replace(/(WELCOME10|HAVEN5|COLLECT20|£\d+)/g, '<b>$1</b>');
    $('#announce').hidden = !s.announcement;
    $$('#hdrPhone, #ftrPhone').forEach(function (a) { a.href = telHref(s.phone); });
    $('#hdrPhone span').textContent = displayPhone(s.phone);
    $('#ftrPhone').textContent = s.phone;
    $('#ftrEmail').href = 'mailto:' + s.email; $('#ftrEmail').textContent = s.email;
    $('#ftrAddr').textContent = addressText();
    var tl = $('#ftrTrader'); if (tl) { tl.innerHTML = traderLine(); tl.hidden = !tl.innerHTML; }
    var fh = $('#ftrFhrs'); if (fh) { fh.hidden = !s.fhrsRating; if (s.fhrsRating) { fh.innerHTML = '<a href="' + esc(s.fhrsUrl || 'https://ratings.food.gov.uk/') + '" target="_blank" rel="noopener">Food hygiene rating: <b>' + esc(s.fhrsRating) + '</b></a>'; } }
    $('#ftrTag').textContent = s.tagline;
    $('#yr').textContent = new Date().getFullYear();
    $('.pay-icons').innerHTML = (Store.payments.card && s.acceptCard ? '<span>VISA</span><span>MASTERCARD</span><span>AMEX</span><span>APPLE PAY</span>' : '') + (s.acceptCash !== false ? '<span>Cash on delivery</span>' : '');
    try { var ld = JSON.parse($('#ld').textContent); ld.telephone = s.phone; ld.email = s.email; ld.address.streetAddress = s.addressLine || undefined; ld.address.postalCode = s.postcode || undefined; ld.openingHoursSpecification = hoursLD(); $('#ld').textContent = JSON.stringify(ld); } catch (e) {}
  }
  function traderLine() {
    var s = Store.settings, bits = [];
    if (s.legalName) bits.push(esc(s.name) + ' is a trading name of ' + esc(s.legalName));
    if (s.addressLine) bits.push(esc(addressText()));
    if (s.companyNumber) bits.push('Company no. ' + esc(s.companyNumber));
    if (s.vatNumber) bits.push('VAT no. ' + esc(s.vatNumber));
    return bits.join(' \u00b7 ');
  }
  function addressText() { var s = Store.settings; return [s.addressLine, s.city, s.postcode].filter(Boolean).join(', ') + (s.addressLine ? '' : ', United Kingdom'); }
  function hoursLD() {
    var map = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }, out = [];
    Object.keys(map).forEach(function (d) { (Store.settings.hours[d] || []).forEach(function (w) { out.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: map[d], opens: w.open, closes: w.close }); }); });
    return out;
  }

  /* ================= item card ================= */
  function fromPrice(item) {
    var sizes = (item.options || []).filter(function (g) { return g.replacesPrice; })[0];
    if (sizes) { var min = Math.min.apply(null, sizes.choices.map(function (c) { return c.price; })); return '<small>from</small>' + money(min); }
    return money(item.price);
  }
  function chilliIcons(n) { return n ? ' <span class="chili" title="Spice level ' + n + ' of 3" aria-label="Spice level ' + n + ' of 3">' + new Array(n + 1).join('🌶️') + '</span>' : ''; }
  var TAGLABEL = { popular: 'Popular', signature: 'Signature', new: 'New', veg: 'Vegetarian', halal: 'Halal', sharing: 'Sharing', value: 'Best value' };
  function needsChoice(item) { return (item.options || []).some(function (g) { return g.required; }); }
  function inCart(id) { return Cart.s.lines.filter(function (l) { return l.itemId === id; }).reduce(function (a, l) { return a + l.qty; }, 0); }
  function itemCard(item) {
    var sold = item.available === false, n = inCart(item.id);
    var tags = (item.tags || []).filter(function (t) { return t !== 'halal'; }).slice(0, 2).map(function (t) { return '<span class="tag ' + esc(t) + '">' + esc(TAGLABEL[t] || t) + '</span>'; }).join('');
    if (sold) tags = '<span class="tag">Sold out</span>';
    var priceTxt = fromPrice(item).replace(/<[^>]+>/g, ' ').trim();
    return '<article class="item' + (sold ? ' soldout' : '') + '">' +
      '<button class="item-hit" data-item="' + esc(item.id) + '"' + (sold ? ' disabled' : '') + ' aria-label="' + esc(item.name) + ', ' + esc(priceTxt) + (sold ? ', sold out' : ', view details') + '"></button>' +
      '<div class="ph"><img loading="lazy" alt="" src="' + ART.imageFor(item) + '"><div class="tags">' + tags + '</div><span class="incart" data-incart="' + esc(item.id) + '"' + (n ? '' : ' hidden') + '>' + n + ' in basket</span></div>' +
      '<div class="body"><h3>' + esc(item.name) + chilliIcons(item.spice) + '</h3><p>' + esc(item.desc) + '</p>' +
      '<div class="foot"><span class="price">' + fromPrice(item) + '</span>' + (sold ? '' : '<button class="add" ' + (needsChoice(item) ? 'data-item' : 'data-quick') + '="' + esc(item.id) + '" aria-label="' + (needsChoice(item) ? 'Choose options for ' : 'Add ') + esc(item.name) + '">' + icon('plus') + '</button>') + '</div></div></article>';
  }

  /* ================= views ================= */
  var V = {};

  V.home = function () {
    var s = Store.settings, m = Store.menu;
    var popular = m.items.filter(function (i) { return (i.tags || []).indexOf('popular') !== -1 && i.available !== false; }).slice(0, 8);
    var sig = P.findItem(m, 'burger-fire') || m.items.filter(function (i) { return (i.tags || []).indexOf('signature') !== -1 && i.available !== false; })[0] || m.items[0];
    var spot = P.findItem(m, 'deal-family') || m.items.filter(function (i) { return (i.tags || []).indexOf('sharing') !== -1; })[0] || m.items[0];
    var welcome = (s.promos || []).filter(function (p) { return p.active !== false && p.firstOrderOnly; })[0];
    var cardOn = Store.payments.card && s.acceptCard;
    var cheapestFree = Math.min.apply(null, (s.zones || []).filter(function (z) { return z.active !== false && z.freeOver; }).map(function (z) { return z.freeOver; }).concat([Infinity]));
    var words = m.categories.filter(function (c) { return c.available !== false; }).map(function (c) { return esc(c.name); });
    var marq = words.concat(words).map(function (w) { return '<span>' + w + '</span><i>✦</i>'; }).join('');
    return '' +
      '<section class="hero2"><div class="hero2-bg" aria-hidden="true"></div><div class="wrap hero2-grid">' +
        '<div class="hero2-copy">' +
          '<div class="hero-badges"><span class="live ' + (P.openStatus(s).open ? 'on' : '') + '"><i></i>' + esc(P.openStatus(s).label) + '</span>' + (s.halal ? '<span>100% Halal</span>' : '') + '<span>' + esc(s.city) + '</span></div>' +
          '<h1><span class="ln"><span>Bold flavour.</span></span><span class="ln"><span class="accent">Served hot.</span></span></h1>' +
          '<p class="lead">Flame-grilled wings, 48-hour dough pizza, smash burgers and tandoori grill. Delivered across ' + esc(s.city) + ', or ready to collect in about ' + esc(s.collectionMins) + ' minutes.</p>' +
          orderBox('hero') +
          '<ul class="hero-proof"><li>' + icon('clock') + ' Ready in ~' + esc(s.collectionMins) + ' min</li>' + (isFinite(cheapestFree) ? '<li>' + icon('bike') + ' Free delivery over \u00a3' + (cheapestFree % 1 ? cheapestFree.toFixed(2) : cheapestFree) + '</li>' : '') + '<li>' + icon(cardOn ? 'card' : 'cash') + (cardOn ? ' Card, Apple Pay or cash' : ' Pay cash on arrival') + '</li></ul>' +
        '</div>' +
        '<div class="hero2-art" aria-hidden="true"><div class="ring"></div><div class="ring r2"></div>' +
          (ART.heroPhoto() ? '<div class="hero-mosaic">' + ['pizza-pepperoni', 'burger-smash', 'wings-peri', 'grill-tikka'].map(function (id, i) { var it = P.findItem(m, id); return it ? '<figure class="hm hm' + i + '" data-id="' + esc(id) + '"><img alt="" src="' + ART.imageFor(it) + '"><figcaption>' + esc(it.name.replace(/\s*\(.*\)\s*$/, '')) + '</figcaption></figure>' : ''; }).join('') + '</div>' :
          '<img class="f f-pizza" alt="" src="' + ART.cutout('pizza', 'pepperoni') + '">' +
          '<img class="f f-burger" alt="" src="' + ART.cutout('burger3') + '">' +
          '<img class="f f-wings" alt="" src="' + ART.cutout('wings') + '">' +
          '<img class="f f-fries" alt="" src="' + ART.cutout('fries2') + '">') +
          (sig ? '<div class="fcard fc1"><img alt="" src="' + ART.imageFor(sig) + '"><span><b>' + esc(sig.name) + '</b><small>Chef’s signature</small></span><em>' + money(sig.price) + '</em></div>' : '') +
          (welcome ? '<div class="fcard fc3"><span class="gift">%</span><span><b>' + esc(welcome.code) + '</b><small>' + esc(welcome.label) + '</small></span></div>' : '') +
        '</div>' +
      '</div></section>' +
      '<div class="marquee-wrap" aria-hidden="true"><div class="marquee"><div class="track">' + marq + marq + '</div></div></div>' +
      '<section class="block"><div class="wrap"><div class="sec-head"><div><span class="eyebrow">Explore the menu</span><h2>What are you craving?</h2></div><a class="btn btn-ghost" href="#menu">Full menu ' + icon('arrow') + '</a></div>' +
        '<div class="cats reveal">' + m.categories.filter(function (c) { return c.available !== false; }).slice(0, 10).map(function (c) { return '<a class="cat-card" href="#menu" data-cat="' + esc(c.id) + '"><img loading="lazy" alt="" src="' + ART.categoryImage(c.id) + '"><span>' + esc(c.name) + '</span></a>'; }).join('') + '</div>' +
      '</div></section>' +
      (spot ? '<section class="block" style="padding-top:0"><div class="wrap"><div class="spot reveal"><div class="spot-art">' + ((window.SHPhotos || {})[spot.id] ? '<img class="spot-photo" alt="" src="' + esc(SHPhotos[spot.id]) + '">' : '<img alt="" src="' + ART.cutout(spot.art || 'bucket') + '">') + '</div><div class="spot-copy"><span class="eyebrow" style="color:var(--saffron)">Deal of the house</span><h2>' + esc(spot.name) + '</h2><p>' + esc(spot.desc) + '</p><div class="spot-row"><span class="spot-price">' + fromPrice(spot) + '</span><button class="btn btn-saffron" data-item="' + esc(spot.id) + '">Add to order ' + icon('arrow') + '</button></div></div></div></div></section>' : '') +
      '<section class="block" style="padding-top:0"><div class="wrap"><div class="sec-head"><div><span class="eyebrow">Fan favourites</span><h2>Our most-loved dishes</h2></div><p class="muted">Start here if it\u2019s your first time.</p></div>' +
        '<div class="grid-items reveal">' + popular.map(itemCard).join('') + '</div></div></section>' +
      '<section class="block" id="offers-sec" style="padding-top:0"><div class="wrap"><div class="sec-head"><div><span class="eyebrow">Offers</span><h2>Deals worth ordering for</h2></div></div>' + offersHtml() + '</div></section>' +
      '<section class="block" style="background:#fff"><div class="wrap"><div class="sec-head"><div><span class="eyebrow">How it works</span><h2>Hot food in three taps</h2></div></div><div class="steps">' +
        '<div class="step"><h3>Pick your favourites</h3><p class="muted">Browse the menu, choose your flavour, size and extras. Every price is shown up front.</p></div>' +
        '<div class="step"><h3>Delivery or collection</h3><p class="muted">Enter your postcode to see your delivery fee, or collect and skip the fee entirely.</p></div>' +
        '<div class="step"><h3>Track it live</h3><p class="muted">Get an order number instantly and follow it from the kitchen to your door.</p></div>' +
      '</div></div></section>' +
      '<section class="block"><div class="wrap story reveal"><div class="story-art"><img alt="Mixed grill platter" src="' + ART.imageFor(P.findItem(m, 'grill-mixed') || { art: 'platter', cat: 'grill' }) + '"></div><div><span class="eyebrow">Our story</span><h2>Where comfort food meets <span class="accent" style="color:var(--chili)">real spice</span></h2>' +
        '<p class="muted">SpiceHaven brings together the takeaway classics you love and the tandoor-style grilling we grew up with. Marinades are mixed by hand every morning, dough proves for 48 hours, and everything is cooked to order.</p>' +
        '<ul class="ticks"><li>Fresh chicken marinated overnight, never frozen</li><li>Sauces and chutneys made in our kitchen</li><li>Clear allergen information on every dish</li><li>Locally owned and run in ' + esc(s.city) + '</li></ul><a class="btn btn-dark" href="#about">Read more</a></div></div></section>' +
      '<section class="block" style="padding-top:0"><div class="wrap info-grid reveal">' +
        '<div class="card" id="hours"><h3>' + icon('clock') + ' Opening hours</h3>' + hoursTable() + '</div>' +
        '<div class="card" id="areas"><h3>' + icon('bike') + ' Delivery areas</h3><p class="muted">Not sure? Pop your postcode in above and we’ll check instantly.</p><div class="zones">' + zonesHtml() + '</div></div>' +
      '</div></section>' +
      '<section class="block" style="padding-top:0"><div class="wrap" style="max-width:860px"><div class="sec-head"><div><span class="eyebrow">FAQ</span><h2>Good to know</h2></div></div><div class="faq">' + faqHtml() + '</div></div></section>' +
      '<section class="block" style="padding-top:0"><div class="wrap"><div class="cta-band reveal"><div><h2>Hungry yet?</h2><p style="margin:6px 0 0;opacity:.9">Order online now or call <b>' + esc(s.phone) + '</b>.</p></div><a class="btn btn-light" href="#menu">Start your order ' + icon('arrow') + '</a></div></div></section>';
  };
  function trust(ic, t, s) { return '<div><span class="ti">' + icon(ic) + '</span><span><b>' + esc(t) + '</b><small>' + esc(s) + '</small></span></div>'; }
  function orderBox(id) {
    var c = Cart.s;
    return '<form class="order-box" id="ob-' + id + '" novalidate><div class="seg" role="group" aria-label="Order type">' +
      '<button type="button" data-mode="delivery" aria-pressed="' + (c.mode === 'delivery') + '">' + icon('bike') + 'Delivery</button>' +
      '<button type="button" data-mode="collection" aria-pressed="' + (c.mode === 'collection') + '">' + icon('store') + 'Collection</button></div>' +
      '<div class="order-row">' + (c.mode === 'delivery' ? '<label class="sr" for="pc-' + id + '">Your postcode</label><input id="pc-' + id + '" name="postcode" autocomplete="postal-code" placeholder="Enter your postcode, e.g. NN2 6BU" value="' + esc(c.postcode) + '">' : '<div class="collect-note">' + icon('store') + '<span>Collect from <b>' + esc(Store.settings.addressLine || Store.settings.city) + '</b> \u00b7 ready in ~' + esc(Store.settings.collectionMins) + ' min</span></div>') +
      '<button class="btn" type="submit">' + (c.mode === 'delivery' ? 'Find food' : 'Order for collection') + ' ' + icon('arrow') + '</button></div>' +
      '<p class="order-msg" aria-live="polite"></p></form>';
  }
  function offersHtml() {
    var s = Store.settings, cards = [];
    if (s.autoOffer && s.autoOffer.active) cards.push('<div class="offer"><div><span class="eyebrow">Automatic</span><h3>' + esc(s.autoOffer.label) + '</h3><p>Applied at checkout, no code needed.</p></div><a class="btn btn-light btn-sm" style="align-self:flex-start" href="#menu">Order now</a></div>');
    (s.promos || []).filter(function (p) { return p.active !== false; }).forEach(function (p) {
      cards.push('<div class="offer"><div><span class="eyebrow">Promo code</span><h3>' + esc(p.label) + '</h3><p>' + (p.minSubtotal ? 'Min. spend ' + money(p.minSubtotal).replace(/\.00$/, '') + '. ' : '') + (p.firstOrderOnly ? 'First order only. ' : '') + (p.mode ? 'Valid on ' + p.mode + '. ' : '') + 'One code per order.</p></div><button class="code' + (Cart.s.promo === p.code ? ' on' : '') + '" data-code="' + esc(p.code) + '" aria-label="Apply code ' + esc(p.code) + '"><span class="c">' + esc(p.code) + '</span><span class="ap">' + (Cart.s.promo === p.code ? 'Added \u2713' : 'Apply') + '</span></button></div>');
    });
    return '<div class="offers reveal">' + cards.slice(0, 6).join('') + '</div>';
  }
  function hoursTable() {
    var s = Store.settings, today = P.londonParts().day, order = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    return '<table class="hours"><tbody>' + order.map(function (d) {
      var w = s.hours[d] || [];
      return '<tr class="' + (d === today ? 'today' : '') + '"><td>' + P.DAY_NAMES[d] + (d === today ? ' (today)' : '') + '</td><td>' + (w.length ? w.map(function (x) { return x.open + ' – ' + (x.close === '00:00' ? 'midnight' : x.close); }).join(', ') : 'Closed') + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function zonesHtml() {
    return (Store.settings.zones || []).filter(function (z) { return z.active !== false; }).map(function (z) {
      return '<div class="zone"><span><b>' + esc(z.name) + '</b><br><small class="muted">' + esc(z.districts.join(', ')) + '</small></span><span style="text-align:right"><b>' + (z.fee ? money(z.fee) : 'Free') + '</b><br><small class="muted">Min ' + money(z.minOrder) + (z.freeOver ? ' · free over ' + money(z.freeOver) : '') + '</small></span></div>';
    }).join('') + '<div class="zone"><span><b>Collection</b><br><small class="muted">' + esc(addressText()) + '</small></span><span style="text-align:right"><b>Free</b><br><small class="muted">Ready in ~' + Store.settings.collectionMins + ' min</small></span></div>';
  }
  function faqHtml() {
    var s = Store.settings;
    var q = [
      ['Is your food halal?', s.halal ? 'Yes. All of our meat and chicken is halal. Please ask us if you would like supplier details.' : 'Please call us for details about our meat suppliers.'],
      ['How long does delivery take?', 'Usually around ' + s.deliveryMins + ' minutes, a little longer on Friday and Saturday evenings. Collection orders are ready in about ' + s.collectionMins + ' minutes. You can also pre-order for a later time.'],
      ['Where do you deliver?', 'We deliver to ' + (s.zones || []).filter(function (z) { return z.active !== false; }).map(function (z) { return z.districts.join(', '); }).join(', ') + '. Enter your postcode to see the exact fee and minimum order.'],
      ['How can I pay?', Store.payments.card ? 'Pay securely online by card, Apple Pay or Google Pay, or pay cash on delivery or collection.' : 'Pay cash on delivery or when you collect. Card payment online is being switched on soon.'],
      ['I have an allergy. What should I do?', 'Every dish lists the 14 major allergens in our allergen guide. Our kitchen handles all allergens, so we can’t guarantee any dish is completely free from traces. Please call us before ordering if you have a severe allergy.'],
      ['Can I change or cancel my order?', 'Call us on ' + s.phone + ' as soon as possible. Once your food is being prepared we may not be able to make changes.']
    ];
    return q.map(function (x) { return '<details><summary>' + esc(x[0]) + '</summary><p>' + esc(x[1]) + '</p></details>'; }).join('');
  }

  V.offers = function () {
    return '<section class="menu-hero"><div class="wrap"><span class="eyebrow" style="color:var(--saffron)">Offers & deals</span><h1>Save on every order</h1><p style="color:#F2E4D2;max-width:56ch">Online-only prices and codes. Only one promo code can be used per order, and we always apply whichever discount saves you the most.</p></div></section>' +
      '<section class="block"><div class="wrap">' + offersHtml() + '<h2 style="margin-top:56px">Meal deals</h2><div class="grid-items">' + Store.menu.items.filter(function (i) { return i.cat === 'deals'; }).map(itemCard).join('') + '</div></div></section>';
  };

  function feeNote() {
    var z = (Store.settings.zones || []).filter(function (x) { return x.active !== false; });
    if (!z.length) return 'Collection only \u00b7 prices include VAT';
    var lo = Math.min.apply(null, z.map(function (x) { return x.fee; })), hi = Math.max.apply(null, z.map(function (x) { return x.fee; }));
    return '<span>' + icon('bike') + 'Delivery ' + (lo === hi ? money(lo) : money(lo) + '\u2013' + money(hi)) + '</span><span>' + icon('store') + 'Collection free</span><span>' + icon('check') + 'Prices include VAT</span>';
  }
  var menuFilter = { q: '', veg: false, halal: false, spicy: false, popular: false };
  V.menu = function () {
    var cats = Store.menu.categories.filter(function (c) { return c.available !== false; });
    return '<section class="menu-hero"><div class="wrap"><span class="eyebrow" style="color:var(--saffron)">Order online</span><h1>Our menu</h1>' +
      '<div class="menu-tools"><div class="search">' + icon('search') + '<label class="sr" for="msearch">Search the menu</label><input id="msearch" type="search" placeholder="Search wings, pizza, paneer…" value="' + esc(menuFilter.q) + '"></div>' +
      '<div class="chips" role="group" aria-label="Filters">' + ['popular', 'veg', 'halal', 'spicy'].map(function (f) { return '<button class="chip" data-filter="' + f + '" aria-pressed="' + menuFilter[f] + '">' + { popular: '★ Popular', veg: 'Vegetarian', halal: 'Halal', spicy: '🌶️ Spicy' }[f] + '</button>'; }).join('') + '</div></div></div></section>' +
      '<div class="wrap fee-note">' + feeNote() + '</div><div class="wrap menu-layout"><nav class="catnav" aria-label="Menu categories">' + cats.map(function (c) { return '<a href="#menu" data-jump="' + esc(c.id) + '">' + esc(c.name) + '<small>' + Store.menu.items.filter(function (i) { return i.cat === c.id; }).length + '</small></a>'; }).join('') + '</nav>' +
      '<div><div class="catbar" aria-label="Menu categories">' + cats.map(function (c) { return '<a href="#menu" data-jump="' + esc(c.id) + '">' + esc(c.name) + '</a>'; }).join('') + '</div><div id="menuList"></div></div>' +
      '<aside class="side-basket"><div class="basket" id="sideBasket"></div></aside></div>';
  };
  function renderMenuList() {
    var el = $('#menuList'); if (!el) return;
    var f = menuFilter, q = f.q.toLowerCase().trim();
    var html = Store.menu.categories.filter(function (c) { return c.available !== false; }).map(function (c) {
      var items = Store.menu.items.filter(function (i) {
        if (i.cat !== c.id) return false;
        if (q && (i.name + ' ' + i.desc).toLowerCase().indexOf(q) === -1) return false;
        if (f.veg && (i.tags || []).indexOf('veg') === -1) return false;
        if (f.halal && (i.tags || []).indexOf('halal') === -1 && (i.tags || []).indexOf('veg') === -1) return false;
        if (f.spicy && !(i.spice >= 2)) return false;
        if (f.popular && (i.tags || []).indexOf('popular') === -1 && (i.tags || []).indexOf('signature') === -1) return false;
        return true;
      });
      if (!items.length) return '';
      return '<section class="menu-sec" id="cat-' + esc(c.id) + '" data-sec="' + esc(c.id) + '"><h2>' + esc(c.name) + '</h2><p>' + esc(c.blurb || '') + '</p><div class="menu-grid">' + items.map(itemCard).join('') + '</div></section>';
    }).join('');
    el.innerHTML = html || '<div class="empty"><h3>No dishes match that search</h3><p>Try another word or clear the filters.</p><button class="btn btn-dark" id="clearFilters">Clear filters</button></div>';
    spyCategories();
  }
  var spyObs = null;
  function spyCategories() {
    if (spyObs) spyObs.disconnect();
    if (!('IntersectionObserver' in window)) return;
    spyObs = new IntersectionObserver(function (ents) {
      ents.forEach(function (e) {
        if (e.isIntersecting) {
          var id = e.target.getAttribute('data-sec');
          $$('[data-jump]').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-jump') === id); });
          var bar = $('.catbar a.active'); if (bar && bar.parentNode.scrollTo) bar.parentNode.scrollTo({ left: bar.offsetLeft - 20, behavior: 'smooth' });
        }
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    $$('.menu-sec').forEach(function (s) { spyObs.observe(s); });
  }

  /* ---------- basket rendering (side, drawer, checkout summary) ---------- */
  function basketHtml(opts) {
    opts = opts || {};
    var c = Cart.s, q = Cart.quote(opts.phone ? { phone: opts.phone } : null);
    var head = '<div class="basket-head"><h3>Your order</h3>' + (opts.noMode ? '' : '<div class="seg" role="group" aria-label="Order type"><button type="button" data-mode="delivery" aria-pressed="' + (c.mode === 'delivery') + '">' + icon('bike') + 'Delivery</button><button type="button" data-mode="collection" aria-pressed="' + (c.mode === 'collection') + '">' + icon('store') + 'Collection</button></div>') + '</div>';
    if (!c.lines.length) return head + '<div class="basket-lines"><div class="basket-empty">' + icon('bag') + '<b>Your basket is empty</b><p>Add something delicious from the menu.</p>' + (opts.drawer ? '<a class="btn btn-dark btn-sm" href="#menu" data-close>Browse menu</a>' : '') + '</div></div>';
    var lines = c.lines.map(function (cl) {
      var key = cl.key, l = q.lines.filter(function (x) { return x.key === key; })[0];
      if (!l) { var it = P.findItem(Store.menu, cl.itemId); return '<div class="bl"><b>' + esc(it ? it.name : 'Item') + '</b><b class="muted">Unavailable</b><div class="row"><span class="muted">No longer available</span><button type="button" class="link-btn" data-q="' + esc(key) + '" data-d="-999">Remove</button></div></div>'; }
      var opt = l.options.map(function (o) { return esc(o.name) + (o.price && !isSizeGroup(l.itemId, o.group) ? ' (+' + money(o.price) + ')' : ''); }).join(', ');
      return '<div class="bl"><b>' + esc(l.name) + '</b><b>' + money(l.total) + '</b>' + (opt || l.note ? '<div class="opts">' + opt + (l.note ? '<br><i>“' + esc(l.note) + '”</i>' : '') + '</div>' : '') +
        '<div class="row">' + (opts.readonly ? '<span class="muted">Qty ' + l.qty + '</span>' : '<div class="qty"><button type="button" data-q="' + esc(key) + '" data-d="-1" aria-label="Remove one ' + esc(l.name) + '">−</button><span>' + l.qty + '</span><button type="button" data-q="' + esc(key) + '" data-d="1" aria-label="Add one ' + esc(l.name) + '">+</button></div><button type="button" class="link-btn" data-q="' + esc(key) + '" data-d="-999">Remove</button>') + '</div></div>';
    }).join('');
    var notes = '';
    var hardErrs = q.errors.filter(function (e) { return !/minimum order|postcode/i.test(e); });
    hardErrs.forEach(function (e) { notes += '<div class="alert err">' + esc(e) + '</div>'; });
    if (c.mode === 'delivery' && !c.postcode) notes += '<div class="alert">Add your postcode at checkout to see the delivery fee.</div>';
    var minErr = q.errors.filter(function (e) { return /minimum order|deliver to|postcode/i.test(e); })[0];
    if (minErr && c.postcode) notes += '<div class="alert err">' + esc(minErr) + '</div>';
    if (q.zone && q.freeDeliveryOver && q.deliveryFee > 0) {
      var pct = Math.min(100, q.subtotal / q.freeDeliveryOver * 100);
      notes += '<div style="font-size:.85rem;margin-bottom:12px">Spend <b>' + money(q.freeDeliveryOver - q.subtotal) + '</b> more for free delivery<div class="progress"><i style="width:' + pct + '%"></i></div></div>';
    }
    q.warnings.forEach(function (w) { notes += '<div class="alert">' + esc(w) + '</div>'; });
    if (c.promo && q.promo && !q.promo.ok) notes += '<div class="alert err">' + esc(q.promo.message) + '</div>';
    var promo = opts.readonly ? '' : '<form class="promo-row" data-promo novalidate><label class="sr" for="promo-' + (opts.id || 'x') + '">Promo code</label><input id="promo-' + (opts.id || 'x') + '" placeholder="Promo code" value="' + esc(c.promo) + '" autocomplete="off"><button class="btn btn-ghost btn-sm" type="submit">' + (c.promo ? 'Update' : 'Apply') + '</button></form>';
    var totals = '<div class="totals"><div><span>Subtotal</span><span>' + money(q.subtotal) + '</span></div>' +
      (q.discount ? '<div class="disc"><span>' + esc(q.discountLabel) + '</span><span>−' + money(q.discount) + '</span></div>' : '') +
      (c.mode === 'delivery' ? '<div><span>Delivery' + (q.zone ? ' (' + esc(q.zone.postcode) + ')' : '') + '</span><span>' + (q.zone ? (q.deliveryFee ? money(q.deliveryFee) : 'Free') : '—') + '</span></div>' : '<div><span>Collection</span><span>Free</span></div>') +
      (q.serviceFee ? '<div><span>Service fee</span><span>' + money(q.serviceFee) + '</span></div>' : '') +
      '<div class="grand"><span>Total</span><span>' + money(q.total) + '</span></div></div>';
    var cta = opts.readonly ? '' : '<a class="btn btn-block" href="#checkout" data-close ' + (hardErrs.length ? 'aria-disabled="true" style="pointer-events:none;opacity:.5"' : '') + '>Go to checkout · ' + money(q.total) + '</a>';
    return head + '<div class="basket-lines">' + lines + '</div><div class="basket-foot">' + notes + promo + totals + cta + '</div>';
  }
  function isSizeGroup(itemId, groupName) { var it = P.findItem(Store.menu, itemId); return !!(it && (it.options || []).some(function (g) { return g.name === groupName && g.replacesPrice; })); }

  function renderBasketAll() {
    var n = Cart.count(), q = Cart.quote();
    var cc = $('#cartCount'); cc.textContent = n; cc.hidden = !n;
    $('#mbarCount').textContent = n; $('#mbarTotal').textContent = money(q.total);
    var route = currentRoute();
    $('#mbar').classList.toggle('show', n > 0 && route !== 'checkout' && route !== 'confirm');
    $$('[data-incart]').forEach(function (b) { var k = inCart(b.getAttribute('data-incart')); b.textContent = k + ' in basket'; b.hidden = !k; });
    var side = $('#sideBasket'); if (side) side.innerHTML = basketHtml({ id: 'side' });
    $('#drawerBasket').innerHTML = basketHtml({ drawer: true, id: 'drawer' });
    if (route === 'checkout') renderCheckoutSummary();
  }

  /* ---------- item modal ---------- */
  var modalState = null;
  function openItem(id) {
    var item = P.findItem(Store.menu, id); if (!item || item.available === false) return;
    var sel = {};
    (item.options || []).forEach(function (g) { if (g.replacesPrice && g.required && g.choices[0]) sel[g.id] = [g.choices[0].id]; });
    modalState = { item: item, sel: sel, qty: 1, note: '', tried: false };
    var allergens = (item.allergens || []).map(function (a) { var x = SEED.ALLERGENS.filter(function (z) { return z.id === a; })[0]; return x ? x.name : a; });
    $('#modal').innerHTML =
      '<div class="ph"><img alt="" src="' + ART.imageFor(item) + '"><button class="icon-btn x" data-close-modal aria-label="Close">' + icon('x') + '</button></div>' +
      '<div class="modal-body"><h2 id="modalTitle">' + esc(item.name) + chilliIcons(item.spice) + '</h2><p class="muted">' + esc(item.desc) + '</p>' +
      '<div class="allergen-line"><b>Allergens:</b> ' + (allergens.length ? esc(allergens.join(', ')) : 'None of the 14 major allergens are ingredients') + '. Made in a kitchen that handles all allergens. <a href="#allergens" data-close-modal>Full guide</a></div>' +
      (item.options || []).map(function (g) {
        var single = g.type === 'single';
        return '<fieldset class="og" data-group="' + esc(g.id) + '"><legend><div class="og-head"><b>' + esc(g.name) + '</b><span class="req ' + (g.required ? '' : 'opt') + '">' + (g.required ? 'Required' : single ? 'Optional' : 'Up to ' + (g.max || g.choices.length)) + '</span></div></legend>' +
          g.choices.filter(function (c) { return c.available !== false; }).map(function (c) {
            var checked = (sel[g.id] || []).indexOf(c.id) !== -1;
            var pr = g.replacesPrice ? money(c.price) : c.price ? '+' + money(c.price) : '';
            return '<label class="choice"><input type="' + (single ? 'radio' : 'checkbox') + '" name="g-' + esc(g.id) + '" value="' + esc(c.id) + '"' + (checked ? ' checked' : '') + '><span>' + esc(c.name) + '</span><em>' + pr + '</em></label>';
          }).join('') + '</fieldset>';
      }).join('') +
      '<div class="field" style="margin-top:12px"><label for="itemNote">Special instructions <span class="muted" style="font-weight:400">(optional)</span></label><textarea id="itemNote" rows="2" maxlength="200" placeholder="e.g. no onions, sauce on the side"></textarea><span class="hint">We’ll do our best. Allergy requests can’t be guaranteed — please call us.</span></div>' +
      '</div>' +
      '<div class="modal-foot"><div class="qty lg"><button type="button" data-mq="-1" aria-label="Decrease quantity">−</button><span id="mqty">1</span><button type="button" data-mq="1" aria-label="Increase quantity">+</button></div><button class="btn" id="addToBasket">Add to order · <span id="mprice"></span></button></div>';
    updateModal();
    var bg = $('#modalBg'); bg.classList.add('open'); bg.inert = false; bg.removeAttribute('inert'); bg.setAttribute('aria-hidden', 'false'); $('#modal').setAttribute('aria-label', item.name + ' options'); document.body.style.overflow = 'hidden';
    setTimeout(function () { var b = $('.modal .x'); if (b) b.focus(); }, 50);
  }
  function updateModal() {
    if (!modalState) return;
    var pl = P.priceLine(modalState.item, modalState.sel, modalState.qty);
    var mp = $('#mprice'), nv = money(P.fromPence(pl.totalPence)); if (mp.textContent && mp.textContent !== nv) { mp.classList.remove('bump'); void mp.offsetWidth; mp.classList.add('bump'); } mp.textContent = nv;
    $('#mqty').textContent = modalState.qty;
    if (modalState.tried) $$('.og').forEach(function (fs) {
      var g = modalState.item.options.filter(function (x) { return x.id === fs.getAttribute('data-group'); })[0];
      fs.classList.toggle('invalid', !!(g && g.required && !(modalState.sel[g.id] || []).length));
    });
    return pl;
  }
  function closeModal() { var bg = $('#modalBg'); bg.classList.remove('open'); bg.setAttribute('aria-hidden', 'true'); bg.setAttribute('inert', ''); document.body.style.overflow = ''; modalState = null; }

  function flyToCart(from) {
    try {
      if (!from || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      var target = $('#mbar.show') || $('#cartBtn'); var a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
      var d = document.createElement('div'); d.className = 'fly-dot'; d.style.left = (a.left + a.width / 2 - 8) + 'px'; d.style.top = (a.top + a.height / 2 - 8) + 'px'; document.body.appendChild(d);
      var dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
      var anim = d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + dx * 0.5 + 'px,' + (dy * 0.5 - 80) + 'px) scale(1.2)', opacity: 1, offset: 0.5 }, { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.4)', opacity: 0.2 }], { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' });
      anim.onfinish = function () { d.remove(); };
    } catch (e) {}
  }
  function bump() { var b = $('#cartBtn'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
  var lastOrder = null;
  function reorder() {
    if (!lastOrder) return; var skipped = 0;
    lastOrder.lines.forEach(function (l) { var it = P.findItem(Store.menu, l.itemId); if (!it || it.available === false || P.priceLine(it, l.choices || {}, l.qty).errors.length) { skipped++; return; } Cart.add(l.itemId, l.choices || {}, l.qty, l.note || ''); });
    Cart.s.mode = lastOrder.mode; if (lastOrder.address && lastOrder.address.postcode) Cart.s.postcode = lastOrder.address.postcode; Cart.save();
    toast(skipped ? 'Added again — ' + skipped + ' item(s) no longer available' : 'Your order has been added to the basket');
    location.hash = '#checkout';
  }

  /* ---------- drawer ---------- */
  function openDrawer() { $('#drawer').removeAttribute('inert'); $('#drawer').classList.add('open'); $('#drawerBg').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; setTimeout(function () { $('#drawerClose').focus(); }, 50); }
  function closeDrawer() { $('#drawer').setAttribute('inert', ''); $('#drawer').classList.remove('open'); $('#drawerBg').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; }

  /* ---------- checkout ---------- */
  var co = ls.get('sh_checkout', { name: '', phone: '', email: '', line1: '', line2: '', town: 'Northampton', instructions: '', slot: 'ASAP', payment: 'cash', marketing: false });
  V.checkout = function () {
    if (!Cart.s.lines.length) return '<div class="confirm"><h1>Your basket is empty</h1><p class="muted">Add some food to get started.</p><a class="btn" href="#menu">Browse the menu</a></div>';
    var s = Store.settings, c = Cart.s, st = P.openStatus(s);
    var slots = P.timeSlots(s, c.mode);
    if (!slots.some(function (x) { return x.value === co.slot; })) co.slot = slots[0] ? slots[0].value : '';
    var cardOk = Store.payments.card && s.acceptCard;
    if (!cardOk && co.payment === 'card') co.payment = 'cash';
    return '<div class="wrap page-head">' + stepper(1) + '<span class="eyebrow">Secure checkout</span><h1 style="font-size:clamp(2rem,4vw,3rem)">Almost there</h1>' + (co.name && co.phone ? '<div class="alert ok">Welcome back, ' + esc(co.name.split(' ')[0]) + '! We\u2019ve filled in your details.</div>' : '') + (!st.open ? '<div class="alert">' + esc(st.label + ' — ' + st.detail) + '</div>' : '') + '</div>' +
      '<form class="wrap co-layout" id="coForm" novalidate><div>' +
      '<div class="co-step"><h3><span class="n">1</span>' + (c.mode === 'delivery' ? 'Delivery address' : 'Collection') + '</h3>' +
        '<div class="seg" role="group" aria-label="Order type" style="margin-bottom:16px"><button type="button" data-mode="delivery" aria-pressed="' + (c.mode === 'delivery') + '">' + icon('bike') + 'Delivery</button><button type="button" data-mode="collection" aria-pressed="' + (c.mode === 'collection') + '">' + icon('store') + 'Collection</button></div>' +
        (c.mode === 'delivery' ? '<div class="fields">' +
          fld('line1', 'House number & street', 'text', 'address-line1', true, 'e.g. 12 Semilong Road') + fld('line2', 'Flat / building (optional)', 'text', 'address-line2', false) +
          fld('town', 'Town', 'text', 'address-level2', false) + fld('postcode', 'Postcode', 'text', 'postal-code', false, 'NN2 6BU', Cart.s.postcode) +
          '<div class="field full"><label for="f-instructions">Delivery instructions (optional)</label><textarea id="f-instructions" name="instructions" rows="2" maxlength="300" placeholder="Gate code, ring the bell, leave with neighbour…">' + esc(co.instructions) + '</textarea></div></div>'
        : '<p class="muted">Collect from <b>' + esc(addressText()) + '</b>. We’ll have it hot and ready. Free, no minimum order.</p><div class="field full"><label for="f-instructions">Notes for the kitchen (optional)</label><textarea id="f-instructions" name="instructions" rows="2" maxlength="300">' + esc(co.instructions) + '</textarea></div>') +
      '</div>' +
      '<div class="co-step"><h3><span class="n">2</span>When?</h3><div class="field"><label for="f-slot">' + (c.mode === 'delivery' ? 'Delivery time' : 'Collection time') + '</label><select id="f-slot" name="slot">' + (slots.length ? slots.map(function (x) { return '<option value="' + x.value + '"' + (x.value === co.slot ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('') : '<option value="">No times available</option>') + '</select><span class="msg"></span>' + (!slots.length ? '<span class="hint">' + esc(st.detail) + '. Please call ' + esc(s.phone) + '.</span>' : '') + '</div></div>' +
      '<div class="co-step"><h3><span class="n">3</span>Your details</h3><div class="fields">' +
        fld('name', 'Full name', 'text', 'name', true) + fld('phone', 'Mobile number', 'tel', 'tel', true, '07xxx xxxxxx') + fld('email', 'Email (for your receipt)', 'email', 'email', true, 'you@example.com', null, 'full') +
      '</div></div>' +
      '<div class="co-step"><h3><span class="n">4</span>Payment</h3><div class="pay-opts">' +
        (s.acceptCash !== false ? '<label class="pay-opt' + (co.payment === 'cash' ? ' on' : '') + '"><input type="radio" name="payment" value="cash"' + (co.payment === 'cash' ? ' checked' : '') + '><span><b>' + icon('cash') + ' Cash</b><br><small class="muted">Pay on ' + (c.mode === 'delivery' ? 'delivery' : 'collection') + '</small></span></label>' : '') +
        '<label class="pay-opt' + (cardOk ? '' : ' dis') + (co.payment === 'card' ? ' on' : '') + '"><input type="radio" name="payment" value="card"' + (cardOk ? '' : ' disabled') + (co.payment === 'card' ? ' checked' : '') + '><span><b>' + icon('card') + ' Card / Apple Pay</b><br><small class="muted">' + (cardOk ? 'Secure payment by Stripe' : 'Coming soon — not yet activated') + '</small></span></label>' +
      '</div>' +
      '<label class="check"><input type="checkbox" name="marketing"' + (co.marketing ? ' checked' : '') + '><span>Send me SpiceHaven offers by email. Unsubscribe any time.</span></label>' +
      '<label class="check" id="termsWrap"><input type="checkbox" name="terms" required><span>I agree to the <a href="#terms" target="_blank">terms</a> and have read the <a href="#privacy" target="_blank">privacy notice</a> and <a href="#allergens" target="_blank">allergen information</a>.</span></label>' +
      '<div class="hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>' +
      '<div id="coErrors" aria-live="assertive"></div>' +
      '<button class="btn btn-block" id="placeBtn" type="submit" style="min-height:56px;font-size:1.05rem"' + (slots.length ? '' : ' disabled') + '>Place order · <span id="placeTotal"></span></button>' +
      '<p class="muted" style="font-size:.82rem;margin-top:10px;text-align:center">' + icon('shield') + ' Secure checkout. Your total is confirmed before the kitchen starts.</p></div>' +
      '</div><aside class="co-side summary"><div class="basket" id="coSummary"></div></aside></form>';
  };
  function stepper(at) { return '<ol class="stepper" aria-label="Order progress">' + ['Basket', 'Details & payment', 'Confirmed'].map(function (x, i) { return '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '><span>' + (i < at ? '\u2713' : i + 1) + '</span>' + x + '</li>'; }).join('') + '</ol>'; }
  function fld(name, label, type, ac, req, ph, val, cls) {
    var v = val != null ? val : co[name] || '';
    return '<div class="field ' + (cls || '') + '" data-f="' + name + '"><label for="f-' + name + '">' + esc(label) + '</label><input id="f-' + name + '" name="' + name + '" type="' + type + '" autocomplete="' + ac + '"' + (req ? ' required' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' value="' + esc(v) + '"' + (name === 'postcode' ? ' style="text-transform:uppercase"' : '') + '><span class="msg"></span></div>';
  }
  function renderCheckoutSummary() {
    var el = $('#coSummary'); if (!el) return;
    var phone = ($('#f-phone') || {}).value;
    el.innerHTML = basketHtml({ id: 'co', noMode: true, phone: phone }).replace(/<a class="btn btn-block" href="#checkout"[\s\S]*?<\/a>/, '<a class="btn btn-ghost btn-block btn-sm" href="#menu">+ Add more items</a>');
    var q = Cart.quote({ phone: phone }); var t = $('#placeTotal'); if (t) t.textContent = money(q.total);
  }
  function readCheckout(form) {
    var f = form.elements;
    ['name', 'phone', 'email', 'line1', 'line2', 'town', 'instructions', 'slot'].forEach(function (k) { if (f[k]) co[k] = f[k].value; });
    co.payment = (form.querySelector('input[name=payment]:checked') || {}).value || 'cash';
    co.marketing = !!(f.marketing && f.marketing.checked);
    ls.set('sh_checkout', { name: co.name, phone: co.phone, email: co.email, line1: co.line1, line2: co.line2, town: co.town, payment: co.payment, marketing: co.marketing, slot: co.slot, instructions: '' });
    if (f.postcode) { Cart.s.postcode = f.postcode.value.trim(); ls.set('sh_cart', Cart.s); }
  }
  function validateCheckout(form) {
    var bad = {}, f = form.elements, c = Cart.s;
    if (!f.name.value.trim() || f.name.value.trim().length < 2) bad.name = 'Please enter your name.';
    if (!P.normalisePhone(f.phone.value)) bad.phone = 'Please enter a valid UK phone number.';
    if (!P.validEmail(f.email.value)) bad.email = 'Please enter a valid email address.';
    if (c.mode === 'delivery') {
      if (!f.line1.value.trim()) bad.line1 = 'Please enter your street address.';
      var z = P.findZone(f.postcode.value, Store.settings);
      if (!z.ok) bad.postcode = z.message;
    }
    if (!f.slot.value) bad.slot = 'Please choose a time.';
    $$('.field', form).forEach(function (el) { var k = el.getAttribute('data-f'); el.classList.toggle('bad', !!bad[k]); var m = $('.msg', el); if (m) m.textContent = bad[k] || ''; });
    var termsBad = !f.terms.checked;
    $('#termsWrap').style.color = termsBad ? 'var(--err)' : '';
    return { ok: !Object.keys(bad).length && !termsBad, bad: bad, termsBad: termsBad };
  }
  function submitCheckout(e) {
    e.preventDefault();
    var form = e.target; readCheckout(form);
    var v = validateCheckout(form), box = $('#coErrors');
    var q = Cart.quote({ phone: co.phone, requirePostcode: true });
    var errs = q.errors.slice();
    if (!v.ok) errs.unshift(v.termsBad && Object.keys(v.bad).length === 0 ? 'Please accept the terms to continue.' : 'Please check the highlighted fields.');
    if (errs.length) { box.innerHTML = errs.map(function (x) { return '<div class="alert err">' + esc(x) + '</div>'; }).join(''); var first = $('.field.bad input, .field.bad select', form); if (first) first.focus(); return; }
    box.innerHTML = '';
    var btn = $('#placeBtn'); btn.disabled = true; btn.innerHTML = 'Placing your order…';
    var payload = {
      lines: Cart.s.lines.map(function (l) { return { itemId: l.itemId, qty: l.qty, choices: l.choices, note: l.note }; }),
      mode: Cart.s.mode, postcode: Cart.s.postcode, promoCode: Cart.s.promo, slot: co.slot, payment: co.payment,
      customer: { name: co.name, phone: co.phone, email: co.email },
      address: { line1: co.line1, line2: co.line2, town: co.town }, instructions: co.instructions, marketing: co.marketing,
      clientTotal: q.total, website: (form.elements.website || {}).value || ''
    };
    Store.placeOrder(payload).then(function (res) {
      var mine = ls.get('sh_my_orders', []);
      mine.unshift({ id: res.order.id, token: res.token, at: res.order.createdAt, total: res.order.total, phone: res.order.customer.phone });
      ls.set('sh_my_orders', mine.slice(0, 20));
      ls.set('sh_last_order', { id: res.order.id, token: res.token });
      co.instructions = '';
      if (res.redirect) { location.href = res.redirect; return; }
      Cart.clear();
      location.hash = '#confirm';
    }).catch(function (err) {
      btn.disabled = false; btn.innerHTML = 'Place order · <span id="placeTotal">' + money(q.total) + '</span>';
      var list = (err.data && err.data.errors) || [err.message];
      box.innerHTML = list.map(function (x) { return '<div class="alert err">' + esc(x) + '</div>'; }).join('');
      Store.refresh().then(renderBasketAll);
    });
  }

  /* ---------- confirmation & tracking ---------- */
  var STEPS = {
    delivery: [['received', 'Order received', 'We’ve got it'], ['accepted', 'Accepted', 'The kitchen has confirmed your order'], ['preparing', 'Cooking', 'Freshly made to order'], ['out_for_delivery', 'On its way', 'Your driver is heading over'], ['completed', 'Delivered', 'Enjoy your meal!']],
    collection: [['received', 'Order received', 'We’ve got it'], ['accepted', 'Accepted', 'The kitchen has confirmed your order'], ['preparing', 'Cooking', 'Freshly made to order'], ['ready', 'Ready to collect', 'Come on in'], ['completed', 'Collected', 'Enjoy your meal!']]
  };
  function timeline(o) {
    if (o.status === 'cancelled' || o.status === 'rejected') return '<div class="alert err" style="text-align:left"><b>This order was cancelled.</b> ' + esc(o.cancelReason || 'Please call us if you have any questions.') + '</div>';
    if (o.status === 'awaiting_payment') return '<div class="alert" style="text-align:left"><b>Waiting for payment confirmation.</b> If you closed the payment page, your card has not been charged.</div>';
    var steps = STEPS[o.mode] || STEPS.delivery, idx = steps.map(function (s) { return s[0]; }).indexOf(o.status);
    if (idx < 0) idx = 0;
    return '<div class="timeline">' + steps.map(function (s, i) {
      var h = (o.history || []).filter(function (x) { return x.status === s[0]; })[0];
      var cls = i < idx || (i === idx && s[0] === 'completed') ? 'done' : i === idx ? 'now' : '';
      return '<div class="tl ' + cls + '"><span class="dot">' + (cls === 'done' ? icon('check') : i + 1) + '</span><span><b>' + s[1] + '</b><small>' + (h ? new Date(h.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + ' · ' : '') + s[2] + '</small></span></div>';
    }).join('') + '</div>';
  }
  function allergenNames(ids) { return (ids || []).map(function (a) { var x = SEED.ALLERGENS.filter(function (z) { return z.id === a; })[0]; return x ? x.name : a; }); }
  function orderAllergens(o) {
    var rows = o.lines.map(function (l) { var it = P.findItem(Store.menu, l.itemId); var al = allergenNames(it && it.allergens); return '<li><b>' + esc(l.name) + ':</b> ' + (al.length ? esc(al.join(', ')) : 'none of the 14 major allergens') + '</li>'; }).join('');
    return '<details class="allergen-box"><summary>Allergen information for this order</summary><ul>' + rows + '</ul><p class="muted">Made in a kitchen that handles all 14 allergens. Extras you added may contain more. Call ' + esc(Store.settings.phone) + ' if you have a severe allergy.</p></details>';
  }
  function eta(o) {
    if (o.slot && o.slot !== 'ASAP') return o.slot.replace('T', ' at ');
    var mins = o.mode === 'delivery' ? Store.settings.deliveryMins : Store.settings.collectionMins;
    var t = new Date(new Date(o.createdAt).getTime() + mins * 60000);
    return 'about ' + t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) + ' (' + mins + ' min)';
  }
  function receipt(o) {
    return '<div class="card receipt"><p class="eta">' + icon('clock') + ' Expected ' + (o.mode === 'delivery' ? 'delivery' : 'ready for collection') + ': <b>' + esc(eta(o)) + '</b></p><h3>Order summary</h3>' + o.lines.map(function (l) { return '<div class="bl"><b>' + l.qty + ' × ' + esc(l.name) + '</b><b>' + money(l.total) + '</b>' + (l.options.length || l.note ? '<div class="opts">' + l.options.map(function (x) { return esc(x.name); }).join(', ') + (l.note ? ' · “' + esc(l.note) + '”' : '') + '</div>' : '') + '</div>'; }).join('') +
      '<div class="totals" style="margin-top:12px"><div><span>Subtotal</span><span>' + money(o.subtotal) + '</span></div>' + (o.discount ? '<div class="disc"><span>' + esc(o.discountLabel) + '</span><span>−' + money(o.discount) + '</span></div>' : '') +
      (o.mode === 'delivery' ? '<div><span>Delivery</span><span>' + (o.deliveryFee ? money(o.deliveryFee) : 'Free') + '</span></div>' : '') + (o.serviceFee ? '<div><span>Service fee</span><span>' + money(o.serviceFee) + '</span></div>' : '') +
      '<div class="grand"><span>Total ' + (o.payment.status === 'paid' ? '(paid)' : '(pay ' + (o.mode === 'delivery' ? 'on delivery' : 'on collection') + ')') + '</span><span>' + money(o.total) + '</span></div></div>' + orderAllergens(o) +
      '<p class="muted" style="font-size:.9rem;margin:12px 0 0">' + (o.mode === 'delivery' ? icon('pin') + ' ' + esc([o.address.line1, o.address.line2, o.address.town, o.address.postcode].filter(Boolean).join(', ')) : icon('store') + ' Collect from ' + esc(addressText())) + '<br>' + icon('clock') + ' ' + (o.slot === 'ASAP' ? 'As soon as possible' : esc(o.slot.replace('T', ' at '))) + '</p></div>';
  }
  var pollTimer = null;
  function showOrder(el, id, token, phone, isConfirm) {
    Store.getOrder(id, token, phone).then(function (res) {
      var o = res.order; lastOrder = o;
      el.innerHTML = (isConfirm ? stepper(3) + '<div class="big-tick">' + icon('check', '') + '</div><h1 style="font-size:clamp(2rem,4vw,3rem)">Thank you, ' + esc(o.customer.name.split(' ')[0]) + '!</h1><p class="muted">Your order has been sent to the kitchen. ' + (o.customer.email ? 'A copy will be emailed to ' + esc(o.customer.email) + '.' : '') + '</p>' : '<h1 style="font-size:clamp(2rem,4vw,3rem)">Track your order</h1>') +
        '<div class="order-no">' + esc(o.id) + '</div>' + timeline(o) + receipt(o) +
        '<p style="margin-top:20px" class="muted">Questions? Call <a href="' + telHref(Store.settings.phone) + '"><b>' + esc(Store.settings.phone) + '</b></a> and quote ' + esc(o.id) + '.</p>' +
        (o.demo ? '<div class="alert" style="text-align:left">This is a demo order stored in your browser. Open the <a href="admin.html">staff dashboard</a> to accept it and watch this page update.</div>' : '') +
        '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:10px"><button class="btn btn-dark" data-reorder>Reorder this</button><a class="btn btn-ghost" href="#menu">Browse menu</a><a class="btn btn-ghost" href="#home">Back to home</a></div>';
      clearTimeout(pollTimer);
      if (['completed', 'cancelled', 'rejected'].indexOf(o.status) === -1) pollTimer = setTimeout(function () { if (document.body.contains(el)) showOrder(el, id, token, phone, isConfirm); }, 10000);
    }).catch(function (e) { el.innerHTML = '<div class="alert err">' + esc(e.message) + '</div><a class="btn btn-dark" href="#track">Try again</a>'; });
  }
  V.confirm = function () { return '<div class="confirm" id="confirmEl"><p class="muted">Loading your order…</p></div>'; };
  V.track = function () {
    var mine = ls.get('sh_my_orders', []);
    return '<div class="confirm" id="trackEl"><span class="eyebrow">Order tracking</span><h1 style="font-size:clamp(2rem,4vw,3rem)">Where’s my food?</h1><p class="muted">Enter your order number and the phone number you ordered with.</p>' +
      '<form class="track-form card" id="trackForm" novalidate><div class="field"><label for="t-id">Order number</label><input id="t-id" placeholder="SH-XXXXXX" style="text-transform:uppercase" required></div><div class="field"><label for="t-phone">Phone number</label><input id="t-phone" type="tel" placeholder="07xxx xxxxxx" required></div><button class="btn" type="submit">Track order</button><div id="trackMsg"></div></form>' +
      (mine.length ? '<h3 style="margin-top:36px">Your recent orders</h3><div class="zones" style="max-width:520px;margin:0 auto;text-align:left">' + mine.slice(0, 5).map(function (m) { return '<a class="zone" style="text-decoration:none" href="#track" data-track="' + esc(m.id) + '" data-token="' + esc(m.token) + '"><span><b>' + esc(m.id) + '</b><br><small class="muted">' + new Date(m.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + '</small></span><span><b>' + money(m.total) + '</b><br><small class="muted">View →</small></span></a>'; }).join('') + '</div>' : '') + '</div>';
  };

  /* ---------- content pages ---------- */
  function page(eyebrow, title, body) { return '<div class="wrap page-head"><span class="eyebrow">' + eyebrow + '</span><h1 style="font-size:clamp(2rem,4vw,3.2rem)">' + title + '</h1></div><div class="wrap prose fade-in">' + body + '</div>'; }
  V.about = function () {
    var s = Store.settings;
    return page('Our story', 'Made with spice, served with heart',
      '<div class="collage">' + ['pizza-pepperoni', 'grill-mixed', 'burger-smash'].map(function (id) { var it = P.findItem(Store.menu, id); return it ? '<img alt="' + esc(it.name) + '" src="' + ART.imageFor(it) + '">' : ''; }).join('') + '</div>' +
      '<p>SpiceHaven started with a simple idea: the takeaway favourites everyone loves — wings, pizza, burgers — cooked with the care and real spice of a family kitchen. Our grill brings tandoor-style classics like chicken tikka, seekh kebabs and lamb chops to ' + esc(s.city) + '.</p>' +
      '<h2>What makes us different</h2><ul class="ticks"><li>Chicken marinated overnight, every day, in our own blends</li><li>Pizza dough proved for 48 hours for a light, crisp base</li><li>' + (s.halal ? '100% halal meat' : 'Carefully sourced meat') + ' from trusted UK suppliers</li><li>Clear allergen labelling on every single dish</li><li>Online prices and offers you won’t find on the delivery apps</li></ul>' +
      '<h2>Order direct, support local</h2><p>When you order on our own website, more of your money stays with a local business, and you get our best prices and offers. Thank you for supporting SpiceHaven.</p><p><a class="btn" href="#menu">See the menu</a></p>');
  };
  V.contact = function () {
    var s = Store.settings;
    return '<div class="wrap page-head"><span class="eyebrow">Contact</span><h1 style="font-size:clamp(2rem,4vw,3.2rem)">We’d love to hear from you</h1></div>' +
      '<div class="wrap contact-grid"><div class="card"><h3>Get in touch</h3><div class="contact-list">' +
        '<a href="' + telHref(s.phone) + '"><span class="ti">' + icon('phone') + '</span><span><b>Call to order</b><br>' + esc(s.phone) + '</span></a>' +
        '<a href="mailto:' + esc(s.email) + '"><span class="ti">' + icon('mail') + '</span><span><b>Email</b><br>' + esc(s.email) + '</span></a>' +
        '<a href="https://www.google.com/maps/search/' + encodeURIComponent(addressText()) + '" target="_blank" rel="noopener"><span class="ti">' + icon('pin') + '</span><span><b>Find us</b><br>' + esc(addressText()) + '</span></a>' +
        '</div><h3 style="margin-top:28px">Opening hours</h3>' + hoursTable() + '</div>' +
      '<div class="card"><h3>Send us a message</h3><p class="muted">Feedback, catering enquiries or questions about an order.</p><form id="contactForm" novalidate><div class="fields">' +
        '<div class="field" data-f="cname"><label for="c-name">Name</label><input id="c-name" required autocomplete="name"><span class="msg"></span></div><div class="field" data-f="cemail"><label for="c-email">Email</label><input id="c-email" type="email" required autocomplete="email"><span class="msg"></span></div>' +
        '<div class="field full"><label for="c-topic">Topic</label><select id="c-topic"><option>General question</option><option>Feedback on an order</option><option>Catering / large order</option><option>Allergy question</option></select></div>' +
        '<div class="field full" data-f="cmsg"><label for="c-msg">Message</label><textarea id="c-msg" rows="5" required maxlength="2000"></textarea><span class="msg"></span></div></div>' +
        '<div class="hp" aria-hidden="true"><label for="c-website">Leave this empty</label><input id="c-website" tabindex="-1" autocomplete="off"></div>' + '<button class="btn" type="submit" style="margin-top:14px">Send message</button><div id="contactMsg" style="margin-top:12px"></div></form></div></div>';
  };
  V.allergens = function () {
    var A = SEED.ALLERGENS;
    return page('Food safety', 'Allergen guide',
      '<p>We take allergies seriously. The table shows which of the 14 major allergens (as defined by UK food law) are <b>ingredients</b> in each dish. Our kitchen handles all 14 allergens, so we cannot guarantee that any dish is free from traces.</p><div class="alert"><b>Severe allergy?</b> Please call us on ' + esc(Store.settings.phone) + ' before ordering so we can talk you through the options.</div>' +
      '<div class="table-scroll"><table class="atable"><thead><tr><th>Dish</th>' + A.map(function (a) { return '<th>' + esc(a.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      Store.menu.items.map(function (i) { return '<tr><td>' + esc(i.name) + '</td>' + A.map(function (a) { var y = (i.allergens || []).indexOf(a.id) !== -1; return '<td class="' + (y ? 'y' : '') + '">' + (y ? '●' : '') + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><p class="muted" style="margin-top:14px">Extras, dips and sauces you add may contain further allergens. Recipes can change; this guide is updated whenever they do.</p>');
  };
  V.privacy = function () {
    var s = Store.settings;
    return page('Legal', 'Privacy notice',
      '<p>This notice explains how SpiceHaven (“we”) uses your personal information when you order from us, in line with the UK GDPR and the Data Protection Act 2018. Data controller: SpiceHaven, ' + esc(addressText()) + '. Contact: ' + esc(s.email) + '.</p>' +
      '<h2>What we collect</h2><ul><li>Your name, phone number and email address</li><li>Your delivery address and any delivery instructions</li><li>What you ordered, when, and how you paid (we never see or store your full card number — card payments are handled by Stripe)</li><li>Messages you send us through the contact form</li></ul>' +
      '<h2>Why we use it</h2><ul><li><b>To fulfil your order</b> (contract): preparing, delivering and contacting you about it.</li><li><b>To keep records</b> (legal obligation): accounting and tax records.</li><li><b>Marketing emails</b> (consent): only if you ticked the box. You can unsubscribe at any time.</li></ul>' +
      '<h2>How long we keep it</h2><p>Order records are kept for 6 years for tax purposes. Marketing preferences are kept until you unsubscribe.</p>' +
      '<h2>Who we share it with</h2><p>Only with services needed to run your order: our payment provider (Stripe), our email provider, and our hosting provider. We never sell your data.</p>' +
      '<h2>Your rights</h2><p>You can ask to access, correct or delete your data, or object to how we use it, by emailing ' + esc(s.email) + '. You can also complain to the Information Commissioner’s Office (ico.org.uk).</p>' +
      '<h2>Storage on your device</h2><p>See our <a href="#cookies">cookie notice</a>.</p>');
  };
  V.terms = function () {
    var s = Store.settings;
    return page('Legal', 'Terms of ordering',
      '<h2>1. About us</h2><p>These terms apply to orders placed with SpiceHaven, ' + esc(addressText()) + ' (phone ' + esc(s.phone) + ', email ' + esc(s.email) + ').</p>' +
      '<h2>2. Your order</h2><p>When you place an order you will receive an order number. A contract is formed when we accept your order. We may decline an order, for example if an item is unavailable or we cannot deliver to your address; if you have paid, you will be refunded in full.</p>' +
      '<h2>3. Prices & payment</h2><p>All prices are in pounds sterling and include VAT where applicable. Delivery fees and minimum order values depend on your postcode and are shown before you pay. Cash orders are paid on delivery or collection. Card payments are processed securely by Stripe.</p>' +
      '<h2>4. Delivery & collection times</h2><p>Times are estimates. We will always try to deliver on time but delays can happen at busy periods or due to weather and traffic.</p>' +
      '<h2>5. Offers & promo codes</h2><p>One promo code per order. Codes cannot be exchanged for cash and may be withdrawn at any time. Where an automatic offer and a code both apply, the larger single discount is used.</p>' +
      '<h2>6. Photos</h2><p>Photos and illustrations are serving suggestions. Portions and presentation may vary.</p>' +
      '<h2>7. Allergies</h2><p>Allergen information is provided for every dish. Our food is prepared in a kitchen that handles all major allergens and we cannot guarantee the absence of traces.</p>' +
      '<h2>8. Problems with your order</h2><p>If something is wrong, call us within 24 hours on ' + esc(s.phone) + '. Your statutory rights under the Consumer Rights Act 2015 are not affected. As food is perishable and made to order, the 14-day cancellation right does not apply once preparation has started.</p>' +
      '<h2>9. Age-restricted items</h2><p>We do not sell alcohol or energy drinks to anyone under 18.</p>' +
      '<h2>10. Law</h2><p>These terms are governed by the law of England and Wales.</p>');
  };
  V.cookies = function () {
    return page('Legal', 'Cookies & storage',
      '<p>We do not use advertising, analytics or tracking cookies.</p><p>We use your browser’s local storage, which is strictly necessary for the site to work, to remember:</p><ul><li>your basket and delivery/collection choice</li><li>your checkout details (so you don’t have to retype them)</li><li>your recent order numbers so you can track them</li><li>that you’ve seen this notice</li></ul><p>Card payments open Stripe’s secure page, which sets its own essential fraud-prevention cookies. You can clear stored data at any time in your browser settings, or with the button below.</p><p><button class="btn btn-ghost" id="clearData">Clear my saved data</button></p>');
  };
  V.notfound = function () { return '<div class="confirm"><h1>Page not found</h1><p class="muted">That page doesn’t exist.</p><a class="btn" href="#home">Go home</a></div>'; };

  /* ================= router ================= */
  var ROUTES = ['home', 'menu', 'offers', 'checkout', 'confirm', 'track', 'about', 'contact', 'allergens', 'privacy', 'terms', 'cookies'];
  var TITLES = { home: 'SpiceHaven Northampton | Wings, Pizza & Spice Grill | Order Online', menu: 'Menu | SpiceHaven Northampton', offers: 'Offers | SpiceHaven', checkout: 'Checkout | SpiceHaven', confirm: 'Order confirmed | SpiceHaven', track: 'Track your order | SpiceHaven', about: 'Our story | SpiceHaven', contact: 'Contact | SpiceHaven', allergens: 'Allergens | SpiceHaven', privacy: 'Privacy | SpiceHaven', terms: 'Terms | SpiceHaven', cookies: 'Cookies | SpiceHaven' };
  function currentRoute() { var h = (location.hash || '').replace('#', ''); if (!h) return 'home'; return ROUTES.indexOf(h) !== -1 ? h : (h.indexOf('cat-') === 0 ? 'menu' : 'notfound'); }
  var pendingJump = null;
  function route() {
    if (!Store.menu) return;
    var r = currentRoute();
    clearTimeout(pollTimer); closeDrawer(); closeModal(); closeMnav();
    $('#view').innerHTML = (V[r] || V.notfound)();
    document.title = TITLES[r] || TITLES.home;
    $$('.nav a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === r); });
    if (r === 'menu') { renderMenuList(); if (pendingJump) { var j = pendingJump; pendingJump = null; setTimeout(function () { jumpTo(j); }, 60); } else window.scrollTo(0, 0); }
    else if (pendingJump) { var t = document.getElementById(pendingJump); pendingJump = null; if (t) setTimeout(function () { t.scrollIntoView({ behavior: 'smooth' }); }, 60); }
    else window.scrollTo(0, 0);
    if (r === 'checkout') renderCheckoutSummary();
    if (r === 'confirm') { var last = ls.get('sh_last_order', null); if (last) showOrder($('#confirmEl'), last.id, last.token, null, true); else $('#confirmEl').innerHTML = '<h1>No recent order</h1><a class="btn" href="#menu">Start an order</a>'; }
    renderBasketAll();
    var v = $('#view'); v.classList.remove('route-in'); void v.offsetWidth; v.classList.add('route-in');
    reveal();
    heroShow();
    $('#view').focus({ preventScroll: true });
  }

  /* hero showcase: tiles cross-fade through signature dishes, tilt with the pointer */
  var heroTimer = null;
  function heroShow() {
    clearInterval(heroTimer); heroTimer = null;
    var box = $('.hero-mosaic'); if (!box) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var art = box.parentNode;
    if (!reduce && window.matchMedia('(hover: hover)').matches) {
      art.addEventListener('pointermove', function (e) {
        var r = art.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        box.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg'); box.style.setProperty('--ry', (x * 8).toFixed(2) + 'deg');
      });
      art.addEventListener('pointerleave', function () { box.style.setProperty('--rx', '0deg'); box.style.setProperty('--ry', '0deg'); });
    }
    if (reduce) return;
    var shown = $$('.hm', box).map(function (f) { return f.getAttribute('data-id'); });
    var pool = Store.menu.items.filter(function (it) { return it.available !== false && window.SHPhotos && SHPhotos[it.id] && it.cat !== 'drinks' && it.cat !== 'kids'; }).map(function (it) { return it.id; });
    var slot = 0;
    heroTimer = setInterval(function () {
      if (document.hidden || !document.body.contains(box)) { if (!document.body.contains(box)) clearInterval(heroTimer); return; }
      if (box.getBoundingClientRect().bottom < 0) return;
      var free = pool.filter(function (id) { return shown.indexOf(id) < 0; }); if (!free.length) return;
      var id = free[Math.floor(Math.random() * free.length)], it = P.findItem(Store.menu, id), fig = $$('.hm', box)[slot]; if (!it || !fig) return;
      var img = new Image(); img.alt = ''; img.src = ART.imageFor(it);
      img.onload = function () {
        var old = fig.querySelector('img'), cap = fig.querySelector('figcaption');
        img.className = 'hm-next'; fig.insertBefore(img, cap);
        cap.classList.add('swap');
        requestAnimationFrame(function () { requestAnimationFrame(function () { img.classList.add('on'); old.classList.add('out'); }); });
        setTimeout(function () { cap.textContent = it.name.replace(/\s*\(.*\)\s*$/, ''); cap.classList.remove('swap'); }, 450);
        setTimeout(function () { if (old.parentNode) old.parentNode.removeChild(old); img.className = ''; }, 1300);
        fig.setAttribute('data-id', id);
      };
      shown[slot] = id; slot = (slot + 1) % shown.length;
    }, 2600);
  }

  /* subtle 3D tilt + light sheen on cards (pointer devices only) */
  (function () {
    if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var SEL = '.cat-card,.offer,.step,.grid-items .item', cur = null;
    document.addEventListener('pointermove', function (e) {
      var c = e.target.closest && e.target.closest(SEL);
      if (cur && cur !== c) { cur.classList.remove('tilting'); cur.style.removeProperty('--tx'); cur.style.removeProperty('--ty'); cur = null; }
      if (!c) return; cur = c; c.classList.add('tilting');
      var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--tx', ((x - 0.5) * 7).toFixed(2) + 'deg'); c.style.setProperty('--ty', ((0.5 - y) * 6).toFixed(2) + 'deg');
      c.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    }, { passive: true });
  })();
  function reveal() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches, h = window.innerHeight || 800;
    $$('.reveal:not(.in)').forEach(function (x) { if (reduce || x.getBoundingClientRect().top < h * 0.94) x.classList.add('in'); });
  }
  var revTick = false;
  window.addEventListener('scroll', function () { if (revTick) return; revTick = true; requestAnimationFrame(function () { revTick = false; reveal(); }); }, { passive: true });
  window.addEventListener('resize', reveal);
  window.addEventListener('beforeprint', function () { $$('.reveal').forEach(function (x) { x.classList.add('in'); }); });
  function jumpTo(catId) { var el = document.getElementById('cat-' + catId); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  /* ================= events ================= */
  function setMode(m) {
    if (m !== 'delivery' && m !== 'collection') return;
    Cart.s.mode = m; Cart.save();
    $$('[data-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === m); });
    var r = currentRoute();
    if (r === 'checkout') { var f = $('#coForm'); if (f) readCheckout(f); route(); }
    else if (r === 'home') { var ob = $('#ob-hero'); if (ob) ob.outerHTML = orderBox('hero'); }
  }
  function closeMnav() { var mn = $('#mnav'); mn.setAttribute('inert', ''); mn.setAttribute('aria-hidden', 'true'); mn.classList.remove('open'); $('#burgerBtn').setAttribute('aria-expanded', 'false'); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-quick],[data-reorder],[data-item],[data-mode],[data-q],[data-close],[data-close-modal],[data-mq],[data-jump],[data-cat],[data-code],[data-filter],[data-track],[data-scroll],#clearFilters,#clearData,#addToBasket,.code');
    if (!t) return;
    if (t.matches('[data-quick]')) { e.preventDefault(); var qi = P.findItem(Store.menu, t.getAttribute('data-quick')); if (!qi) return; Cart.add(qi.id, {}, 1, ''); flyToCart(t); toast(qi.name + ' added'); bump(); return; }
    if (t.matches('[data-reorder]')) { e.preventDefault(); reorder(); return; }
    if (t.matches('[data-item]')) { e.preventDefault(); openItem(t.getAttribute('data-item')); return; }
    if (t.matches('[data-mode]')) { e.preventDefault(); setMode(t.getAttribute('data-mode')); return; }
    if (t.matches('[data-q]')) {
      var key = t.getAttribute('data-q'), d = Number(t.getAttribute('data-d'));
      var l = Cart.s.lines.filter(function (x) { return x.key === key; })[0]; if (l) Cart.setQty(key, Math.max(0, Math.min(50, l.qty + d)));
      return;
    }
    if (t.matches('[data-close]')) { closeDrawer(); return; }
    if (t.matches('[data-close-modal]')) { closeModal(); return; }
    if (t.matches('[data-mq]')) { modalState.qty = Math.max(1, Math.min(50, modalState.qty + Number(t.getAttribute('data-mq')))); updateModal(); return; }
    if (t.matches('#addToBasket')) {
      modalState.tried = true; modalState.note = $('#itemNote').value.trim();
      var pl = updateModal();
      if (pl.errors.length) { var bad = $('.og.invalid'); if (bad) bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      Cart.add(modalState.item.id, JSON.parse(JSON.stringify(modalState.sel)), modalState.qty, modalState.note);
      toast(modalState.qty + ' × ' + modalState.item.name + ' added'); bump();
      closeModal(); return;
    }
    if (t.matches('[data-jump]')) { e.preventDefault(); jumpTo(t.getAttribute('data-jump')); return; }
    if (t.matches('[data-cat]')) { pendingJump = t.getAttribute('data-cat'); if (currentRoute() === 'menu') { e.preventDefault(); jumpTo(pendingJump); pendingJump = null; } return; }
    if (t.matches('[data-scroll]')) { pendingJump = t.getAttribute('data-scroll'); if (currentRoute() === 'home') { e.preventDefault(); var el = document.getElementById(pendingJump); pendingJump = null; if (el) el.scrollIntoView({ behavior: 'smooth' }); } return; }
    if (t.matches('[data-code]')) { Cart.s.promo = t.getAttribute('data-code'); Cart.save(); $$('.offer .code').forEach(function (b) { var on = b === t; b.classList.toggle('on', on); var ap = b.querySelector('.ap'); if (ap) ap.textContent = on ? 'Added \u2713' : 'Apply'; }); toast('Code ' + Cart.s.promo + ' added to your basket'); return; }
    if (t.matches('[data-filter]')) { var f = t.getAttribute('data-filter'); menuFilter[f] = !menuFilter[f]; t.setAttribute('aria-pressed', menuFilter[f]); renderMenuList(); return; }
    if (t.matches('#clearFilters')) { menuFilter = { q: '', veg: false, halal: false, spicy: false, popular: false }; route(); return; }
    if (t.matches('[data-track]')) { e.preventDefault(); showOrder($('#trackEl'), t.getAttribute('data-track'), t.getAttribute('data-token'), null, false); return; }
    if (t.matches('#clearData')) { ['sh_cart', 'sh_checkout', 'sh_my_orders', 'sh_last_order', 'sh_cookie'].forEach(function (k) { try { localStorage.removeItem(k); } catch (x) {} }); Cart.s = { mode: 'delivery', postcode: '', lines: [], promo: '' }; renderBasketAll(); toast('Your saved data has been cleared'); return; }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (modalState && t.name && t.name.indexOf('g-') === 0) {
      var gid = t.name.slice(2), g = modalState.item.options.filter(function (x) { return x.id === gid; })[0];
      var checked = $$('input[name="g-' + gid + '"]:checked').map(function (i) { return i.value; });
      if (g.type === 'multi' && g.max && checked.length > g.max) { t.checked = false; toast('You can choose up to ' + g.max); checked = checked.filter(function (v) { return v !== t.value; }); }
      modalState.sel[gid] = checked; if (!checked.length) delete modalState.sel[gid];
      updateModal(); return;
    }
    if (t.name === 'payment') { $$('.pay-opt').forEach(function (p) { p.classList.toggle('on', p.contains($('input[name=payment]:checked'))); }); }
    if (t.closest && t.closest('#coForm')) { readCheckout($('#coForm')); renderCheckoutSummary(); }
  });
  document.addEventListener('input', function (e) {
    var fb = e.target.closest && e.target.closest('.field.bad'); if (fb) { fb.classList.remove('bad'); var mm = $('.msg', fb); if (mm) mm.textContent = ''; }
    if (e.target.id === 'msearch') { menuFilter.q = e.target.value; clearTimeout(document._s); document._s = setTimeout(renderMenuList, 120); }
    if (e.target.id === 'f-postcode') { clearTimeout(document._p); document._p = setTimeout(function () { Cart.s.postcode = e.target.value.trim(); ls.set('sh_cart', Cart.s); renderCheckoutSummary(); renderBasketAll(); }, 300); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.id && f.id.indexOf('ob-') === 0) {
      e.preventDefault();
      var msg = $('.order-msg', f);
      if (Cart.s.mode === 'collection') { location.hash = '#menu'; return; }
      var z = P.findZone(f.postcode.value, Store.settings);
      if (!z.ok) { msg.className = 'order-msg err'; msg.textContent = z.message; return; }
      Cart.s.postcode = z.postcode; Cart.save();
      msg.className = 'order-msg ok'; msg.textContent = 'Great news — we deliver to ' + z.postcode + '! ' + (z.zone.fee ? money(z.zone.fee) + ' delivery' : 'Free delivery') + ', min order ' + money(z.zone.minOrder) + '.';
      setTimeout(function () { location.hash = '#menu'; }, 900);
      return;
    }
    if (f.hasAttribute('data-promo')) { e.preventDefault(); Cart.s.promo = $('input', f).value.trim().toUpperCase(); Cart.save(); var q = Cart.quote(); if (Cart.s.promo && q.promo && q.promo.ok) toast(q.promo.label + ' applied'); return; }
    if (f.id === 'coForm') return submitCheckout(e);
    if (f.id === 'trackForm') {
      e.preventDefault(); var id = $('#t-id').value.trim().toUpperCase(), ph = $('#t-phone').value;
      if (!id || !P.normalisePhone(ph)) { $('#trackMsg').innerHTML = '<div class="alert err">Please enter your order number and a valid UK phone number.</div>'; return; }
      showOrder($('#trackEl'), id, null, ph, false); return;
    }
    if (f.id === 'contactForm') {
      e.preventDefault();
      var bad = {};
      if ($('#c-name').value.trim().length < 2) bad.cname = 'Please enter your name.';
      if (!P.validEmail($('#c-email').value)) bad.cemail = 'Please enter a valid email.';
      if ($('#c-msg').value.trim().length < 10) bad.cmsg = 'Please write a little more (10+ characters).';
      $$('.field', f).forEach(function (el) { var k = el.getAttribute('data-f'); if (!k) return; el.classList.toggle('bad', !!bad[k]); $('.msg', el).textContent = bad[k] || ''; });
      if (Object.keys(bad).length) return;
      var body = { name: $('#c-name').value.trim(), email: $('#c-email').value.trim(), topic: $('#c-topic').value, message: $('#c-msg').value.trim(), website: $('#c-website').value };
      var done = function () { f.reset(); $('#contactMsg').innerHTML = '<div class="alert ok">Thanks ' + esc(body.name) + ' — your message has been received. We usually reply within one working day.</div>'; };
      if (Store.mode === 'api') api('api/contact', body).then(done).catch(function (er) { $('#contactMsg').innerHTML = '<div class="alert err">' + esc(er.message) + ' You can also email ' + esc(Store.settings.email) + '.</div>'; });
      else { var msgs = ls.get('sh_messages', []); msgs.unshift(Object.assign({ at: new Date().toISOString() }, body)); ls.set('sh_messages', msgs.slice(0, 200)); done(); }
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (modalState) closeModal(); else closeDrawer(); closeMnav(); }
    if (e.key === 'Tab' && modalState) { // focus trap
      var f = $$('#modal button, #modal input, #modal textarea, #modal a').filter(function (x) { return !x.disabled && x.offsetParent !== null; });
      if (!f.length) return; var first = f[0], last = f[f.length - 1];
      if (!$('#modal').contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  $('#modalBg').addEventListener('click', function (e) { if (e.target.id === 'modalBg') closeModal(); });
  $('#cartBtn').addEventListener('click', openDrawer);
  $('#mbar').addEventListener('click', openDrawer);
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#drawerBg').addEventListener('click', closeDrawer);
  $('#burgerBtn').addEventListener('click', function () { var mn = $('#mnav'); mn.removeAttribute('inert'); mn.setAttribute('aria-hidden', 'false'); mn.classList.add('open'); setTimeout(function () { $('#mnavClose').focus(); }, 50); this.setAttribute('aria-expanded', 'true'); });
  $('#mnavClose').addEventListener('click', closeMnav);
  $('#mnav').addEventListener('click', function (e) { if (e.target.tagName === 'A') closeMnav(); });
  window.addEventListener('scroll', function () { $('#hdr').classList.toggle('scrolled', window.scrollY > 10); }, { passive: true });
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', function (e) { // admin edits in another tab (demo mode)
    if (e.key === 'sh_menu' || e.key === 'sh_settings') Store.refresh().then(function () { renderChrome(); if (currentRoute() !== 'checkout') route(); });
  });
  $('#cookieOk').addEventListener('click', function () { ls.set('sh_cookie', 1); $('#cookie').hidden = true; });

  /* ================= boot ================= */
  Store.init().then(function () {
    renderChrome();
    route();
    if (!ls.get('sh_cookie', 0)) $('#cookie').hidden = false;
    if (Store.mode === 'demo') { var d = document.createElement('div'); d.className = 'demo-flag'; d.innerHTML = 'Live demo · <a href="admin.html">staff dashboard</a>'; document.body.appendChild(d); }
    setInterval(function () { renderChrome(); }, 60000);
    window.SH = { Store: Store, Cart: Cart }; // for testing/debug
  });
})();
