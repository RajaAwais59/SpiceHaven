'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/shared/pricing.js');
const SEED = require('../public/shared/seed.js');
const clone = o => JSON.parse(JSON.stringify(o));
const menu = SEED.menu;
const S = () => clone(SEED.settings);
const at = iso => new Date(iso); // UTC instants; Nov = GMT so London == UTC

test('postcodes: normalise and validate UK formats', () => {
  assert.equal(P.normalisePostcode('nn26bu').full, 'NN2 6BU');
  assert.equal(P.normalisePostcode(' NN1  1aa ').outward, 'NN1');
  assert.equal(P.normalisePostcode('SW1A1AA').full, 'SW1A 1AA');
  assert.equal(P.normalisePostcode('12345'), null);
  assert.equal(P.normalisePostcode(''), null);
});

test('phones: UK mobile & landline, +44 formats', () => {
  assert.equal(P.normalisePhone('+44 7492 600348'), '07492600348');
  assert.equal(P.normalisePhone('07492 600348'), '07492600348');
  assert.equal(P.normalisePhone('447492600348'), '07492600348');
  assert.equal(P.normalisePhone('01604 951464'), '01604951464');
  assert.equal(P.normalisePhone('12345'), null);
  assert.equal(P.normalisePhone('0012345678'), null);
});

test('emails', () => {
  assert.ok(P.validEmail('awaisnad2@gmail.com'));
  assert.ok(!P.validEmail('nope@x'));
  assert.ok(!P.validEmail('a b@c.com'));
});

test('delivery zones: lookup, out of area, inactive zone', () => {
  const s = S();
  assert.equal(P.findZone('NN2 6BU', s).zone.id, 'z1');
  assert.equal(P.findZone('nn5 7aa', s).zone.id, 'z2');
  assert.equal(P.findZone('MK1 1AA', s).reason, 'out_of_area');
  assert.equal(P.findZone('bad', s).reason, 'invalid');
  s.zones[0].active = false;
  assert.equal(P.findZone('NN1 1AA', s).ok, false);
});

test('priceLine: size replaces price, extras add, required groups enforced', () => {
  const pizza = P.findItem(menu, 'pizza-margherita');
  let r = P.priceLine(pizza, { size: ['12'], crust: ['stuffed'], toppings: ['mozz', 'chicken'] }, 2);
  // 10.99 + 1.50 + 1.00 + 1.20 = 14.69 ×2
  assert.equal(r.unitPence, 1469); assert.equal(r.totalPence, 2938); assert.deepEqual(r.errors, []);
  r = P.priceLine(pizza, { size: ['12'] }, 1);
  assert.ok(r.errors.some(e => /base/i.test(e)), 'crust is required');
  r = P.priceLine(pizza, { size: ['12', '14'], crust: ['thin'] }, 1);
  assert.ok(r.errors.length, 'single group allows one choice');
  r = P.priceLine(pizza, { size: ['99'], crust: ['thin'] }, 1);
  assert.ok(r.errors.some(e => /no longer available/.test(e)));
  r = P.priceLine(pizza, { size: ['10'], crust: ['thin'], hacker: ['x'] }, 1);
  assert.ok(r.errors.some(e => /Unknown option/.test(e)));
  r = P.priceLine(pizza, { size: ['10'], crust: ['thin'] }, 0);
  assert.ok(r.errors.some(e => /Quantity/.test(e)));
  r = P.priceLine(pizza, { size: ['10'], crust: ['thin'] }, 51);
  assert.ok(r.errors.some(e => /Quantity/.test(e)));
  const fries = P.findItem(menu, 'side-fries');
  assert.equal(P.priceLine(fries, { size: ['large'], season: ['masala'] }, 1).unitPence, 379);
});

