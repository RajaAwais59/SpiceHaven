/*!
 * SpiceHaven — shared business logic (pricing, postcodes, opening hours).
 * The SAME file runs in the browser (window.SHPricing) and on the Node server
 * (require), so the price a customer sees is exactly the price the server charges.
 * The server always recalculates totals — the browser's numbers are never trusted.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHPricing = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

  /* ---------- money (integer pence everywhere, no float drift) ---------- */
  function toPence(n) { return Math.round(Number(n || 0) * 100); }
  function fromPence(p) { return Math.round(p) / 100; }
  function money(n) {
    var v = Number(n || 0);
    return '£' + v.toFixed(2);
  }

  /* ---------- UK postcodes ---------- */
  var PC_RE = /^([A-Z]{1,2}[0-9][A-Z0-9]?)\s*([0-9][A-Z]{2})$/;
  function normalisePostcode(raw) {
    var s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var m = s.match(PC_RE);
    if (!m) return null;
    return { full: m[1] + ' ' + m[2], outward: m[1], inward: m[2] };
  }
  function findZone(postcode, settings) {
    var pc = normalisePostcode(postcode);
    if (!pc) return { ok: false, reason: 'invalid', message: 'Please enter a valid UK postcode, e.g. NN1 1AA.' };
    var zones = (settings && settings.zones) || [];
    for (var i = 0; i < zones.length; i++) {
      var z = zones[i];
      if (z.active === false) continue;
      if ((z.districts || []).map(function (d) { return String(d).toUpperCase().trim(); }).indexOf(pc.outward) !== -1) {
        return { ok: true, zone: z, postcode: pc.full };
      }
    }
    return { ok: false, reason: 'out_of_area', postcode: pc.full, message: 'Sorry, we don’t deliver to ' + pc.full + ' yet. Collection is available.' };
  }

  /* ---------- UK phone ---------- */
  function normalisePhone(raw) {
    var s = String(raw || '').replace(/[^0-9+]/g, '');
    if (s.indexOf('+44') === 0) s = '0' + s.slice(3);
    else if (s.indexOf('44') === 0 && s.length === 12) s = '0' + s.slice(2);
    if (!/^0[1-9][0-9]{8,9}$/.test(s)) return null;
    return s;
  }
  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim()); }

  /* ---------- time in Europe/London regardless of server/browser zone ---------- */
  function londonParts(date) {
    var d = date || new Date();
    var fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    });
    var parts = {};
    fmt.formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
    var wd = parts.weekday.toLowerCase().slice(0, 3);
    var hour = Number(parts.hour) % 24;
    return { day: wd, ymd: parts.year + '-' + parts.month + '-' + parts.day, minutes: hour * 60 + Number(parts.minute) };
  }
  function hm(str) { var a = String(str).split(':'); return Number(a[0]) * 60 + Number(a[1] || 0); }
  function fmtMinutes(m) {
    m = ((m % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60), mm = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function prevDay(day) { return DAYS[(DAYS.indexOf(day) + 6) % 7]; }

  /** Opening windows that cover "minute-of-day" on a given day, handling past-midnight closes. */
  function windowsFor(day, settings) {
    var list = [];
    var today = (settings.hours && settings.hours[day]) || [];
    today.forEach(function (w) {
      var o = hm(w.open), c = hm(w.close);
      if (c <= o) c += 1440; // closes after midnight
      list.push({ start: o, end: c });
    });
    // spill-over from yesterday's late session (e.g. Fri 17:00 - 02:00 covers Sat 00:00-02:00)
    var y = (settings.hours && settings.hours[prevDay(day)]) || [];
    y.forEach(function (w) {
      var o = hm(w.open), c = hm(w.close);
      if (c <= o) list.push({ start: 0, end: c });
    });
    return list;
  }

  function isOpenAt(settings, date) {
    var p = londonParts(date);
    var wins = windowsFor(p.day, settings);
    for (var i = 0; i < wins.length; i++) if (p.minutes >= wins[i].start && p.minutes < wins[i].end) return { open: true, closesAt: fmtMinutes(wins[i].end), window: wins[i] };
    return { open: false };
  }

  /** Human status line + next opening time */
  function openStatus(settings, date) {
    var now = date || new Date();
    if (settings.ordersPaused) return { open: false, paused: true, label: 'Online ordering paused', detail: settings.pauseMessage || 'We are not taking online orders right now. Please call us.' };
    var st = isOpenAt(settings, now);
    if (st.open) return { open: true, label: 'Open now', detail: 'Taking orders until ' + st.closesAt };
    var p = londonParts(now);
    for (var add = 0; add < 7; add++) {
      var day = DAYS[(DAYS.indexOf(p.day) + add) % 7];
      var ws = ((settings.hours && settings.hours[day]) || []).map(function (w) { return hm(w.open); }).sort(function (a, b) { return a - b; });
      for (var j = 0; j < ws.length; j++) {
        if (add > 0 || ws[j] > p.minutes) {
          var when = add === 0 ? 'today' : add === 1 ? 'tomorrow' : DAY_NAMES[day];
          return { open: false, label: 'Closed now', detail: 'Opens ' + when + ' at ' + fmtMinutes(ws[j]) + ' — you can pre-order', nextDay: add, nextMinute: ws[j] };
        }
      }
    }
    return { open: false, label: 'Closed', detail: 'Opening hours coming soon' };
  }

  /**
   * Time slots customers may choose. Returns [{value:'ASAP'|'YYYY-MM-DDTHH:MM', label, day}]
   * Slots are every 15 minutes from (now + lead time) while the shop is open, today and tomorrow.
   */
  function timeSlots(settings, mode, date) {
    var now = date || new Date();
    var lead = mode === 'delivery' ? Number(settings.deliveryMins || 45) : Number(settings.collectionMins || 20);
    var out = [];
    if (settings.ordersPaused) return out;
    var openNow = isOpenAt(settings, now).open;
    if (openNow) out.push({ value: 'ASAP', label: 'As soon as possible (~' + lead + ' min)', day: 'Today' });
    for (var dayOffset = 0; dayOffset < 2; dayOffset++) {
      var base = new Date(now.getTime() + dayOffset * 86400000);
      var p = londonParts(base);
      var wins = windowsFor(p.day, settings);
      var nowMin = dayOffset === 0 ? londonParts(now).minutes : -1;
      var dayLabel = dayOffset === 0 ? 'Today' : 'Tomorrow';
      wins.forEach(function (w) {
        for (var m = w.start + lead; m <= w.end; m += 15) {
          var rounded = Math.ceil(m / 15) * 15;
          if (rounded > w.end || rounded >= 1440) continue;
          if (dayOffset === 0 && rounded < nowMin + lead) continue;
          var v = p.ymd + 'T' + fmtMinutes(rounded);
          if (!out.some(function (s) { return s.value === v; })) out.push({ value: v, label: dayLabel + ' ' + fmtMinutes(rounded), day: dayLabel });
        }
      });
    }
    return out;
  }

  function slotIsValid(slot, settings, mode, date) {
    return timeSlots(settings, mode, date).some(function (s) { return s.value === slot; });
  }

  /* ---------- items & options ---------- */
  function findItem(menu, id) {
    for (var i = 0; i < menu.items.length; i++) if (menu.items[i].id === id) return menu.items[i];
    return null;
  }

  /** Price one configured line. choices = {groupId: [choiceId,...]} */
  function priceLine(item, choices, qty) {
    var errors = [];
    var unit = toPence(item.price);
    var picked = [];
    choices = choices || {};
    (item.options || []).forEach(function (g) {
      var sel = choices[g.id] || [];
      if (!Array.isArray(sel)) sel = [sel];
      sel = sel.filter(function (cid, idx) { return sel.indexOf(cid) === idx; });
      var min = g.required ? Math.max(1, g.min || 1) : (g.min || 0);
      var max = g.type === 'single' ? 1 : (g.max || 99);
      if (sel.length < min) errors.push('Please choose ' + (g.type === 'single' ? 'a' : 'at least ' + min) + ' ' + g.name.toLowerCase() + ' for ' + item.name + '.');
      if (sel.length > max) errors.push('You can choose up to ' + max + ' for ' + g.name + '.');
      sel.forEach(function (cid) {
        var c = (g.choices || []).filter(function (x) { return x.id === cid; })[0];
        if (!c) { errors.push('An option for ' + item.name + ' is no longer available.'); return; }
        if (c.available === false) { errors.push(c.name + ' is unavailable right now.'); return; }
        if (g.replacesPrice) unit = toPence(c.price); else unit += toPence(c.price || 0);
        picked.push({ group: g.name, name: c.name, price: Number(c.price || 0) });
      });
    });
    Object.keys(choices).forEach(function (gid) {
      if (!(item.options || []).some(function (g) { return g.id === gid; })) errors.push('Unknown option on ' + item.name + '.');
    });
    qty = Math.floor(Number(qty));
    if (!(qty >= 1 && qty <= 50)) errors.push('Quantity for ' + item.name + ' must be between 1 and 50.');
    return { unitPence: unit, totalPence: unit * (qty || 0), picked: picked, errors: errors, qty: qty };
  }

  function lineKey(itemId, choices) {
    var c = choices || {};
    return itemId + '|' + Object.keys(c).sort().map(function (k) { return k + ':' + [].concat(c[k]).sort().join(','); }).join(';');
  }

  /* ---------- promos ---------- */
  function evalPromo(code, subtotalP, settings, ctx) {
    if (!code) return null;
    var c = String(code).trim().toUpperCase();
    var promos = settings.promos || [];
    var p = promos.filter(function (x) { return String(x.code).toUpperCase() === c; })[0];
    if (!p || p.active === false) return { ok: false, message: 'That promo code isn’t valid.' };
    if (p.expires && new Date(p.expires + 'T23:59:59Z').getTime() < (ctx.now || new Date()).getTime()) return { ok: false, message: 'That promo code has expired.' };
    if (p.minSubtotal && subtotalP < toPence(p.minSubtotal)) return { ok: false, message: 'Spend ' + money(p.minSubtotal) + ' or more to use ' + c + '.' };
    if (p.firstOrderOnly && ctx.isReturning) return { ok: false, message: c + ' is for first orders only.' };
    if (p.mode && ctx.mode && p.mode !== ctx.mode) return { ok: false, message: c + ' is valid on ' + p.mode + ' orders only.' };
    var d = p.type === 'percent' ? Math.round(subtotalP * Number(p.value) / 100) : toPence(p.value);
    d = Math.min(d, subtotalP);
    return { ok: true, code: c, discountPence: d, label: p.label || (p.type === 'percent' ? p.value + '% off (' + c + ')' : money(p.value) + ' off (' + c + ')') };
  }

  /**
   * THE price calculation. Used for display in the browser and for the authoritative
   * charge on the server.
   * input: { lines:[{itemId, qty, choices, note}], mode:'delivery'|'collection', postcode, promoCode }
   */
  function quote(input, menu, settings, ctx) {
    ctx = ctx || {};
    var errors = [], warnings = [];
    var mode = input.mode === 'collection' ? 'collection' : 'delivery';
    var lines = [];
    var subtotal = 0;
    (input.lines || []).forEach(function (l) {
      var item = findItem(menu, l.itemId);
      if (!item) { errors.push('An item in your basket is no longer on the menu.'); return; }
      if (item.available === false) { errors.push(item.name + ' is sold out right now.'); return; }
      var cat = (menu.categories || []).filter(function (c) { return c.id === item.cat; })[0];
      if (cat && cat.available === false) { errors.push(item.name + ' is unavailable right now.'); return; }
      var pl = priceLine(item, l.choices, l.qty);
      errors = errors.concat(pl.errors);
      subtotal += pl.totalPence;
      lines.push({ key: l.key, itemId: item.id, name: item.name, qty: pl.qty, unit: fromPence(pl.unitPence), total: fromPence(pl.totalPence), options: pl.picked, note: String(l.note || '').slice(0, 200), choices: l.choices || {} });
    });
    if (!lines.length && !errors.length) errors.push('Your basket is empty.');

    // automatic offer (e.g. 10% off online orders over £25)
    var discount = 0, discountLabel = '';
    var auto = settings.autoOffer;
    if (auto && auto.active && subtotal >= toPence(auto.minSubtotal || 0) && (!auto.mode || auto.mode === mode)) {
      discount = Math.round(subtotal * Number(auto.percent) / 100);
      discountLabel = auto.label || (auto.percent + '% online discount');
    }
    var promo = null;
    if (input.promoCode) {
      promo = evalPromo(input.promoCode, subtotal, settings, { now: ctx.now, isReturning: ctx.isReturning, mode: mode });
      if (promo && promo.ok) {
        // best single discount wins — promos don't stack with the automatic offer
        if (promo.discountPence >= discount) { discount = promo.discountPence; discountLabel = promo.label; }
        else warnings.push('Your automatic discount is better than ' + promo.code + ', so we kept it.');
      }
    }

    var deliveryFee = 0, zone = null, minOrder = toPence(settings.collectionMinOrder || 0);
    if (mode === 'delivery') {
      if (input.postcode) {
        var z = findZone(input.postcode, settings);
        if (!z.ok) errors.push(z.message);
        else {
          zone = { id: z.zone.id, name: z.zone.name, postcode: z.postcode };
          deliveryFee = toPence(z.zone.fee);
          minOrder = toPence(z.zone.minOrder || 0);
          if (z.zone.freeOver && subtotal >= toPence(z.zone.freeOver)) deliveryFee = 0;
        }
      } else if (ctx.requirePostcode) {
        errors.push('Please enter your delivery postcode.');
      }
    }
    if (lines.length && subtotal < minOrder) errors.push('Minimum order for ' + (mode === 'delivery' ? 'delivery to your area' : 'collection') + ' is ' + money(fromPence(minOrder)) + '. Add ' + money(fromPence(minOrder - subtotal)) + ' more.');

    var serviceFee = toPence(settings.serviceFee || 0);
    if (!lines.length) serviceFee = 0;
    var total = subtotal - discount + deliveryFee + serviceFee;
    return {
      ok: errors.length === 0, errors: errors, warnings: warnings, mode: mode, lines: lines, zone: zone,
      subtotal: fromPence(subtotal), discount: fromPence(discount), discountLabel: discountLabel,
      promo: promo, deliveryFee: fromPence(deliveryFee), serviceFee: fromPence(serviceFee),
      minOrder: fromPence(minOrder), total: fromPence(Math.max(0, total)),
      freeDeliveryOver: zone && settings.zones ? (settings.zones.filter(function (x) { return x.id === zone.id; })[0] || {}).freeOver || null : null
    };
  }

  return {
    DAYS: DAYS, DAY_NAMES: DAY_NAMES,
    money: money, toPence: toPence, fromPence: fromPence,
    normalisePostcode: normalisePostcode, findZone: findZone,
    normalisePhone: normalisePhone, validEmail: validEmail,
    londonParts: londonParts, isOpenAt: isOpenAt, openStatus: openStatus,
    timeSlots: timeSlots, slotIsValid: slotIsValid, fmtMinutes: fmtMinutes, hm: hm,
    findItem: findItem, priceLine: priceLine, lineKey: lineKey, evalPromo: evalPromo, quote: quote
  };
});
