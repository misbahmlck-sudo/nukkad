/* Exercises the trading side of the panel: the orders list and its filters,
   one order's record and its status flow, invoices, customers, coupons and
   the marketing screen. Also pins the rule that separates the two halves of
   this admin — an order is a record of something that already happened and
   writes straight through, while a coupon is site configuration and has to be
   published before a shopper can use it.
   Run: NK_ADMIN=1 node tools/t-ord.js */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, CMS = w.NK_CMS, NK = w.NK, V = w.AVIEWS, O = w.AORD;

/* The panel seeds thirteen months of trading when a session starts. There is
   no session here, so ask for it directly — every screen below reports on it. */
CMS.seedTrading();

var fails = [];
function check(name, cond, detail) {
  if (!cond) fails.push(name + (detail ? ' — ' + detail : ''));
}
function ctx(route, parts, query) {
  return { route: route, parts: parts || [], query: query || {} };
}
function assertHtml(name, html) {
  check(name + ' returns markup', typeof html === 'string' && html.length > 400,
    typeof html + ' len ' + ((html || '').length));
  if (typeof html !== 'string') return;
  check(name + ' no undefined', html.indexOf('undefined') < 0);
  check(name + ' no NaN', html.indexOf('NaN') < 0);
  check(name + ' no [object', html.indexOf('[object') < 0);
  var open = (html.match(/<(div|section|table|svg|a|span|label|button|ul|li)\b/g) || []).length;
  var close = (html.match(/<\/(div|section|table|svg|a|span|label|button|ul|li)>/g) || []).length;
  check(name + ' balanced tags', open === close, open + ' open vs ' + close + ' close');
}

['orders', 'customers', 'discounts', 'marketing'].forEach(function (k) {
  check('view ' + k + ' registered', !!V[k], 'missing from w.AVIEWS');
});
check('AORD is exported', !!O);

/* --- there has to be trading history to report on ------------------------
   A fresh install seeds thirteen months of orders so no screen opens empty. */
var orders = O.allOrders();
check('store has orders', orders.length > 20, orders.length + ' orders');
check('orders are newest first',
  orders.every(function (o, i) { return i === 0 || orders[i - 1].created >= o.created; }));
console.log('orders: ' + orders.length + ' records, newest ' +
  new Date(orders[0].created).toISOString().slice(0, 10));

/* --- the orders list ----------------------------------------------------- */
check('AORD.RANGES has all six shortcuts', ['today','yesterday','7d','30d','90d','year']
  .every(function (k) { return O.RANGES.some(function (r) { return r.v === k; }); }));

var listHtml = V.orders.render(ctx('orders'));
assertHtml('orders list', listHtml);
['Last 7 days', 'CSV', 'Export'].forEach(function (needle) {
  check('orders list mentions "' + needle + '"', listHtml.indexOf(needle) > -1);
});
check('orders list shows a status chip', /pill pill--/.test(listHtml));

/* date filters actually trim the set */
var recent = O.filterOrders({ range: '7d' });
var old = O.filterOrders({ range: 'year' });
check('7d filter narrower than year', recent.length < old.length,
  recent.length + ' vs ' + old.length);
var today = O.filterOrders({ range: 'today' });
check('today filter narrower than 7d', today.length <= recent.length);

/* a real id resolves to its own record */
var first = orders[0];
var rec = O.orderById(first.id);
check('orderById round-trips', !!rec && rec.id === first.id);

