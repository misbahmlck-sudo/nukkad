/* Does the seeded trading history hold up? Run: node tools/t-seed.js */
'use strict';
var H = require('./harness.js');
var w = H.win, CMS = w.NK_CMS, NK = w.NK;

var n = CMS.seedTrading();
console.log('seeded orders: ' + n);
var os = NK.orders();
console.log('store orders : ' + os.length);

var DAY = 86400000, now = Date.now();
function since(d) { return os.filter(function (o) { return now - o.created <= d * DAY; }); }
function rev(list) {
  return list.filter(function (o) { return o.status !== 'cancelled' && o.status !== 'refunded'; })
    .reduce(function (n, o) { return n + o.total; }, 0);
}
[['today', 1], ['7d', 7], ['30d', 30], ['90d', 90], ['365d', 365], ['all', 9999]].forEach(function (r) {
  var l = since(r[1]);
  console.log('  ' + r[0].padEnd(6) + ' orders ' + String(l.length).padStart(4) +
    '   revenue ₹' + rev(l).toLocaleString('en-IN'));
});

var by = {};
os.forEach(function (o) { by[o.status] = (by[o.status] || 0) + 1; });
console.log('statuses: ' + JSON.stringify(by));

var cus = CMS.customers();
console.log('customers: ' + cus.length + '   repeat buyers: ' +
  cus.filter(function (c) { return c.orderCount > 1; }).length);
console.log('top customer: ' + cus[0].name + '  ' + cus[0].orderCount + ' orders  ₹' + cus[0].spent);

/* Determinism: a second run over a fresh context must give the same ids. */
var first = os.slice(0, 3).map(function (o) { return o.id + '/' + o.total; }).join(' ');
console.log('sample: ' + first);

/* Shape check against what the storefront's own order views read. */
var bad = [];
os.forEach(function (o) {
  ['id', 'created', 'status', 'total', 'items', 'address', 'timeline', 'payment'].forEach(function (k) {
    if (o[k] === undefined || o[k] === null) bad.push(o.id + ' missing ' + k);
  });
  if (!o.items.length) bad.push(o.id + ' has no items');
  if (o.total < 0) bad.push(o.id + ' negative total');
  if (!o.timeline.length) bad.push(o.id + ' empty timeline');
  var last = o.timeline[o.timeline.length - 1];
  if (last.status !== o.status) bad.push(o.id + ' timeline ends ' + last.status + ' but status is ' + o.status);
  if (o.created > now) bad.push(o.id + ' is in the future');
});
console.log(bad.length ? 'SHAPE FAIL:\n  ' + bad.slice(0, 8).join('\n  ') : 'shape: ok (' + os.length + ' orders)');

/* Re-running must not duplicate. */
console.log('second call adds: ' + CMS.seedTrading());
