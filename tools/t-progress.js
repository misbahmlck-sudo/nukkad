/* Does the storefront's auto-progress respect admin-set statuses?
   Run: node tools/t-progress.js */
'use strict';
var H = require('./harness.js');
var w = H.win, CMS = w.NK_CMS, NK = w.NK;

CMS.seedTrading();
function tally() {
  var by = {};
  NK.orders().forEach(function (o) { by[o.status] = (by[o.status] || 0) + 1; });
  return by;
}
console.log('after seed    : ' + JSON.stringify(tally()));
NK.progress();
console.log('after progress: ' + JSON.stringify(tally()));

/* An operator taking manual control of a recent order. Statuses outside the
   automatic flow are the interesting ones: progress() walks FLOW, so packed,
   returned and refunded must be left alone entirely, and a status inside the
   flow must not advance once an operator has set it by hand. */
var recent = NK.orders().filter(function (o) { return Date.now() - o.created < 5 * 86400000; });
var want = ['packed', 'returned', 'refunded', 'processing'];
var picks = recent.slice(0, want.length);
if (picks.length < want.length) { console.log('FAIL: only ' + picks.length + ' recent orders to test with'); process.exit(1); }

var ids = picks.map(function (o) { return o.id; });
if (new Set(ids).size !== ids.length) { console.log('FAIL: duplicate order ids in sample — ' + ids.join(' ')); process.exit(1); }

ids.forEach(function (id, i) { CMS.setOrderStatus(id, want[i], 'test'); });
/* Read back through orderById rather than the captured objects: orders() hands
   out records parsed from storage, so a reference taken before the write is a
   stale snapshot and would report the old status. */
function statusOf(id) { var o = NK.orderById(id); return o ? o.status : '(missing)'; }
console.log('operator set  : ' + ids.map(function (id) { return id + '=' + statusOf(id); }).join('  '));
NK.progress();
console.log('after progress: ' + ids.map(function (id) { return id + '=' + statusOf(id); }).join('  '));

var bad = ids.filter(function (id, i) { return statusOf(id) !== want[i]; });
console.log(bad.length
  ? 'FAIL: progress() overrode ' + bad.map(function (id, i) { return id + '→' + statusOf(id); }).join(', ')
  : 'operator-set statuses held through progress()');
process.exit(bad.length ? 1 : 0);
