/* Order emails. Switched on automatically when SMTP_HOST is set (any SMTP provider:
   Gmail app password, Zoho, Brevo, Mailgun, Outlook...). Otherwise every function is a no-op. */
'use strict';
const P = require('../public/shared/pricing.js');
const { ALLERGENS } = require('../public/shared/seed.js');
let transport = null;
function enabled() {
  if (transport !== null) return !!transport;
  if (!process.env.SMTP_HOST) { transport = false; return false; }
  try {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  } catch (e) { console.warn('nodemailer not installed: emails disabled'); transport = false; }
  return !!transport;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function receiptHtml(o, s, menu) {
  const rows = o.lines.map(l => `<tr><td style="padding:6px 0">${l.qty} × ${esc(l.name)}${l.options.length ? '<br><small style="color:#6E625A">' + esc(l.options.map(x => x.name).join(', ')) + '</small>' : ''}</td><td style="text-align:right">${P.money(l.total)}</td></tr>`).join('');
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1A120E">
  <h1 style="color:#D9381E;margin:0">${esc(s.name)}</h1><p>Thanks ${esc(o.customer.name.split(' ')[0])}! Your order <b>${o.id}</b> has been received.</p>
  <p><b>${o.mode === 'delivery' ? 'Delivery to' : 'Collection from'}:</b> ${o.mode === 'delivery' ? esc([o.address.line1, o.address.line2, o.address.town, o.address.postcode].filter(Boolean).join(', ')) : esc([s.addressLine, s.city, s.postcode].filter(Boolean).join(', '))}<br><b>Time:</b> ${o.slot === 'ASAP' ? 'As soon as possible' : esc(o.slot.replace('T', ' '))}</p>
  <table style="width:100%;border-collapse:collapse">${rows}
  <tr><td style="border-top:1px solid #ddd;padding-top:8px">Subtotal</td><td style="text-align:right;border-top:1px solid #ddd">${P.money(o.subtotal)}</td></tr>
  ${o.discount ? `<tr><td>${esc(o.discountLabel)}</td><td style="text-align:right">−${P.money(o.discount)}</td></tr>` : ''}
  ${o.mode === 'delivery' ? `<tr><td>Delivery</td><td style="text-align:right">${o.deliveryFee ? P.money(o.deliveryFee) : 'Free'}</td></tr>` : ''}
  <tr><td><b>Total (${o.payment.status === 'paid' ? 'paid by card' : 'pay cash'})</b></td><td style="text-align:right"><b>${P.money(o.total)}</b></td></tr></table>
  ${menu ? '<p><b>Allergen information</b><br>' + o.lines.map(l => { const it = (menu.items || []).find(i => i.id === l.itemId); const al = ((it && it.allergens) || []).map(a => (ALLERGENS.find(x => x.id === a) || { name: a }).name); return esc(l.name) + ': ' + (al.length ? esc(al.join(', ')) : 'none of the 14 major allergens'); }).join('<br>') + '<br><small>Made in a kitchen that handles all 14 allergens.</small></p>' : ''}
  <p>Track your order: ${esc((process.env.PUBLIC_URL || ''))}/#track — quote ${o.id}.</p><p>Questions? Call ${esc(s.phone)}.</p></div>`;
}
async function send(to, subject, html) {
  if (!enabled() || !to) return;
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, html });
}
module.exports = {
  enabled,
  orderPlaced: async (o, s, menu) => { await send(o.customer.email, `${s.name} order ${o.id} confirmed`, receiptHtml(o, s, menu)); await send(s.email, `NEW ORDER ${o.id} — ${P.money(o.total)} (${o.mode})`, receiptHtml(o, s, menu)); },
  statusChanged: async (o, s) => {
    const msg = { accepted: 'has been accepted', out_for_delivery: 'is on its way', ready: 'is ready to collect', cancelled: 'was cancelled', rejected: 'could not be accepted' }[o.status];
    if (msg) await send(o.customer.email, `Your ${s.name} order ${o.id} ${msg}`, `<p>Hi ${esc(o.customer.name)}, your order <b>${o.id}</b> ${msg}.${o.cancelReason ? ' ' + esc(o.cancelReason) : ''}</p><p>${esc(s.phone)}</p>`);
  },
  contact: async (m, s) => send(s.email, `Website message: ${m.topic} from ${m.name}`, `<p><b>${esc(m.name)}</b> (${esc(m.email)})</p><p style="white-space:pre-wrap">${esc(m.message)}</p>`)
};