test('quote: delivery fee, minimum order and free delivery threshold', () => {
  const s = S();
  s.autoOffer.active = false;
  const wings = { itemId: 'wings-peri', qty: 1, choices: { qty: ['6'], sauce: ['hot'] } };
  let q = P.quote({ lines: [wings], mode: 'delivery', postcode: 'NN2 6BU' }, menu, s);
  assert.equal(q.subtotal, 5.99); assert.ok(q.errors.some(e => /Minimum order/.test(e)));
  q = P.quote({ lines: [Object.assign({}, wings, { qty: 3 })], mode: 'delivery', postcode: 'NN2 6BU' }, menu, s);
  assert.equal(q.subtotal, 17.97); assert.equal(q.deliveryFee, 1.99); assert.equal(q.total, 19.96); assert.ok(q.ok);
  q = P.quote({ lines: [Object.assign({}, wings, { qty: 6 })], mode: 'delivery', postcode: 'NN2 6BU' }, menu, s);
  assert.equal(q.deliveryFee, 0, 'free over £30');
  q = P.quote({ lines: [wings], mode: 'collection' }, menu, s);
  assert.ok(q.ok); assert.equal(q.total, 5.99);
  q = P.quote({ lines: [wings], mode: 'delivery', postcode: 'MK1 1AA' }, menu, s);
  assert.ok(!q.ok);
  q = P.quote({ lines: [wings], mode: 'delivery' }, menu, s, { requirePostcode: true });
  assert.ok(q.errors.some(e => /postcode/.test(e)));
});

test('quote: automatic offer vs promo code — best single discount wins', () => {
  const s = S();
  const big = { itemId: 'deal-family', qty: 1, choices: { pizza1: ['margherita'], pizza2: ['tikka'], sauce: ['bbq'], bottle: ['coke'] } }; // 34.99
  let q = P.quote({ lines: [big], mode: 'collection' }, menu, s);
  assert.equal(q.discount, 3.50); assert.match(q.discountLabel, /10%/);
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'collect20' }, menu, s);
  assert.equal(q.discount, 7.00); assert.equal(q.total, 27.99);
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'HAVEN5' }, menu, s); // £5 needs £35 min
  assert.equal(q.promo.ok, false); assert.equal(q.discount, 3.50);
  q = P.quote({ lines: [big], mode: 'delivery', postcode: 'NN1 1AA', promoCode: 'COLLECT20' }, menu, s);
  assert.equal(q.promo.ok, false, 'collection-only code');
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'WELCOME10' }, menu, s, { isReturning: true });
  assert.equal(q.promo.ok, false, 'first order only');
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'WELCOME10' }, menu, s, { isReturning: false });
  assert.equal(q.discount, 5.25);
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'FAKE' }, menu, s);
  assert.equal(q.promo.ok, false);
  s.promos.push({ code: 'OLD', type: 'fixed', value: 10, expires: '2020-01-01', active: true });
  q = P.quote({ lines: [big], mode: 'collection', promoCode: 'OLD' }, menu, s);
  assert.match(q.promo.message, /expired/);
});

test('quote: sold-out items and categories are rejected', () => {
  const m = clone(menu);
  P.findItem(m, 'burger-smash').available = false;
  let q = P.quote({ lines: [{ itemId: 'burger-smash', qty: 1, choices: { meal: ['no'] } }], mode: 'collection' }, m, S());
  assert.ok(q.errors.some(e => /sold out/.test(e)));
  m.categories.find(c => c.id === 'drinks').available = false;
  q = P.quote({ lines: [{ itemId: 'drink-water', qty: 1, choices: {} }], mode: 'collection' }, m, S());
  assert.ok(!q.ok);
  q = P.quote({ lines: [{ itemId: 'nope', qty: 1 }], mode: 'collection' }, m, S());
  assert.ok(!q.ok);
  q = P.quote({ lines: [], mode: 'collection' }, m, S());
  assert.ok(q.errors.some(e => /empty/.test(e)));
});

test('money never drifts (integer pence)', () => {
  const s = S(); s.autoOffer.active = false;
  const q = P.quote({ lines: [{ itemId: 'drink-can', qty: 3, choices: { drink: ['coke'] } }, { itemId: 'drink-water', qty: 7, choices: {} }], mode: 'collection' }, menu, s);
  assert.equal(q.total, 11.60); // 3×1.30 + 7×1.10
});

