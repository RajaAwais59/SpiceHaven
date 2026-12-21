/* End-to-end browser tests (Playwright + Chrome).
   Runs the real server on a temp data dir, then drives the site like a customer and like staff.
   Usage: npm run test:e2e   (first time: npx playwright install chromium) */
'use strict';
const os = require('os'), fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const { createApp } = require('../server/server.js');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'sh-shots');
fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
async function step(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + e.message.split('\n')[0]); }
}
function expect(c, m) { if (!c) throw new Error(m || 'assertion failed'); }
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.log('axe-core not installed: accessibility audit skipped'); }
const IGNORE = /fonts\.g|ERR_TUNNEL|ERR_NAME|ERR_CONNECTION|favicon|CORS policy|ERR_FAILED|Failed to load resource/;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-e2e-'));
  const app = createApp({ dataDir: dir, adminPassword: 'staffpass123', noRateLimit: true });
  const H = { open: '00:00', close: '00:00' };
  app.locals.db.settings.hours = { mon: [H], tue: [H], wed: [H], thu: [H], fri: [H], sat: [H], sun: [H] };
  const server = await new Promise(r => { const s = app.listen(0, () => r(s)); });
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const errors = [];
  const watch = p => { p.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); p.on('response', r => { const u = r.url(); if (r.status() >= 400 && !/api\/health|api\/admin\/(login|password|users|me)/.test(u)) errors.push(r.status() + ' ' + u); }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !IGNORE.test(m.text())) errors.push(m.text()); }); };

  console.log('\nDesktop customer journey (live server)');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); watch(page);
  let orderId;
  await step('home page renders with live status, offers and hours', async () => {
    await page.goto(base); await page.waitForSelector('.hero2 h1');
    expect(await page.textContent('#statusPill') === 'Open now', 'status pill');
    expect((await page.$$('.offer')).length >= 3, 'offers');
    expect(await page.$('#hours .today'), 'today highlighted');
    expect((await page.title()).includes('SpiceHaven'));
    await page.screenshot({ path: SHOTS + '/01-home.png' });
  });
  const photoCheck = async (pg, sel) => pg.evaluate(async sel => {
    const bad = [];
    for (const img of document.querySelectorAll(sel)) {
      img.loading = 'eager'; img.scrollIntoView(); if (!img.complete) await new Promise(r => { img.onload = img.onerror = r; setTimeout(r, 3000); });
      const r = img.getBoundingClientRect(); if (!r.width) continue;
      const box = r.width / r.height, src = img.naturalWidth / img.naturalHeight;
      if (!img.naturalWidth) bad.push('broken ' + img.src);
      else if (getComputedStyle(img).objectFit === 'cover' && Math.abs(box - src) > 0.04) bad.push('cropped ' + img.src.split('/').pop() + ' box ' + box.toFixed(2));
    }
    window.scrollTo(0, 0); return bad;
  }, sel);
  await step('every dish photo loads and is shown whole (4:3 frame, no cropping)', async () => {
    const bad = await photoCheck(page, '.hm img, .cat-card img, .item .ph img, .spot-photo, .story-art img');
    expect(!bad.length, bad.join(', '));
  });
  await step('postcode checker rejects bad/out-of-area and accepts NN2', async () => {
    await page.click('#cookieOk');
    await page.fill('#pc-hero', 'MK1 1AA'); await page.click('#ob-hero button[type=submit]');
    expect(/don.t deliver/.test(await page.textContent('#ob-hero .order-msg')), 'out of area');
    await page.fill('#pc-hero', 'nn26bu'); await page.click('#ob-hero button[type=submit]');
    expect(/we deliver to NN2 6BU/.test(await page.textContent('#ob-hero .order-msg')), 'in area');
    await page.waitForFunction(() => location.hash === '#menu');
  });
  await step('menu photos all load whole (desktop)', async () => {
    await page.waitForSelector('#menuList .item');
    const bad = await photoCheck(page, '#menuList .item .ph img');
    expect(!bad.length, bad.join(', '));
  });
  await step('menu search & filters', async () => {
    await page.fill('#msearch', 'paneer'); await page.waitForTimeout(250);
    const n = (await page.$$('#menuList .item')).length; expect(n >= 2, 'paneer results ' + n);
    await page.fill('#msearch', 'zzzz'); await page.waitForTimeout(250);
    expect(await page.$('#clearFilters'), 'empty state'); await page.click('#clearFilters');
    await page.click('[data-filter=veg]'); const veg = await page.$$eval('#menuList .item', els => els.length); expect(veg > 5 && veg < 25, 'veg ' + veg);
    await page.click('[data-filter=veg]');
    await page.screenshot({ path: SHOTS + '/02-menu.png' });
  });
  await step('item modal enforces required options and live price', async () => {
    await page.click('[data-item="wings-peri"]'); await page.waitForSelector('#modalBg.open');
    await page.click('#addToBasket');
    expect(await page.$('.og.invalid'), 'required flavour highlighted');
    await page.check('input[name="g-sauce"][value="hot"]');
    await page.click('[data-mq="1"]'); await page.click('[data-mq="1"]');
    expect((await page.textContent('#mprice')) === '£17.97', 'price ' + await page.textContent('#mprice'));
    await page.screenshot({ path: SHOTS + '/03-modal.png' });
    await page.click('#addToBasket'); await page.waitForSelector('#modalBg:not(.open)');
    expect((await page.textContent('#cartCount')) === '3', 'cart count');
  });
  await step('side basket totals, free-delivery nudge, promo errors', async () => {
    const t = await page.textContent('#sideBasket .grand'); expect(t.includes('£19.96'), t);
    expect((await page.textContent('#sideBasket')).includes('more for free delivery'));
    await page.fill('#promo-side', 'FAKE'); await page.click('#sideBasket [data-promo] button');
    expect((await page.textContent('#sideBasket')).includes('isn’t valid'), 'invalid promo msg');
    await page.fill('#promo-side', ''); await page.click('#sideBasket [data-promo] button');
  });
  await step('pizza with size + extras priced correctly', async () => {
    await page.click('[data-item="pizza-pepperoni"]'); await page.waitForSelector('#modalBg.open');
    await page.check('input[name="g-size"][value="14"]'); await page.check('input[name="g-crust"][value="stuffed"]'); await page.check('input[name="g-toppings"][value="mushroom"]');
    expect((await page.textContent('#mprice')) === '£17.29', await page.textContent('#mprice')); // 14.99+1.50+0.80
    await page.click('#addToBasket');
  });
  await step('quick add: one tap adds simple dishes, card shows basket count', async () => {
    await page.click('[data-quick="side-rings"]'); await page.waitForTimeout(150);
    await page.click('[data-quick="side-rings"]'); await page.waitForTimeout(150);
    expect((await page.textContent('[data-incart="side-rings"]')).trim() === '2 in basket', 'badge');
    expect(!(await page.$('#modalBg.open')), 'no modal for quick add');
    await page.click('#sideBasket [data-q][data-d="-999"] >> nth=-1'); // remove onion rings again
    await page.waitForTimeout(150);
    expect(await page.isHidden('[data-incart="side-rings"]'), 'badge hidden after remove');
  });
  await step('checkout validation shows field errors', async () => {
    await page.goto(base + '#checkout'); await page.waitForSelector('#coForm');
    await page.click('#placeBtn');
    expect((await page.$$('.field.bad')).length >= 3, 'bad fields');
    expect((await page.textContent('#coErrors')).length > 0);
  });
  await step('place a delivery order (cash)', async () => {
    await page.fill('#f-line1', '12 Semilong Road'); await page.fill('#f-postcode', 'NN2 6BU');
    await page.fill('#f-name', 'Hafiz Awais'); await page.fill('#f-phone', '07492 600348'); await page.fill('#f-email', 'awaisnad2@gmail.com');
    await page.check('input[name=terms]');
    const total = await page.textContent('#placeTotal'); expect(total === '£31.73', 'total ' + total); // 17.97 + 17.29 = 35.26, 10% auto offer -3.53, free delivery over £30
    await page.screenshot({ path: SHOTS + '/04-checkout.png', fullPage: true });
    expect(await page.$('.stepper .now'), 'stepper shown');
    await page.click('#placeBtn');
    await page.waitForFunction(() => location.hash === '#confirm'); await page.waitForSelector('.order-no');
    orderId = (await page.textContent('.order-no')).trim();
    expect(/^SH-/.test(orderId), orderId);
    expect((await page.textContent('#cartCount')) === '0', 'basket cleared');
    await page.screenshot({ path: SHOTS + '/05-confirm.png', fullPage: true });
  });

  console.log('\nStaff dashboard (live server)');
  const adm = await ctx.newPage(); watch(adm);
  await step('wrong password rejected, right one accepted', async () => {
    await adm.goto(base + 'admin.html'); await adm.waitForSelector('#loginForm');
    await adm.fill('#pw', 'nope'); await adm.click('#loginForm button'); await adm.waitForSelector('#loginMsg .alert');
    await adm.fill('#pw', 'staffpass123'); await adm.click('#loginForm button'); await adm.waitForSelector('.kanban');
  });
  await step('new order visible and can be moved through the workflow', async () => {
    expect((await adm.textContent('.kanban')).includes(orderId), 'order in kanban');
    await adm.screenshot({ path: SHOTS + '/06-admin-orders.png' });
    for (const st of ['accepted', 'preparing', 'out_for_delivery']) { await adm.click(`[data-st="${st}"][data-id="${orderId}"]`); await adm.waitForTimeout(250); }
    const o = app.locals.db.orders.find(x => x.id === orderId); expect(o.status === 'out_for_delivery', o.status);
  });
  await step('customer tracking page shows "On its way"', async () => {
    await page.goto(base + '#track'); await page.fill('#t-id', orderId); await page.fill('#t-phone', '+44 7492 600348'); await page.click('#trackForm button');
    await page.waitForSelector('.tl.now'); expect((await page.textContent('.tl.now')).includes('On its way'));
  });
  await step('mark item sold out in Menu → customer cannot add it', async () => {
    await adm.goto(base + 'admin.html#menu-editor'); await adm.waitForSelector('[data-av="burger-smash"]');
    await adm.click('label:has([data-av="burger-smash"]) span'); await adm.waitForTimeout(300);
    expect(app.locals.db.menu.items.find(i => i.id === 'burger-smash').available === false, 'saved');
    await page.goto(base + '#menu'); await page.reload(); await page.waitForSelector('.item.soldout [data-item="burger-smash"]');
    await adm.screenshot({ path: SHOTS + '/07-admin-menu.png' });
  });
  await step('settings: change delivery fee and pause ordering', async () => {
    await adm.goto(base + 'admin.html#shop-settings'); await adm.waitForSelector('#setForm');
    await adm.fill('#zt tbody tr:first-child [data-z=fee]', '2.49'); await adm.click('#setForm button[type=submit]'); await adm.waitForTimeout(300);
    expect(app.locals.db.settings.zones[0].fee === 2.49, 'fee saved');
    await adm.click('label:has(#pauseToggle) span'); await adm.waitForTimeout(300);
    expect(app.locals.db.settings.ordersPaused === true, 'paused');
    await page.goto(base); await page.reload(); await page.waitForSelector('#statusPill');
    expect((await page.textContent('#statusPill')).includes('paused'), 'customer sees paused');
    await adm.click('label:has(#pauseToggle) span'); await adm.waitForTimeout(300);
    await adm.screenshot({ path: SHOTS + '/08-admin-settings.png', fullPage: true });
  });
  await step('reports & history render', async () => {
    await adm.goto(base + 'admin.html#reports'); await adm.waitForSelector('.stats');
    await adm.goto(base + 'admin.html#history'); await adm.waitForSelector('#histTable table');
    expect((await adm.textContent('#histTable')).includes(orderId));
  });

  console.log('\nMobile (390×844)');
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mp = await m.newPage(); watch(mp);
  await step('mobile: home and menu photos load whole (no cropping)', async () => {
    await mp.goto(base + '#home'); await mp.waitForSelector('.hm img');
    let bad = await photoCheck(mp, '.hm img, .cat-card img, .item .ph img, .spot-photo');
    await mp.goto(base + '#menu'); await mp.waitForSelector('#menuList .item');
    bad = bad.concat(await photoCheck(mp, '#menuList .item .ph img'));
    expect(!bad.length, bad.join(', '));
  });
  for (const h of ['home', 'menu', 'checkout', 'track', 'contact', 'allergens', 'about', 'offers', 'privacy', 'terms']) {
    await step('no horizontal overflow on #' + h, async () => {
      await mp.goto(base + '#' + h); await mp.waitForTimeout(250);
      const o = await mp.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, ...[...document.querySelectorAll('main *')].filter(e => !e.closest('.catbar,.chips,.table-scroll,.hero-art,.marquee,.hero2-art') && e.offsetParent).map(e => e.getBoundingClientRect().right)) - window.innerWidth);
      expect(o <= 1, 'overflow ' + o + 'px');
    });
  }
  await step('mobile order flow: bottom sheet, basket bar, drawer', async () => {
    await mp.goto(base + '#menu'); await mp.waitForSelector('.catbar'); if (await mp.isVisible('#cookieOk')) await mp.click('#cookieOk');
    await mp.click('[data-item="wrap-peri"]'); await mp.check('input[name="g-sauce"][value="lemon"]'); await mp.check('input[name="g-meal"][value="meal"]');
    await mp.screenshot({ path: SHOTS + '/09-mobile-modal.png' });
    await mp.click('#addToBasket'); await mp.waitForSelector('#mbar.show');
    await mp.click('#mbar'); await mp.waitForSelector('#drawer.open'); await mp.waitForTimeout(450);
    await mp.screenshot({ path: SHOTS + '/10-mobile-drawer.png' });
    await mp.click('#drawer [href="#checkout"]'); await mp.waitForSelector('#coForm');
    await mp.click('#coForm [data-mode="collection"]'); await mp.waitForSelector('#f-name');
    await mp.fill('#f-name', 'Mobile Test'); await mp.fill('#f-phone', '07700900111'); await mp.fill('#f-email', 'm@test.co.uk'); await mp.check('input[name=terms]');
    await mp.click('#placeBtn'); await mp.waitForSelector('.order-no');
    await mp.screenshot({ path: SHOTS + '/11-mobile-confirm.png', fullPage: true });
  });
  await step('mobile nav opens and closes', async () => {
    await mp.goto(base + '#home'); await mp.click('#burgerBtn'); await mp.waitForSelector('#mnav.open');
    await mp.click('#mnav a[href="#contact"]'); await mp.waitForFunction(() => location.hash === '#contact');
    expect(!(await mp.$('#mnav.open')));
    await mp.goto(base + '#home'); await mp.waitForTimeout(300); await mp.screenshot({ path: SHOTS + '/12-mobile-home.png' });
  });

  console.log('\nAccessibility basics');
  await step('every image has alt, every button has a name, one h1 per view', async () => {
    for (const h of ['home', 'menu', 'checkout', 'contact']) {
      await page.goto(base + '#' + h); await page.waitForTimeout(200);
      const r = await page.evaluate(() => ({
        noAlt: [...document.images].filter(i => !i.hasAttribute('alt')).length,
        unnamed: [...document.querySelectorAll('button')].filter(b => b.offsetParent && !(b.textContent.trim() || b.getAttribute('aria-label'))).length,
        h1: document.querySelectorAll('main h1').length,
        unlabelled: [...document.querySelectorAll('main input:not([type=hidden]):not([type=radio]):not([type=checkbox]), main select, main textarea')].filter(i => !(i.labels && i.labels.length) && !i.getAttribute('aria-label') && !i.disabled).length
      }));
      expect(r.noAlt === 0 && r.unnamed === 0 && r.h1 === 1 && r.unlabelled === 0, h + ' ' + JSON.stringify(r));
    }
  });
  await step('keyboard: Escape closes modal, focus trapped', async () => {
    await page.goto(base + '#menu'); await page.click('[data-item="side-rings"]'); await page.waitForSelector('#modalBg.open');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('modal').contains(document.activeElement)), 'focus inside modal');
    await page.keyboard.press('Escape'); await page.waitForSelector('#modalBg:not(.open)');
  });

  console.log('\nSecurity in the browser');
  await step('XSS: hostile customer data is shown as text in staff dashboard and tracking', async () => {
    const r = await fetch(base + 'api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines: [{ itemId: 'side-rings', qty: 5, choices: {} }], mode: 'collection', slot: 'ASAP', payment: 'cash', customer: { name: '<img src=x onerror="window.__xss=1">', phone: '07700900666', email: 'x@x.com' }, instructions: '<script>window.__xss=2</script><svg onload="window.__xss=3">' }) });
    const j = await r.json(); expect(r.status === 201, 'order ' + r.status);
    await adm.goto(base + 'admin.html#orders'); await adm.reload(); await adm.waitForSelector('.kanban'); await adm.waitForTimeout(400);
    expect((await adm.evaluate(() => window.__xss)) === undefined, 'script ran in admin');
    expect((await adm.textContent('.kanban')).includes('<img src=x'), 'shown as text');
    await adm.goto(base + 'admin.html#history'); await adm.waitForSelector('#histTable table'); await adm.click('[data-view="' + j.order.id + '"]'); await adm.waitForTimeout(200);
    expect((await adm.evaluate(() => window.__xss)) === undefined, 'script ran in admin detail');
    await page.goto(base + '#track'); await page.fill('#t-id', j.order.id); await page.fill('#t-phone', '07700900666'); await page.click('#trackForm button'); await page.waitForSelector('.order-no');
    expect((await page.evaluate(() => window.__xss)) === undefined, 'script ran on tracking page');
  });
  await step('reorder puts a past order back in the basket', async () => {
    await page.click('[data-reorder]'); await page.waitForFunction(() => location.hash === '#checkout');
    expect((await page.textContent('#cartCount')) === '5', 'reordered 5 onion rings');
    await page.evaluate(() => { window.SH.Cart.clear(); });
  });
  await step('admin can change the staff password (wrong current refused)', async () => {
    await adm.goto(base + 'admin.html#account'); await adm.waitForSelector('#pwForm');
    await adm.fill('#pwCur', 'wrong'); await adm.fill('#pwNew', 'a brand new password'); await adm.click('#pwForm button'); await adm.waitForSelector('#pwMsg .alert.err');
    await adm.fill('#pwCur', 'staffpass123'); await adm.click('#pwForm button'); await adm.waitForSelector('#pwMsg .alert.ok');
  });

  console.log('\nAccess & rights (roles)');
  await step('owner adds a kitchen staff account from the dashboard', async () => {
    await adm.goto(base + 'admin.html#staff'); await adm.waitForSelector('#addUser');
    await adm.click('#addUser'); await adm.fill('#uName', 'Kitchen Sam'); await adm.fill('#uUser', 'sam'); await adm.selectOption('#uRole', 'staff'); await adm.fill('#uPw', 'short');
    await adm.click('#userForm button[type=submit]'); await adm.waitForSelector('#uMsg .alert.err');
    await adm.fill('#uPw', 'sam kitchen pass 1'); await adm.click('#userForm button[type=submit]');
    await adm.waitForFunction(() => document.querySelector('#userTbl') && document.querySelector('#userTbl').textContent.includes('Kitchen Sam'));
    expect(app.locals.db.users.some(u => u.username === 'sam' && u.role === 'staff'), 'saved');
    await adm.screenshot({ path: SHOTS + '/13-admin-staff.png', fullPage: true });
  });
  const kctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const kp = await kctx.newPage(); watch(kp);
  await step('kitchen staff sees only orders, history, stock and own account', async () => {
    await kp.goto(base + 'admin.html'); await kp.fill('#user', 'sam'); await kp.fill('#pw', 'sam kitchen pass 1'); await kp.click('#loginForm button'); await kp.waitForSelector('.kanban');
    const visible = await kp.$$eval('#admNav a', as => as.filter(a => !a.hidden).map(a => a.getAttribute('data-tab')));
    expect(JSON.stringify(visible) === JSON.stringify(['orders', 'history', 'menu-editor', 'account']), visible.join(','));
    expect(await kp.isHidden('#pauseWrap'), 'pause switch hidden');
    expect((await kp.textContent('#whoami')).includes('Kitchen Sam'), 'who am I');
    await kp.goto(base + 'admin.html#shop-settings'); await kp.waitForTimeout(300);
    expect((await kp.textContent('#tabTitle')) === 'Live orders', 'settings URL falls back to orders');
  });
  await step('kitchen staff marks a dish sold out; customer site shows it', async () => {
    await kp.goto(base + 'admin.html#menu-editor'); await kp.waitForSelector('#stockEd');
    await kp.click('label:has([data-stock="side-garlic"]) span'); await kp.waitForTimeout(300);
    expect(app.locals.db.menu.items.find(i => i.id === 'side-garlic').available === false, 'saved');
    await page.goto(base + '#menu'); await page.reload(); await page.waitForSelector('.item.soldout [data-item="side-garlic"]');
  });
  await step('owner switches the account off: kitchen is signed out', async () => {
    await adm.goto(base + 'admin.html#staff'); await adm.reload(); await adm.waitForSelector('#userTbl');
    const id = app.locals.db.users.find(u => u.username === 'sam').id;
    await adm.click('label:has([data-active="' + id + '"]) span'); await adm.waitForTimeout(400);
    await kp.goto(base + 'admin.html#orders'); await kp.reload(); await kp.waitForSelector('#loginForm');
  });
  await step('activity log shows who did what', async () => {
    await adm.goto(base + 'admin.html#activity'); await adm.waitForFunction(() => document.querySelector('#auditTbl table'));
    const t = await adm.textContent('#auditTbl');
    expect(t.includes('sam') && t.includes('Stock change') && t.includes('Added staff account'), 'entries');
    await adm.screenshot({ path: SHOTS + '/14-admin-activity.png' });
  });

  if (AXE) {
    console.log('\nAutomated accessibility audit (axe-core, WCAG 2.1 AA)');
    const axCtx = await browser.newContext({ viewport: { width: 1280, height: 860 }, bypassCSP: true });
    const axp = await axCtx.newPage(); axp.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const axa = await axCtx.newPage(); axa.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await axa.goto(base + 'admin.html'); await axa.fill('#user', 'admin'); await axa.fill('#pw', 'a brand new password'); await axa.click('#loginForm button'); await axa.waitForSelector('.kanban');
    for (const h of ['home', 'menu', 'offers', 'checkout', 'track', 'about', 'contact', 'allergens', 'privacy', 'terms', 'cookies']) {
      await step('axe: no serious or critical issues on #' + h, async () => {
        if (h === 'checkout') { await axp.goto(base + '#menu'); await axp.click('[data-quick="drink-water"]'); }
        await axp.goto(base + '#' + h); await axp.waitForTimeout(400);
        await axp.evaluate(() => document.querySelectorAll('.reveal').forEach(x => x.classList.add('in')));
        await axp.waitForTimeout(800);
        await axp.addScriptTag({ content: AXE });
        const res = await axp.evaluate(async () => { const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] }); return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')); });
        expect(res.length === 0, res.join(' ;; '));
      });
    }
    for (const h of ['orders', 'staff', 'account', 'menu-editor']) await step('axe: staff dashboard #' + h + ' has no serious or critical issues', async () => {
      await axa.goto(base + 'admin.html#' + h); await axa.waitForTimeout(700);
      await axa.addScriptTag({ content: AXE });
      const res = await axa.evaluate(async () => { const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }); return r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id + ' (' + v.nodes.length + '): ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')); });
      expect(res.length === 0, res.join(' ;; '));
    });
  }

  console.log('\nDemo mode (static hosting, no server)');
  const pub = path.join(__dirname, '..', 'public');
  const stat = http.createServer((req, res) => { let f = path.join(pub, decodeURIComponent(req.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(pub) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); } res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res); });
  await new Promise(r => stat.listen(0, r));
  const sb = 'http://127.0.0.1:' + stat.address().port + '/';
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const dp = await dctx.newPage(); watch(dp);
  await step('demo: order stored locally, staff dashboard (demo password) sees it', async () => {
    await dp.goto(sb); await dp.waitForSelector('.demo-flag');
    await dp.evaluate(() => { const s = window.SH.Store.settings; const H = { open: '00:00', close: '00:00' }; s.hours = { mon: [H], tue: [H], wed: [H], thu: [H], fri: [H], sat: [H], sun: [H] }; localStorage.setItem('sh_settings', JSON.stringify(s)); });
    await dp.reload(); await dp.goto(sb + '#menu'); await dp.waitForSelector('[data-item="deal-solo"]');
    await dp.click('[data-item="deal-solo"]'); await dp.check('input[name="g-sauce"][value="bbq"]'); await dp.check('input[name="g-drink"][value="coke"]'); await dp.click('#addToBasket');
    await dp.goto(sb + '#checkout'); await dp.click('#coForm [data-mode="collection"]'); await dp.waitForSelector('#f-name');
    expect(await dp.$('.pay-opt.dis'), 'card disabled in demo');
    await dp.fill('#f-name', 'Demo User'); await dp.fill('#f-phone', '07700900222'); await dp.fill('#f-email', 'demo@test.com'); await dp.check('input[name=terms]'); await dp.click('#placeBtn');
    await dp.waitForSelector('.order-no'); const id = (await dp.textContent('.order-no')).trim();
    const ap = await dctx.newPage(); watch(ap); await ap.goto(sb + 'admin.html'); await ap.fill('#user', 'admin'); await ap.fill('#pw', 'spicehaven'); await ap.click('#loginForm button');
    await ap.waitForSelector('.kanban'); expect((await ap.textContent('.kanban')).includes(id), 'demo admin sees order');
    await ap.click(`[data-st="accepted"][data-id="${id}"]`); await ap.waitForTimeout(200);
    await dp.goto(sb + '#track'); await dp.click('[data-track]'); await dp.waitForSelector('.tl.now'); expect((await dp.textContent('.tl.now')).includes('Accepted'), 'customer sees accepted');
  });

  await step('no JavaScript errors anywhere', async () => { expect(errors.length === 0, errors.slice(0, 3).join(' | ')); });

  await browser.close(); server.close(); stat.close(); app.locals.store.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log('\n' + passed + ' passed, ' + failed + ' failed. Screenshots: ' + SHOTS + '\n');
  process.exit(failed ? 1 : 0);
})();
