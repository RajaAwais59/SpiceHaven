/*!
 * SpiceHaven — hand-built vector food illustrations.
 * Every dish gets a crisp, retina-sharp illustration (SVG, ~2-4 KB each) so the menu
 * always looks designed even before real photos are uploaded. When the owner uploads
 * a photo for an item in Admin, that photo replaces the illustration automatically.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHArt = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BG = {
    deals: ['#FFB547', '#E8572A'], wings: ['#FF8A3D', '#B3261E'], pizza: ['#F6C453', '#D9542B'],
    burgers: ['#FFCF70', '#C2571A'], wraps: ['#F7D9A1', '#C47A2C'], grill: ['#F08A4B', '#7A1F12'],
    sides: ['#FFE07A', '#E39B17'], kids: ['#9EE6C9', '#2E9C7A'], desserts: ['#F9B6C9', '#9C3D6A'],
    drinks: ['#9BD3F5', '#2B6CB0'], hero: ['#2A1712', '#120A08']
  };

  /* Fit table: makes every dish the same visual size and perfectly centred (measured once with tools/measure-art.js) */
  var FIT = {"deal":[0.9015,15.7,-1.42],"bucket":[0.7076,58.48,44.22],"box":[1.0652,-13.04,-54.52],"wings":[0.8151,36.98,7.98],"wings2":[0.8151,36.98,7.98],"wings3":[0.8151,36.98,7.98],"bites":[0.9477,10.46,-65.13],"pizza":[0.8595,23.81,-4.69],"burger":[0.8053,38.95,-12.42],"burger2":[0.8053,38.95,-12.42],"burger3":[0.7735,40.76,-2.14],"wrap":[0.9477,10.46,-46.65],"skewer":[0.8312,33.76,-7.85],"skewer2":[0.8312,33.76,-7.85],"platter":[0.8362,32.76,-15.4],"fries":[0.8356,28.7,7.34],"fries2":[0.8356,28.7,7.34],"bread":[0.9477,10.46,-58.88],"rings":[0.9477,10.46,-65.13],"samosa":[0.9477,10.46,-58.52],"slaw":[1.2083,-41.67,-103.75],"cookie":[0.9063,-8.44,-36.23],"gulab":[1.2083,-41.67,-101.33],"cake":[1.0093,-1.85,-71.13],"shake":[0.7615,47.69,28.68],"lassi":[0.7615,47.69,28.68],"water":[1.0426,-8.51,-52.26],"can":[1.0316,-6.32,-36.72],"bottle":[0.7717,45.67,28.85]};

  function defs(shadowOpacity) {
    return '<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#000" flood-opacity="' + shadowOpacity + '"/></filter>' +
      '<filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>' +
      '<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>';
  }
  function fitted(inner, key) {
    var f = key && FIT[key];
    return f ? '<g id="food" transform="translate(' + f[1] + ' ' + f[2] + ') scale(' + f[0] + ')">' + inner + '</g>' : '<g id="food">' + inner + '</g>';
  }
  /** Studio look: same dark backdrop, warm key light and table surface for every dish, a faint category tint. */
  function wrapSvg(inner, bg, w, h, transparent, key) {
    w = w || 400; h = h || 300;
    if (transparent) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '"><defs>' + defs('.45') + '</defs>' + fitted(inner, key) + '</svg>';
    var tint = (bg && bg[1]) || '#D9381E';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '">' +
      '<defs>' + defs('.5') +
      '<linearGradient id="bgl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A1D18"/><stop offset="1" stop-color="#120B09"/></linearGradient>' +
      '<radialGradient id="key" cx="50%" cy="34%" r="58%"><stop offset="0" stop-color="#F4A623" stop-opacity=".30"/><stop offset=".45" stop-color="' + tint + '" stop-opacity=".16"/><stop offset="1" stop-color="' + tint + '" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="table" cx="50%" cy="100%" r="75%"><stop offset="0" stop-color="#4A362B" stop-opacity=".85"/><stop offset="1" stop-color="#4A362B" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="vig" cx="50%" cy="48%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>' +
      '</defs>' +
      '<rect width="' + w + '" height="' + h + '" fill="url(#bgl)"/>' +
      '<rect width="' + w + '" height="' + h + '" fill="url(#key)"/>' +
      '<rect y="' + (h * 0.55) + '" width="' + w + '" height="' + (h * 0.45) + '" fill="url(#table)"/>' +
      '<ellipse cx="' + (w / 2) + '" cy="' + (h * 0.86) + '" rx="' + (w * 0.36) + '" ry="' + (h * 0.06) + '" fill="#000" opacity=".35" filter="url(#soft)"/>' +
      fitted(inner, key) +
      '<rect width="' + w + '" height="' + h + '" fill="url(#vig)"/>' +
      '</svg>';
  }

  function plate(cx, cy, r, tone) {
    return '<ellipse cx="' + cx + '" cy="' + (cy + r * 0.16) + '" rx="' + r * 1.02 + '" ry="' + r * 0.42 + '" fill="#2a0e05" opacity=".28" filter="url(#soft)"/>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + r + '" ry="' + r * 0.42 + '" fill="' + (tone || '#FBF4E8') + '"/>' +
      '<ellipse cx="' + cx + '" cy="' + (cy - 2) + '" rx="' + r * 0.78 + '" ry="' + r * 0.31 + '" fill="#EFE3CF"/>';
  }

  function steam(x, y) {
    return '<g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55">' +
      '<path d="M' + x + ' ' + y + 'c-10-14 10-22 0-38"/><path d="M' + (x + 22) + ' ' + (y + 6) + 'c-10-14 10-22 0-38"/><path d="M' + (x - 22) + ' ' + (y + 8) + 'c-10-14 10-22 0-34"/></g>';
  }

  function specks(cx, cy, rx, ry, n, color, seed) {
    var s = '', r = seed || 7;
    for (var i = 0; i < n; i++) {
      r = (r * 9301 + 49297) % 233280; var a = r / 233280 * Math.PI * 2;
      r = (r * 9301 + 49297) % 233280; var d = Math.sqrt(r / 233280);
      s += '<circle cx="' + (cx + Math.cos(a) * rx * d).toFixed(1) + '" cy="' + (cy + Math.sin(a) * ry * d).toFixed(1) + '" r="' + (1.4 + (i % 3) * 0.6) + '" fill="' + color + '"/>';
    }
    return s;
  }

  /* ---------- wings / drumsticks ---------- */
  function wing(x, y, rot, glaze, dark) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')">' +
      '<rect x="40" y="-7" width="34" height="14" rx="7" fill="#F4E6CF"/>' +
      '<circle cx="76" cy="-8" r="9" fill="#FBF1DF"/><circle cx="76" cy="8" r="9" fill="#FBF1DF"/>' +
      '<path d="M-48 0c0-30 34-42 64-30 16 6 28 18 30 30-2 12-14 24-30 30-30 12-64 0-64-30z" fill="' + glaze + '"/>' +
      '<path d="M-40 -6c4-20 30-28 52-20" stroke="#fff" stroke-opacity=".45" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path d="M-30 12c10 8 30 10 46 2" stroke="' + dark + '" stroke-opacity=".55" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<circle cx="-14" cy="6" r="4" fill="' + dark + '" opacity=".6"/><circle cx="8" cy="-10" r="3" fill="' + dark + '" opacity=".5"/>' +
      '</g>';
  }
  function wingsPlate(glaze, dark, herb) {
    return plate(200, 200, 150) +
      '<g filter="url(#sh)">' + wing(140, 175, -18, glaze, dark) + wing(255, 170, 200, glaze, dark) + wing(205, 205, 8, glaze, dark) + wing(160, 222, 30, glaze, dark) + '</g>' +
      specks(200, 195, 95, 38, 22, herb || '#3E7D2C', 3) + specks(200, 195, 95, 38, 10, '#FFF4D6', 11) +
      '<g transform="translate(300 220)"><ellipse rx="34" ry="14" fill="#fff"/><ellipse cy="-3" rx="28" ry="10" fill="#F2E6C8"/></g>' +
      steam(200, 92);
  }

  /* ---------- pizza ---------- */
  var PIZZA = {
    margherita: { sauce: '#D93A20', top: function () { return leaf(170, 150) + leaf(240, 175) + leaf(200, 215) + leaf(260, 230, 30); } },
    tikka: { sauce: '#E0702A', top: function () { return chunks('#C2541C', '#8E3412') + chilli(160, 200) + chilli(255, 150) + specks(205, 190, 90, 60, 20, '#3E8E2C', 5); } },
    pepperoni: { sauce: '#D93A20', top: function () { return pep(150, 160) + pep(215, 145) + pep(270, 180) + pep(180, 215) + pep(245, 235) + pep(140, 230) + pep(205, 185) + jal(235, 205) + jal(165, 190); } },
    bbq: { sauce: '#7A2E14', top: function () { return chunks('#B9772F', '#6B3A12') + corn() + specks(205, 190, 90, 60, 14, '#7C2A5E', 9); } },
    veg: { sauce: '#D93A20', top: function () { return strip(150, 150, 20, '#2F9E44') + strip(250, 150, -35, '#F2C230') + strip(275, 200, 60, '#2F9E44') + strip(140, 215, -60, '#F2C230') + strip(210, 240, 15, '#B3261E') + strip(205, 135, 80, '#B3261E') + olive(185, 175) + olive(240, 210) + olive(120, 180) + olive(290, 170) + olive(170, 245) + mush(225, 170) + mush(255, 245) + mush(150, 190) + corn(); } },
    keema: { sauce: '#B4471C', top: function () { return specks(205, 190, 95, 65, 60, '#6E2B12', 21) + specks(205, 190, 90, 60, 24, '#5FAF3A', 4) + '<path d="M140 200c30-30 90-30 130 0" stroke="#F7F0DF" stroke-width="8" fill="none" stroke-linecap="round"/>'; } }
  };
  function leaf(x, y, r) { return '<path transform="translate(' + x + ' ' + y + ') rotate(' + (r || -20) + ')" d="M0 0c10-14 30-14 34 0-4 14-24 14-34 0z" fill="#2F8A3A"/><path transform="translate(' + x + ' ' + y + ') rotate(' + (r || -20) + ')" d="M2 0h30" stroke="#1F5E26" stroke-width="1.5"/>'; }
  function pep(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="17" fill="#B3261E"/><circle cx="' + x + '" cy="' + y + '" r="17" fill="none" stroke="#7E160F" stroke-width="2"/>' + specks(x, y, 11, 11, 5, '#E8644D', x) ; }
  function jal(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="9" fill="#5FAF3A"/><circle cx="' + x + '" cy="' + y + '" r="4" fill="#D7F0A8"/>'; }
  function chilli(x, y) { return '<path d="M' + x + ' ' + y + 'q18 -14 34 -2" stroke="#2E9C3F" stroke-width="7" fill="none" stroke-linecap="round"/>'; }
  function olive(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="8" fill="#2B2420"/><circle cx="' + x + '" cy="' + y + '" r="3.4" fill="#F3D9A4"/>'; }
  function mush(x, y) { return '<path d="M' + (x - 12) + ' ' + y + 'a12 10 0 0 1 24 0z" fill="#E9D7BC"/><rect x="' + (x - 4) + '" y="' + y + '" width="8" height="9" rx="3" fill="#D8C2A0"/>'; }
  function strip(x, y, r, c) { return '<rect x="' + (x - 15) + '" y="' + (y - 3.5) + '" width="30" height="7" rx="3.5" fill="' + c + '" transform="rotate(' + r + ' ' + x + ' ' + y + ')"/>'; }
  function pepStrip(x, y, c) { return '<path d="M' + (x - 18) + ' ' + y + 'q18 -12 36 0" stroke="' + c + '" stroke-width="7" fill="none" stroke-linecap="round"/>'; }
  function corn() { return specks(205, 190, 90, 60, 18, '#FFD43B', 13); }
  function chunks(c, d) {
    var s = '', pts = [[150, 160], [215, 145], [268, 178], [182, 218], [245, 232], [140, 228], [208, 190]];
    pts.forEach(function (p, i) { s += '<rect x="' + (p[0] - 12) + '" y="' + (p[1] - 9) + '" width="24" height="18" rx="6" transform="rotate(' + (i * 23) + ' ' + p[0] + ' ' + p[1] + ')" fill="' + c + '"/><rect x="' + (p[0] - 6) + '" y="' + (p[1] - 4) + '" width="10" height="4" rx="2" fill="' + d + '" opacity=".6"/>'; });
    return s;
  }
  function pizza(hue) {
    var p = PIZZA[hue] || PIZZA.margherita;
    return '<g filter="url(#sh)">' +
      '<ellipse cx="205" cy="200" rx="160" ry="20" fill="#2a0e05" opacity=".15"/>' +
      '<circle cx="205" cy="160" r="0"/>' +
      '<g transform="translate(0 0)">' +
      '<ellipse cx="205" cy="190" rx="150" ry="104" fill="#8B4A1C"/>' +
      '<ellipse cx="205" cy="186" rx="148" ry="102" fill="#E3A15A"/>' +
      '<ellipse cx="205" cy="184" rx="132" ry="90" fill="' + p.sauce + '"/>' +
      '<ellipse cx="205" cy="184" rx="124" ry="82" fill="#F7D77E" opacity=".95"/>' + '<ellipse cx="205" cy="184" rx="124" ry="82" fill="none" stroke="' + p.sauce + '" stroke-width="10" stroke-dasharray="26 18" opacity=".8"/>' +
      '<path d="M110 170c30-22 70-30 100-30" stroke="#fff" stroke-opacity=".5" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      specks(205, 185, 110, 70, 16, '#F2B54A', 17) +
      p.top() +
      '<g stroke="#A8662E" stroke-width="2.5" opacity=".55"><path d="M205 84v204"/><path d="M60 186h290"/><path d="M100 112l210 148"/><path d="M310 112l-210 148"/></g>' +
      '</g></g>' + leaf(318, 74, 40) + leaf(84, 260, -150);
  }

  /* ---------- burgers ---------- */
  function burger(kind) {
    var patty = kind === 'chicken' ? '#C77A2A' : kind === 'fire' ? '#B3261E' : '#5A2A14';
    var pattyTop = kind === 'chicken' ? '#E39A43' : kind === 'fire' ? '#E0452B' : '#7A3B1E';
    return plate(200, 248, 130, '#3A2017') +
      '<g filter="url(#sh)">' +
      '<path d="M100 228h200c0 18-20 30-46 30h-108c-26 0-46-12-46-30z" fill="#D8893A"/>' +
      '<rect x="92" y="196" width="216" height="34" rx="17" fill="' + patty + '"/>' +
      '<rect x="96" y="194" width="208" height="12" rx="6" fill="' + pattyTop + '" opacity=".9"/>' +
      (kind === 'chicken' || kind === 'fire' ? specks(200, 212, 100, 10, 26, '#F3C27A', 2) : specks(200, 214, 100, 10, 14, '#2E140A', 2)) +
      '<path d="M98 196l24 26 18-24 22 28 18-26 20 30 22-30 20 26 18-28 22 24 16-26z" fill="#F2B517"/>' +
      '<path d="M88 186c14 12 22-6 36 6s22-8 36 4 22-8 36 4 24-8 38 4 22-8 36 2 20-6 24 0l-4 10H90z" fill="#4CAF50"/>' +
      (kind === 'fire' ? jal(140, 182) + jal(200, 180) + jal(260, 182) : '<rect x="110" y="172" width="70" height="12" rx="6" fill="#E0452B"/><rect x="200" y="172" width="80" height="12" rx="6" fill="#E0452B"/>') +
      '<path d="M90 176c0-62 48-96 110-96s110 34 110 96z" fill="#E3953E"/>' +
      '<path d="M108 158c6-40 40-62 92-62" stroke="#fff" stroke-opacity=".35" stroke-width="10" fill="none" stroke-linecap="round"/>' +
      [[140, 120], [176, 104], [214, 100], [252, 114], [160, 148], [200, 132], [240, 146], [276, 140], [126, 150]].map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="5" ry="3" fill="#FFF3D6" transform="rotate(-25 ' + p[0] + ' ' + p[1] + ')"/>'; }).join('') +
      '</g>' + (kind === 'fire' ? '<path d="M320 120c10-20-6-30 4-50 18 14 26 34 16 54-6 12-18 12-20-4z" fill="#FF7A1A" opacity=".85"/>' : '');
  }

  /* ---------- wraps ---------- */
  function wrap(fill) {
    fill = fill || '#E0702A';
    function half(x, y, r) {
      return '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ')">' +
        '<rect x="-80" y="-36" width="150" height="72" rx="20" fill="#F3D6A2"/>' +
        '<path d="M-70 -30h130" stroke="#D9AF6A" stroke-width="3"/>' + specks(-10, 0, 60, 26, 10, '#C98A3E', r + 40) +
        '<ellipse cx="72" cy="0" rx="22" ry="36" fill="#F7E3BE"/>' +
        '<ellipse cx="72" cy="0" rx="16" ry="29" fill="' + fill + '"/>' +
        '<circle cx="68" cy="-12" r="6" fill="#4CAF50"/><circle cx="76" cy="8" r="6" fill="#E0452B"/><circle cx="66" cy="12" r="5" fill="#FFF4D6"/><circle cx="78" cy="-6" r="4" fill="#4CAF50"/>' +
        '</g>';
    }
    return plate(200, 220, 150) + '<g filter="url(#sh)">' + half(160, 190, -12) + half(240, 220, 168) + '</g>' +
      '<g transform="translate(305 120)"><ellipse rx="28" ry="12" fill="#fff"/><ellipse cy="-3" rx="22" ry="8" fill="#F2E6C8"/></g>';
  }

  /* ---------- skewers / grill ---------- */
  function skewer(meat, dark) {
    function one(y, r) {
      var s = '<g transform="translate(200 ' + y + ') rotate(' + r + ')"><rect x="-150" y="-3" width="300" height="6" rx="3" fill="#C9B38A"/>';
      for (var i = -2; i <= 2; i++) s += '<rect x="' + (i * 50 - 22) + '" y="-22" width="44" height="44" rx="12" fill="' + meat + '"/><path d="M' + (i * 50 - 14) + ' -12h28" stroke="' + dark + '" stroke-width="5" stroke-linecap="round" opacity=".6"/><path d="M' + (i * 50 - 14) + ' 6h28" stroke="' + dark + '" stroke-width="5" stroke-linecap="round" opacity=".6"/>';
      return s + '</g>';
    }
    return plate(200, 215, 160, '#2E1A12') + '<g filter="url(#sh)">' + one(180, -8) + one(232, -4) + '</g>' +
      steam(200, 110);
  }
  function platter() {
    return plate(200, 215, 170, '#2E1A12') + '<g filter="url(#sh)">' +
      wing(130, 210, -20, '#C2411C', '#6E1D0D') +
      '<g transform="translate(250 205) rotate(-10)"><rect x="-70" y="-3" width="140" height="6" rx="3" fill="#C9B38A"/><rect x="-60" y="-14" width="120" height="28" rx="14" fill="#7A3B1E"/></g>' +
      '<g transform="translate(205 235)">' + '<rect x="-28" y="-14" width="56" height="28" rx="10" fill="#D35A1E"/><rect x="18" y="-14" width="40" height="28" rx="10" fill="#E0702A"/></g>' +
      '</g>' + '<g stroke="#B04CA8" stroke-width="5" fill="none" opacity=".8"><ellipse cx="170" cy="250" rx="22" ry="8"/><ellipse cx="270" cy="250" rx="18" ry="7"/></g>' +
      steam(200, 120);
  }

  /* ---------- sides ---------- */
  function fries(loaded) {
    var s = '<g filter="url(#sh)">';
    var sticks = [[150, -30], [170, -12], [190, -40], [208, -8], [226, -34], [244, -18], [262, -36], [160, -46], [235, -50], [200, -58]];
    sticks.forEach(function (p, i) { s += '<rect x="' + p[0] + '" y="' + (110 + p[1]) + '" width="16" height="120" rx="4" fill="' + (i % 2 ? '#F7C948' : '#FFD95A') + '" transform="rotate(' + ((i % 5) * 4 - 8) + ' ' + p[0] + ' 200)"/>'; });
    if (loaded) s += '<path d="M138 108c20-14 40 8 60-6s40 10 60-4 30 6 18 22H136z" fill="#FFB020"/>' + specks(205, 104, 60, 10, 18, '#D9381E', 6) + specks(205, 100, 60, 8, 10, '#3E8E2C', 12) + '<path d="M146 98c20 10 40-8 60 2s40-6 60 4" stroke="#fff" stroke-width="5" fill="none" opacity=".8"/>';
    s += '<path d="M128 140h152l-18 130h-116z" fill="#D9381E"/><path d="M128 140h152l-4 28H132z" fill="#B3261E"/>' +
      '<text x="204" y="225" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="30" fill="#FFE8C2">SH</text>' +
      '<path d="M142 150l-6 110" stroke="#fff" stroke-opacity=".25" stroke-width="8"/></g>';
    return '<ellipse cx="205" cy="272" rx="110" ry="16" fill="#2a0e05" opacity=".25" filter="url(#soft)"/>' + s;
  }
  function bread() {
    var s = plate(200, 215, 150) + '<g filter="url(#sh)">';
    for (var i = 0; i < 4; i++) s += '<g transform="translate(' + (120 + i * 52) + ' ' + (195 - (i % 2) * 8) + ') rotate(' + (i * 6 - 8) + ')"><rect x="-28" y="-44" width="56" height="88" rx="18" fill="#D9893A"/><rect x="-22" y="-38" width="44" height="76" rx="14" fill="#F8D774"/>' + specks(0, 0, 18, 30, 8, '#3E8E2C', i + 2) + '</g>';
    return s + '</g>';
  }
  function rings() {
    var s = plate(200, 215, 150) + '<g filter="url(#sh)">';
    [[150, 190], [210, 180], [262, 198], [180, 230], [240, 236]].forEach(function (p) { s += '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="38" ry="22" fill="none" stroke="#D99A3A" stroke-width="16"/><ellipse cx="' + p[0] + '" cy="' + (p[1] - 3) + '" rx="38" ry="22" fill="none" stroke="#F2C063" stroke-width="7"/>'; });
    return s + '</g>';
  }
  function samosa() {
    var s = plate(200, 215, 150) + '<g filter="url(#sh)">';
    [[150, 205, -10], [215, 190, 8], [270, 214, -4]].forEach(function (p) { s += '<g transform="translate(' + p[0] + ' ' + p[1] + ') rotate(' + p[2] + ')"><path d="M-46 30L0 -46 46 30z" fill="#D9963A" stroke="#B97422" stroke-width="5" stroke-linejoin="round"/><path d="M-26 18L0 -26" stroke="#F4C77A" stroke-width="5" stroke-linecap="round"/>' + specks(0, 8, 22, 14, 6, '#B97422', p[0]) + '</g>'; });
    return s + '</g><g transform="translate(110 250)"><ellipse rx="30" ry="12" fill="#fff"/><ellipse cy="-3" rx="24" ry="8" fill="#7A2E14"/></g>';
  }
  function bowl(fill, top) {
    return '<ellipse cx="200" cy="262" rx="120" ry="18" fill="#2a0e05" opacity=".25" filter="url(#soft)"/><g filter="url(#sh)"><path d="M90 170h220c0 60-50 96-110 96S90 230 90 170z" fill="#FBF4E8"/><ellipse cx="200" cy="170" rx="110" ry="30" fill="' + fill + '"/>' + (top || '') + '<path d="M104 186c10 30 40 60 96 64" stroke="#fff" stroke-opacity=".6" stroke-width="8" fill="none" stroke-linecap="round"/></g>';
  }
  function slaw() { return bowl('#F4F0E2', specks(200, 168, 96, 22, 40, '#F28C28', 3) + specks(200, 168, 96, 22, 30, '#B6D77A', 8) + specks(200, 168, 96, 22, 16, '#9C4DCC', 2)); }
  function bites() {
    var s = plate(200, 215, 150) + '<g filter="url(#sh)">';
    [[140, 200], [190, 186], [242, 196], [168, 232], [222, 232], [272, 222], [205, 210]].forEach(function (p, i) { s += '<path transform="translate(' + p[0] + ' ' + p[1] + ') rotate(' + i * 40 + ')" d="M-26 -6c4-16 30-20 44-8 14 10 10 30-8 34-22 6-40-6-36-26z" fill="#D9963A"/>' + specks(p[0], p[1], 16, 12, 6, '#F4C77A', i + 3); });
    return s + '</g>';
  }

  /* ---------- desserts ---------- */
  function cookie() {
    return '<ellipse cx="200" cy="245" rx="130" ry="22" fill="#2a0e05" opacity=".3" filter="url(#soft)"/><g filter="url(#sh)"><ellipse cx="200" cy="200" rx="130" ry="56" fill="#2B2B2B"/><rect x="320" y="186" width="70" height="20" rx="10" fill="#2B2B2B"/><ellipse cx="200" cy="192" rx="114" ry="46" fill="#C98A3E"/>' + specks(200, 192, 100, 38, 20, '#4A2614', 4) + '<path d="M160 170c10-24 70-24 80 0 6 18-14 30-40 30s-46-12-40-30z" fill="#FFF8EC"/><path d="M170 168c10-12 40-14 56-4" stroke="#fff" stroke-width="5" fill="none"/><path d="M190 196c6 10 0 20 8 30" stroke="#5A2E14" stroke-width="6" fill="none" stroke-linecap="round"/></g>';
  }
  function gulab() { return bowl('#B4541C', '<circle cx="160" cy="166" r="24" fill="#6B2A0E"/><circle cx="205" cy="160" r="24" fill="#7A3212"/><circle cx="248" cy="168" r="24" fill="#6B2A0E"/><circle cx="154" cy="158" r="6" fill="#fff" opacity=".35"/><circle cx="199" cy="152" r="6" fill="#fff" opacity=".35"/><circle cx="242" cy="160" r="6" fill="#fff" opacity=".35"/>' + specks(205, 150, 60, 10, 8, '#7BBF4A', 5)); }
  function cake() {
    return plate(200, 235, 140) + '<g filter="url(#sh)"><path d="M110 210l190 -40v70l-190 30z" fill="#3B1C10"/><path d="M110 210l190 -40 -40 -30 -150 30z" fill="#5A2A14"/><path d="M110 210v60" stroke="#2A120A" stroke-width="4"/><path d="M110 230l190 -36" stroke="#8B4A2A" stroke-width="8"/><path d="M110 250l190 -36" stroke="#8B4A2A" stroke-width="8"/><path d="M150 160c10 10 30 6 40-4" stroke="#2A120A" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="250" cy="148" r="12" fill="#D9381E"/><path d="M250 136q6-12 14-14" stroke="#3E8E2C" stroke-width="4" fill="none"/></g>';
  }
  function glass(fill, top, straw) {
    return '<ellipse cx="200" cy="276" rx="80" ry="12" fill="#2a0e05" opacity=".28" filter="url(#soft)"/><g filter="url(#sh)">' +
      (straw ? '<rect x="214" y="30" width="14" height="140" rx="5" fill="' + straw + '" transform="rotate(14 220 100)"/>' : '') +
      '<path d="M140 100h120l-14 170h-92z" fill="#fff" opacity=".35"/><path d="M146 120h108l-12 146h-84z" fill="' + fill + '"/>' + (top || '') +
      '<path d="M156 128l8 130" stroke="#fff" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"/></g>';
  }
  function shake() { return glass('#B97A57', '<path d="M136 112c0-30 24-40 64-40s64 10 64 40z" fill="#FFF8EC"/><path d="M150 96c10-16 40-20 60-12" stroke="#fff" stroke-width="5" fill="none"/>' + specks(200, 92, 46, 12, 14, '#3B1C10', 2) + '<circle cx="200" cy="70" r="12" fill="#D9381E"/>', '#F06292'); }
  function lassi() { return glass('#FFB547', '<ellipse cx="200" cy="120" rx="54" ry="8" fill="#FFE3A3"/>' + specks(200, 118, 30, 4, 6, '#3E8E2C', 2), '#2E9C3F'); }
  function water() { return glass('#CFEFFF', '<circle cx="180" cy="200" r="6" fill="#fff" opacity=".7"/><circle cx="214" cy="170" r="4" fill="#fff" opacity=".7"/><circle cx="200" cy="230" r="5" fill="#fff" opacity=".7"/>'); }

  /* ---------- drinks ---------- */
  function can(colors) {
    var c = colors || ['#D9381E', '#B3261E'];
    function one(x, col) { return '<g transform="translate(' + x + ' 0)"><rect x="-38" y="86" width="76" height="170" rx="14" fill="' + col + '"/><rect x="-38" y="86" width="76" height="16" rx="8" fill="#C9CED6"/><rect x="-38" y="242" width="76" height="14" rx="7" fill="#AEB4BE"/><rect x="-28" y="104" width="12" height="134" rx="6" fill="#fff" opacity=".28"/><path d="M-38 160c26 20 50 20 76 0v30c-26 20-50 20-76 0z" fill="#fff" opacity=".85"/><text x="0" y="186" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="20" fill="' + col + '">SH</text></g>'; }
    return '<ellipse cx="200" cy="262" rx="130" ry="14" fill="#2a0e05" opacity=".25" filter="url(#soft)"/><g filter="url(#sh)">' + one(130, '#E0452B') + one(270, '#2B2B2B') + one(200, c[0]) + '</g>';
  }
  function bottle() {
    return '<ellipse cx="200" cy="272" rx="80" ry="12" fill="#2a0e05" opacity=".28" filter="url(#soft)"/><g filter="url(#sh)"><path d="M182 40h36v30c0 20 34 30 34 70v120c0 10-8 16-18 16h-68c-10 0-18-6-18-16V140c0-40 34-50 34-70z" fill="#3A1A10" opacity=".92"/><rect x="180" y="30" width="40" height="18" rx="4" fill="#D9381E"/><rect x="148" y="160" width="104" height="54" fill="#D9381E"/><text x="200" y="196" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="24" fill="#FFF1D6">SH</text><rect x="160" y="100" width="12" height="150" rx="6" fill="#fff" opacity=".2"/></g>';
  }

  /* ---------- combos ---------- */
  function deal() {
    return '<g transform="translate(-18 40) scale(.7)">' + burger('beef').replace(plate(200, 248, 130, '#3A2017'), '') + '</g>' +
      '<g transform="translate(170 52) scale(.62)">' + fries(false) + '</g>' +
      '<g transform="translate(330 110) scale(.55)"><g filter="url(#sh)"><rect x="-38" y="86" width="76" height="170" rx="14" fill="#D9381E"/><rect x="-38" y="86" width="76" height="16" rx="8" fill="#C9CED6"/><rect x="-28" y="104" width="12" height="134" rx="6" fill="#fff" opacity=".28"/><path d="M-38 160c26 20 50 20 76 0v30c-26 20-50 20-76 0z" fill="#fff" opacity=".85"/></g></g>';
  }
  function bucket() {
    var s = '<ellipse cx="200" cy="272" rx="120" ry="16" fill="#2a0e05" opacity=".3" filter="url(#soft)"/><g filter="url(#sh)">';
    s += wing(150, 112, -60, '#C2411C', '#6E1D0D') + wing(250, 108, -120, '#D9541E', '#6E1D0D') + wing(200, 96, -90, '#B3261E', '#5A140A');
    s += '<path d="M100 120h200l-24 150H124z" fill="#FFF3E0"/>';
    for (var i = 0; i < 5; i++) s += '<path d="M' + (112 + i * 40) + ' 120h20l-5 150h-15z" fill="#D9381E" transform="skewX(' + (i - 2) * 1.5 + ')"/>';
    s += '<rect x="94" y="110" width="212" height="22" rx="8" fill="#B3261E"/><circle cx="200" cy="196" r="34" fill="#FFF3E0"/><text x="200" y="207" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="28" fill="#B3261E">SH</text></g>';
    return s;
  }
  function box() {
    return '<ellipse cx="200" cy="268" rx="130" ry="16" fill="#2a0e05" opacity=".3" filter="url(#soft)"/><g filter="url(#sh)"><path d="M80 150l40 -50h160l40 50z" fill="#B98A55"/><path d="M80 150h240v100c0 10-8 16-18 16H98c-10 0-18-6-18-16z" fill="#D4A56A"/>' +
      '<path d="M80 150h240v20H80z" fill="#C0915A"/><path d="M196 100v50M204 100v50" stroke="#A97A48" stroke-width="3"/><rect x="150" y="190" width="100" height="40" rx="8" fill="#7A4E22" opacity=".14"/><text x="200" y="218" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-weight="700" font-size="22" fill="#7A4E22">SpiceHaven</text></g>';
  }

  var KINDS = {
    deal: function () { return deal(); }, bucket: bucket, box: box,
    wings: function () { return wingsPlate('#C2411C', '#6E1D0D'); },
    wings2: function () { return wingsPlate('#D9963A', '#8A4E15', '#B3261E'); },
    wings3: function () { return wingsPlate('#D9381E', '#6E1D0D', '#2E9C3F'); },
    bites: bites, pizza: function (o) { return pizza(o.hue); },
    burger: function () { return burger('beef'); }, burger2: function () { return burger('chicken'); }, burger3: function () { return burger('fire'); },
    wrap: function () { return wrap(); }, skewer: function () { return skewer('#D35A1E', '#7A1F12'); }, skewer2: function () { return skewer('#7A3B1E', '#3A160A'); },
    platter: platter, fries: function () { return fries(false); }, fries2: function () { return fries(true); },
    bread: bread, rings: rings, samosa: samosa, slaw: slaw, cookie: cookie, gulab: gulab, cake: cake,
    shake: shake, lassi: lassi, water: water, can: function () { return can(); }, bottle: bottle
  };

  var cache = {};
  function svgFor(item) {
    var key = (item.art || 'deal') + '|' + (item.hue || '') + '|' + item.cat;
    if (cache[key]) return cache[key];
    var kind = KINDS[item.art] ? item.art : 'deal', fn = KINDS[kind];
    var svg = wrapSvg(fn(item), BG[item.cat] || BG.deals, 400, 300, false, kind);
    return (cache[key] = svg);
  }
  function dataUri(svg) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }
  function photos() { return (typeof self !== 'undefined' && self.SHPhotos) || {}; }
  function imageFor(item) { return item.image || photos()[item.id] || dataUri(svgFor(item)); }

  /** Large composite hero illustration */
  function hero() {
    var inner =
      '<g transform="translate(330 60) scale(1.35)">' + pizza('pepperoni') + '</g>' +
      '<g transform="translate(40 210) scale(1.05)">' + burger('fire') + '</g>' +
      '<g transform="translate(640 250) scale(.95)">' + wingsPlate('#C2411C', '#6E1D0D') + '</g>' +
      '<g transform="translate(860 120) scale(.8)">' + fries(true) + '</g>';
    return dataUri(wrapSvg(inner, ['#5A1E10', '#1A0B07'], 1200, 640).replace('opacity=".13"', 'opacity=".06"'));
  }
  function categoryImage(catId) {
    var map = { deals: 'bucket', wings: 'wings', pizza: 'pizza', burgers: 'burger', wraps: 'wrap', grill: 'skewer', sides: 'fries2', kids: 'bites', desserts: 'shake', drinks: 'can' };
    var rep = { deals: 'deal-family', wings: 'wings-peri', pizza: 'pizza-pepperoni', burgers: 'burger-smash', wraps: 'wrap-peri', grill: 'grill-mixed', sides: 'side-loaded', kids: 'kids-nuggets', desserts: 'des-cookie', drinks: 'drink-lassi' };
    var ph = photos();
    return ph['cat-' + catId] || ph[rep[catId]] || imageFor({ art: map[catId] || 'deal', cat: catId, hue: 'tikka' });
  }

  /** Transparent-background food for floating hero compositions */
  function cutout(kind, hue) {
    var fn = KINDS[kind] || KINDS.deal;
    return dataUri(wrapSvg(fn({ hue: hue, cat: '' }), null, 400, 300, true, KINDS[kind] ? kind : 'deal'));
  }
  function heroPhoto() { return photos().hero || null; }
  return { KINDS: Object.keys(KINDS), _raw: function (kind) { return wrapSvg(KINDS[kind]({ hue: 'pepperoni', cat: '' }), null, 400, 300, true); }, heroPhoto: heroPhoto, imageFor: imageFor, svgFor: svgFor, hero: hero, categoryImage: categoryImage, dataUri: dataUri, cutout: cutout };
});