test('opening hours: open/closed, past-midnight closing, paused', () => {
  const s = S();
  assert.equal(P.isOpenAt(s, at('2026-11-05T13:00:00Z')).open, true);   // Thu 13:00
  assert.equal(P.isOpenAt(s, at('2026-11-05T23:30:00Z')).open, false);  // Thu 23:30 (closes 23:00)
  assert.equal(P.isOpenAt(s, at('2026-11-06T23:30:00Z')).open, false);  // Fri 23:30 closed (starter hours end at 23:00, no late-night licence assumed)
  s.hours.fri = [{ open: '12:00', close: '00:00' }];
  assert.equal(P.isOpenAt(s, at('2026-11-06T23:30:00Z')).open, true);   // Fri 23:30 open when closing at midnight
  s.hours.fri = [{ open: '17:00', close: '02:00' }];
  assert.equal(P.isOpenAt(s, at('2026-11-07T01:30:00Z')).open, true, 'Sat 01:30 covered by Fri late session');
  assert.equal(P.isOpenAt(s, at('2026-11-07T02:30:00Z')).open, false);
  assert.match(P.openStatus(S(), at('2026-11-05T09:00:00Z')).detail, /Opens today at 12:00/);
  assert.match(P.openStatus(S(), at('2026-11-05T23:30:00Z')).detail, /Opens tomorrow at 12:00/);
  const p = S(); p.ordersPaused = true;
  assert.equal(P.openStatus(p).paused, true);
  assert.equal(P.timeSlots(p, 'delivery').length, 0);
});

test('London time handles British Summer Time', () => {
  // 1 July 2026 11:30 UTC = 12:30 BST
  assert.equal(P.londonParts(at('2026-07-01T11:30:00Z')).minutes, 12 * 60 + 30);
  assert.equal(P.isOpenAt(S(), at('2026-07-01T11:30:00Z')).open, true);
});

test('time slots: ASAP only when open, lead time respected, 15-minute steps', () => {
  const s = S();
  let slots = P.timeSlots(s, 'delivery', at('2026-11-05T13:00:00Z'));
  assert.equal(slots[0].value, 'ASAP');
  assert.equal(slots[1].value, '2026-11-05T13:45');
  assert.ok(slots.every(x => x.value === 'ASAP' || /:(00|15|30|45)$/.test(x.value)));
  slots = P.timeSlots(s, 'collection', at('2026-11-05T09:00:00Z')); // closed, pre-order
  assert.notEqual(slots[0].value, 'ASAP');
  assert.equal(slots[0].value, '2026-11-05T12:30');
  assert.ok(P.slotIsValid('2026-11-05T12:30', s, 'collection', at('2026-11-05T09:00:00Z')));
  assert.ok(!P.slotIsValid('2026-11-05T03:00', s, 'collection', at('2026-11-05T09:00:00Z')));
  assert.ok(!P.slotIsValid('ASAP', s, 'collection', at('2026-11-05T09:00:00Z')));
});

test('seed data integrity: ids unique, every item in a category, options well-formed', () => {
  const ids = new Set();
  menu.items.forEach(i => {
    assert.ok(!ids.has(i.id), 'dup ' + i.id); ids.add(i.id);
    assert.ok(menu.categories.some(c => c.id === i.cat), i.id);
    (i.allergens || []).forEach(a => assert.ok(SEED.ALLERGENS.some(x => x.id === a), i.id + ' allergen ' + a));
    const gids = new Set();
    (i.options || []).forEach(g => { assert.ok(!gids.has(g.id), i.id + ' dup group ' + g.id); gids.add(g.id); const cids = new Set(); g.choices.forEach(c => { assert.ok(!cids.has(c.id)); cids.add(c.id); assert.ok(c.price >= 0); }); });
  });
  assert.equal(SEED.ALLERGENS.length, 14);
  assert.equal(SEED.settings.phone, '+44 7492 600348');
  assert.equal(SEED.settings.email, 'awaisnad2@gmail.com');
});
