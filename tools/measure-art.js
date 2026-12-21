/* Measures every food illustration and writes the FIT table in public/shared/art.js,
   so all dishes are the same size and centred. Run after changing a drawing:
     node tools/measure-art.js            (needs: npm i -D playwright; npx playwright install chromium) */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ART = path.join(__dirname, '..', 'public', 'shared', 'art.js');
const BOX = { cx: 200, cy: 150, w: 290, h: 196 };
(async () => {
  const src = fs.readFileSync(ART, 'utf8').replace(/var FIT = \{[^\n]*\};/, 'var FIT = {};');
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ content: src });
  const boxes = await page.evaluate(() => {
    const out = {};
    for (const k of SHArt.KINDS) {
      document.body.innerHTML = SHArt._raw(k);
      const b = document.querySelector('#food').getBBox();
      out[k] = [b.x, b.y, b.width, b.height];
    }
    return out;
  });
  await browser.close();
  const fit = {};
  for (const [k, [x, y, w, h]] of Object.entries(boxes)) {
    const s = Math.min(BOX.w / w, BOX.h / h, 1.6);
    fit[k] = [+s.toFixed(4), +(BOX.cx - s * (x + w / 2)).toFixed(2), +(BOX.cy - s * (y + h / 2)).toFixed(2)];
  }
  const out = fs.readFileSync(ART, 'utf8').replace(/var FIT = \{[^\n]*\};/, 'var FIT = ' + JSON.stringify(fit) + ';');
  fs.writeFileSync(ART, out);
  console.log('Measured ' + Object.keys(fit).length + ' illustrations; FIT table updated.');
})();
