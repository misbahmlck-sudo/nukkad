/* Renders the dashboard and analytics views headlessly and checks the numbers
   against a hand-count of the same orders. Run: NK_ADMIN=1 node tools/t-dash.js */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, CMS = w.NK_CMS, NK = w.NK, V = w.AVIEWS, ADASH = w.ADASH;

/* identity: the admin must edit the same order objects the store holds */
CMS.seedTrading();
var a = NK.orders()[0], b = NK.orderById(a.id);
console.log('same object through orders()/orderById(): ' + (a === b));

console.log('views registered: ' + Object.keys(V).join(', '));

var fails = [];
function check(name, cond, detail) {
  if (!cond) fails.push(name + (detail ? ' — ' + detail : ''));
}

/* --- range maths ------------------------------------------------------- */
['today', 'yday', '7d', '30d', '3m', 'year'].forEach(function (k) {
  var r = ADASH.resolveRange({ range: k });
  check('range ' + k + ' ordered', r.from <= r.to, r.from + ' > ' + r.to);
  check('range ' + k + ' has prev', r.prevTo === r.from - 1);
  var bs = ADASH.buckets(r);
  check('range ' + k + ' buckets', bs.length > 0 && bs.length <= 60, bs.length + ' buckets');
  check('range ' + k + ' buckets cover', bs[0].from <= r.from + 1 && bs[bs.length - 1].to >= r.to - 86400000);
  console.log('  ' + k.padEnd(6) + ' ' + String(r.days).padStart(4) + 'd  ' +
    String(bs.length).padStart(3) + ' buckets  ' + r.label);
});
/* reversed custom range must be repaired, not rendered backwards */
var rev = ADASH.resolveRange({ range: 'custom', from: '2026-08-01', to: '2026-07-01' });
check('reversed custom repaired', rev.from < rev.to, rev.from + ' / ' + rev.to);

/* --- totals agree with a hand count ------------------------------------ */
var r30 = ADASH.resolveRange({ range: '30d' });
var s = ADASH.snapshot(r30);
var handRev = 0, handOrd = 0;
NK.orders().forEach(function (o) {
  if (o.created < r30.from || o.created > r30.to) return;
  handOrd++;
  if (o.status !== 'cancelled' && o.status !== 'refunded') handRev += o.total;
});
check('30d order count', s.cur.orders === handOrd, s.cur.orders + ' vs ' + handOrd);
check('30d revenue', Math.round(s.cur.revenue) === Math.round(handRev), s.cur.revenue + ' vs ' + handRev);
console.log('30d: ' + s.cur.orders + ' orders, revenue ' + Math.round(s.cur.revenue) +
  ', aov ' + Math.round(s.cur.aov) + ', low stock ' + s.lowStock + ', out ' + s.outStock);

/* series must sum to the range total, or a chart is lying about the tiles */
var bs = ADASH.buckets(r30);
var series = ADASH.seriesFor(s.cur.list, bs, ADASH.revenueOf);
var sum = series.reduce(function (n, x) { return n + x.v; }, 0);
check('series sums to total', Math.round(sum) === Math.round(s.cur.revenue),
  Math.round(sum) + ' vs ' + Math.round(s.cur.revenue));

/* category revenue must not exceed order revenue */
var byId = ADASH.indexProducts(s.products);
var li = ADASH.lineItems(s.cur.list, byId);
var catSum = ADASH.categoryRows(li).reduce(function (n, g) { return n + g.revenue; }, 0);
check('category sum <= revenue', catSum <= s.cur.revenue + 1, catSum + ' vs ' + s.cur.revenue);
console.log('categories: ' + ADASH.categoryRows(li).length +
  ', products sold: ' + ADASH.productRows(li).length);

/* --- render every view across every range ------------------------------ */
['dashboard', 'analytics'].forEach(function (name) {
  var v = V[name];
  if (!v) { fails.push(name + ' not registered'); return; }
  ['today', 'yday', '7d', '30d', '3m', 'year', 'custom'].forEach(function (k) {
    var c = { route: name, parts: [], query: { range: k } };
    var html;
    try { html = v.render(c); }
    catch (e) { fails.push(name + '/' + k + ' threw: ' + e.message); return; }
    check(name + '/' + k + ' returns markup', typeof html === 'string' && html.length > 500,
      typeof html + ' len ' + (html || '').length);
    check(name + '/' + k + ' no undefined', html.indexOf('undefined') < 0);
    check(name + '/' + k + ' no NaN', html.indexOf('NaN') < 0);
    check(name + '/' + k + ' no [object', html.indexOf('[object') < 0);
    /* every tag opened must close */
    var open = (html.match(/<(div|section|table|svg|a|span)\b/g) || []).length;
    var close = (html.match(/<\/(div|section|table|svg|a|span)>/g) || []).length;
    check(name + '/' + k + ' balanced tags', open === close, open + ' open vs ' + close + ' close');
  });
});

/* --- permission gating -------------------------------------------------
   A role without a permission must not be offered a link into that section:
   a door that opens onto "you do not have access" is a fake button. */
var GATED = { orders: /href='#\/orders/, products: /href='#\/products/,
  customers: /href='#\/customers/, inventory: /href='#\/inventory/,
  analytics: /href='#\/analytics/ };
Object.keys(CMS.ROLES).forEach(function (role) {
  var real = CMS.can;
  var perms = CMS.ROLES[role].perms;
  CMS.can = function (p) { return perms.indexOf(p) > -1; };
  try {
    var html = V.dashboard.render({ route: 'dashboard', parts: [], query: { range: '30d' } }) +
      V.analytics.render({ route: 'analytics', parts: [], query: { range: '30d' } });
    Object.keys(GATED).forEach(function (perm) {
      if (perms.indexOf(perm) > -1) return;
      check('role ' + role + ' offers no ' + perm + ' link', !GATED[perm].test(html));
    });
  } catch (e) { fails.push('role ' + role + ' threw: ' + e.message); }
  CMS.can = real;
});
console.log('permission gating checked for: ' + Object.keys(CMS.ROLES).join(', '));

/* the empty store must not produce a broken screen */
w.localStorage.clear();
var empty = { route: 'dashboard', parts: [], query: { range: '7d' } };
try {
  var eh = V.dashboard.render(empty);
  check('renders with no data', eh.indexOf('NaN') < 0 && eh.length > 500);
} catch (e) { fails.push('empty store threw: ' + e.message); }

console.log(fails.length ? '\nFAIL (' + fails.length + '):\n  ' + fails.join('\n  ')
  : '\nall dashboard checks passed');