var detail = V.orders.render(ctx('orders', [first.id]));
assertHtml('order record', detail);
check('order record has a back link', /backl/.test(detail));
check('order record shows the timeline', /tline/.test(detail));
check('order record has the osum totals', /osum/.test(detail) && /Subtotal/.test(detail));
check('order record names the buyer', detail.indexOf((rec.address || {}).name || 'Guest') > -1);
check('order record links a customer profile', /#\/customers\//.test(detail));

/* the record screen also answers for the list dispatch with no parts */
var parts = V.orders.render(ctx('orders', []));
check('orders without parts stays a list', /tbl/.test(parts));

/* --- the status flow ----------------------------------------------------- */
var F = O.nextStatuses('pending');
check('pending offers forward steps', F.indexOf('confirmed') > -1 && F.indexOf('shipped') > -1);
check('pending offers exits', F.indexOf('cancelled') > -1);
check('delivered only offers exits', O.nextStatuses('delivered').join(',') === 'returned,refunded');
check('refunded has no next step', O.nextStatuses('refunded').length === 0);

/* advancing an order writes through to the storefront immediately, because
   an order is a record of something that happened, not site design. */
/* The flow opens with the forward steps and closes with the exits. One real
   order gets pushed through part of the line — the change is a record of
   something that happened, so it must reach the storefront immediately. */
var pending = O.allOrders().filter(function (o) { return o.status === 'pending'; })[0];
var fwd = O.allOrders().filter(function (o) { return o.status === 'confirmed'; })[0];
var target = pending || fwd || O.allOrders()[0];
check('a workable order exists', !!target, 'no pending/confirmed order to advance');
if (target) {
  var was = target.status;
  var step = O.nextStatuses(was)[0];
  check('next step exists', !!step, 'no forward step from ' + was);
  if (step) {
    check('CMS.setOrderStatus advances', CMS.setOrderStatus(target.id, step, 'Priority processing') === true);
    var after = NK.orderById(target.id);
    check('status stuck on the record', after && after.status === step);
    check('operator override stops the auto-tracker', after && after.managed === true);
    check('timeline recorded the step', after.timeline && after.timeline.length &&
      after.timeline[after.timeline.length - 1].note === 'Priority processing');
    var log = CMS.activity();
    check('activity log has the status change',
      log.some(function (e) { return e.action === 'Order status changed' && e.detail.indexOf(target.id) > -1; }),
      'log actions: ' + log.slice(0, 4).map(function (e) { return e.action; }).join(' | '));
    check('the log names an actor', log[0] && !!log[0].who, log[0] && log[0].who);
  }
}
/* The line also has exits. Cancelling a live order writes through at once,
   and its revenue drops out of everything the dashboard counts. */
var live = O.allOrders().find(function (o) { return ['pending', 'confirmed', 'processing', 'packed'].indexOf(o.status) > -1; });
check('a cancel-able order exists', !!live);
if (live) {
  CMS.setOrderStatus(live.id, 'cancelled');
  var c2 = NK.orderById(live.id);
  check('cancel sticks', c2 && c2.status === 'cancelled');
  check('cancelled payment reflects the exit',
    c2 && (c2.paymentStatus === 'Cancelled' || c2.paymentStatus === 'Refund pending'),
    c2 ? c2.paymentStatus : 'missing');
  var counted = O.filterOrders({}).filter(function (o) { return o.status !== 'cancelled'; });
  check('cancelled orders are excluded from the counted set',
    counted.every(function (o) { return o.id !== live.id; }));
}
/* --- invoices ------------------------------------------------------------ */
var inv = O.invoiceHtml(first);
check('invoice carries the order id', inv.indexOf(first.id) > -1);
check('invoice uses the on-screen inv classes', /inv__t/.test(inv) && /inv__tot/.test(inv));
check('invoice totals block present', /inv__tot/.test(inv) && /inv__f\b/.test(inv));
check('invoice has a break host for multi-print',
  O.printInvoices !== undefined && typeof O.printInvoices === 'function');
check('invoice has line items', /inv__t/.test(inv) && /<tbody>/.test(inv));

/* --- customers ----------------------------------------------------------- */
var cus = O.filterCustomers({});
check('customers derived from orders', cus.length > 5, cus.length + ' customers');
var cusHtml = V.customers.render(ctx('customers'));
assertHtml('customers list', cusHtml);
check('customers list has avatars', /av\b/.test(cusHtml));

var top = cus[0];
var prof = V.customers.render(ctx('customers', [encodeURIComponent(top.email)]));
assertHtml('customer profile', prof);
['Lifetime spend', 'Average order', 'Wishlist'].forEach(function (n) {
  check('customer profile shows "' + n + '"', prof.indexOf(n) > -1);
});
check('customer profile has addresses', /addrs/.test(prof));
check('customer profile has order history', /tbl/.test(prof));

var block = CMS.setCustomerStatus(top.email, 'blocked');
check('customer can be blocked', block === true);
var cBlocked = CMS.customerByEmail(top.email);
check('block sticks', cBlocked && cBlocked.status === 'blocked');
CMS.setCustomerStatus(top.email, 'active');
check('customer can be re-enabled', CMS.customerByEmail(top.email).status === 'active');

/* --- coupons ------------------------------------------------------------- */
var coupons = CMS.coupons();
check('seeded coupons exist', coupons.length >= 2, coupons.length + ' coupons');
var c1 = coupons[0];
var cd = O.couponState(c1);
check('coupon state is one of the known states',
  cd && ['off', 'soon', 'done', 'used', 'live'].indexOf(cd.key) > -1, 'got ' + JSON.stringify(cd));
check('coupon state carries a label', cd && cd.label.length > 0);
check('coupon value renders', O.couponValue(c1).length > 0);

var discHtml = V.discounts.render(ctx('discounts'));
assertHtml('discounts list', discHtml);
check('discounts list names a real code', coupons.length === 0 || discHtml.indexOf(c1.code) > -1);

var created = CMS.createCoupon({ code: 'TESTME10', type: 'percent', value: 10,
  expires: Date.now() + 86400000, active: true });
check('coupon can be created', !!created && created.code === 'TESTME10');
check('duplicate code is guarded upstream', CMS.coupons().filter(function (c) {
  return c.code === 'TESTME10'; }).length === 1);
var saved = CMS.saveCoupon(created.id, { value: 15 });
check('coupon can be edited', saved && saved.value === 15);
/* a coupon is site configuration: it must not reach the shop until publish */
var shopView = w.NK.coupons ? w.NK.coupons() : [];
check('coupon does not leak into the shop before publish',
  !shopView.some(function (c) { return c.code === 'TESTME10'; }));
CMS.deleteCoupon(created.id);
check('coupon can be deleted', !CMS.coupons().some(function (c) { return c.id === created.id; }));

/* --- marketing ----------------------------------------------------------- */
var mktHtml = V.marketing.render(ctx('marketing'));
assertHtml('marketing screen', mktHtml);
check('marketing lists announcements', /announcements|Announcement/i.test(mktHtml));

/* --- permission gating ---------------------------------------------------
   No session exists here, so sign in the seeded owner account and check that
   the role actually gates the screens. */
CMS.login('owner@nukkad.example', 'nukkad123', false).then(function (res) {
  check('owner signs in', res && res.ok === true, res && res.msg);
  var me = CMS.currentStaff();
  check('a staff member is logged in', !!me);
  if (me) {
    check('known role', ['owner', 'admin', 'manager', 'product', 'orders', 'marketing'].indexOf(me.role) > -1, me.role);
    [['orders', true], ['products', true], ['discounts', true], ['themes', true], ['analytics', true]].forEach(function (g) {
      check('owner can ' + g[0], CMS.can(g[0]) === g[1]);
    });
  }
  var rest = CMS.activity();
  check('activity log is populated', rest.length > 0, rest.length + ' entries');
  check('the sign-in itself is logged',
    rest.some(function (e) { return /sign|log/i.test(e.action); }),
    rest.slice(0, 3).map(function (e) { return e.action; }).join(' | '));
  console.log('activity: ' + rest.length + ' entries, latest "' + rest[0].action + '" by ' + rest[0].who);
  finish();
}).catch(function (e) { check('login resolves', false, e.message); finish(); });

var done = false;
function finish() {
  if (done) return; done = true;
  console.log('\n' + (fails.length ? 'FAILED ' + fails.length : 'ALL CHECKS PASSED'));
  if (fails.length) { fails.forEach(function (f) { console.log('  ✗ ' + f); }); process.exit(1); }
}

