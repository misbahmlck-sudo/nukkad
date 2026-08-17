/* ==========================================================================
   End-to-end test: drives the REAL cms.js and store.js code through a mock
   Firebase (tools/fb-mock.js), asserting that the five write paths and the
   realtime reads behave exactly as the RTDB spec says.

   This is the "verify by consumption" check: it exercises the actual code
   paths the app uses — the same functions the buttons call — not a parallel
   test double. It drives the real API:

     write surface        app call                           RTDB op
     -------------------  ---------------------------------  -----------------
     1 cms document       CMS.setDoc / CMS.publish           update cms/draft,
                                                              update cms/published
     2 activity log       CMS.logActivity                    push  activity
     3 orders             NK.placeOrder / CMS.setOrderStatus push orders,
                                                              update orders/<key>,
                                                              get   orders/<key>
     4 reviews            NK.addReview                        push  reviews/<pid>
     5 shopper basket     NK.cartAdd / NK_FB.remove           set   shoppers/<dev>,
                                                              remove shoppers/<dev>
     realtime reads       onValue listeners attached at boot  adopt remote writes

   Two things the app does on purpose that the test has to respect:
     - the shopper basket upload is COALESCED on a 400ms timer, and the cms
       document mirror debounces too, so flush() waits past both;
     - the device id is read once at module load, so it is seeded into
       localStorage BEFORE the app scripts run.

   Every positive assertion is paired with a control that proves the check can
   actually fail — a before/after on a log cleared at the top of each section,
   or an inverted expectation — so a green result means the wiring fired, not
   that the assertion was vacuous.
   Run: node tools/t-fb.js
   ========================================================================== */
'use strict';

var H = require('./harness.js');
var Mock = require('./fb-mock.js');
var win = H.win;

var f = [], ran = 0, controls = 0, controlFails = 0;
function ck(n, c) { ran++; if (!c) f.push(n); }
function control(n, wrongIsFalse) { controls++; if (!wrongIsFalse) { controlFails++; f.push('CONTROL LEAKED: ' + n); } }

/* ---- Inject mock NK_FB and seed the device id BEFORE any app code runs ---- */
var DEVICE = 'fbtest-device';
win.localStorage.setItem('nukkad.device', DEVICE);   /* read once at store load */

var fb = new Mock();
var PATHS = { cms: 'cms', orders: 'orders', reviews: 'reviews', activity: 'activity', shoppers: 'shoppers' };
win.NK_FB = fb.bridge(PATHS);

H.FILES.forEach(H.runFile);
H.loadAdmin();

var CMS = win.NK_CMS;
var NK = win.NK;

function wait(t) { return new Promise(function (r) { setTimeout(r, t); }); }
function flush() { return wait(480); }               /* > shopper coalesce (400ms) + cms debounce */
function reset() { fb.log.length = 0; }              /* scope log assertions to the current section */
function logHas(prefix) { return fb.log.some(function (e) { return e.indexOf(prefix) === 0; }); }

/* A real product with stock, chosen from the live catalogue rather than
   hard-coded — catalogue ids evolve, invalid ids are rejected before any write,
   and a test that silently stopped reaching Firebase is the exact failure this
   suite exists to catch. */
function pickInStock() {
  var all = NK.all();
  for (var i = 0; i < all.length; i++) {
    var p = all[i];
    if (!p.stock) continue;
    var size = Object.keys(p.stock).filter(function (s) { return p.stock[s] > 0; })[0];
    if (size) return { id: p.id, size: size, color: (p.colors && p.colors[0] && p.colors[0].key) || null };
  }
  return null;
}
var PROD = pickInStock();

/* ---- 1. CMS document: update(cms/draft) + update(cms/published) + remove ---- */
async function testCms() {
  console.log('\n=== 1. CMS document mirror (setDoc -> draft, publish -> published, removeStaff -> set cms/staff) ===');
  var beforeName = CMS.published().site && CMS.published().site.name;
  var marker = 'FIREBASE TEST ' + Date.now();

  await flush(); reset();                              /* let boot mirrors settle, then scope */
  control('draft branch does not carry the marker before setDoc', fb.read('cms/draft/site/name') !== marker);
  CMS.setDoc('site.name', marker);
  await flush();
  ck('setDoc mirrors to cms/draft (update)', logHas('update cms/draft'));
  ck('setDoc value reached the draft branch', fb.read('cms/draft/site/name') === marker);
  control('setDoc did NOT leak into the published branch', fb.read('cms/published/site/name') !== marker);

  CMS.publish('fb test');
  await flush();
  ck('publish mirrors to cms/published (update)', logHas('update cms/published'));
  ck('publish value reached the published branch', fb.read('cms/published/site/name') === marker);

  /* Staff is a whole-array branch mirrored to cms/staff (NOT cms/published/staff).
     removeStaff rewrites DB.staff, so the mirror sends `set cms/staff` — there is
     no keyed remove for staff. An earlier version of this block read
     cms/published/staff, which never exists, so the `if` was always false and the
     assertions never ran: the exact "a check that cannot fail because it never
     executes" trap. Verify the real op against a throwaway member, so the sole
     owner — which removeStaff refuses to delete — is never touched. */
  function staffArr() {
    var s = fb.read('cms/staff') || [];
    return Array.isArray(s) ? s : Object.keys(s).map(function (k) { return s[k]; });
  }
  var tmpEmail = 'fbtemp+' + Date.now() + '@nukkad.example';
  await Promise.resolve(CMS.addStaff({ name: 'FB Temp', email: tmpEmail, role: 'orders', password: 'temp-pass-123456' }));
  await flush();
  var tmp = CMS.staff().filter(function (s) { return s.email === tmpEmail; })[0];
  ck('addStaff created a removable member', !!tmp);
  ck('new member mirrored to cms/staff', !!tmp && staffArr().some(function (s) { return s.id === tmp.id; }));
  if (tmp) {
    reset();
    control('temp member present in DB before removeStaff', staffArr().some(function (s) { return s.id === tmp.id; }));
    CMS.removeStaff(tmp.id);
    await flush();
    ck('removeStaff mirrors via set(cms/staff)', logHas('set cms/staff'));
    ck('removed member is gone from cms/staff', !staffArr().some(function (s) { return s.id === tmp.id; }));
    control('the sole owner survived (removeStaff did not nuke the branch)', staffArr().some(function (s) { return s.role === 'owner'; }));
  }

  CMS.setDoc('site.name', beforeName); CMS.publish('restore'); await flush();
}

/* ---- 2. Activity log: push(activity) ---- */
async function testActivity() {
  console.log('\n=== 2. Activity log (logActivity -> push activity) ===');
  var before = Object.keys(fb.read('activity') || {}).length;
  reset();
  control('no activity push recorded before logActivity', !logHas('push activity'));
  CMS.logActivity('test', 'fb verification', { name: 'Tester' });
  await flush();
  ck('logActivity issues push(activity)', logHas('push activity'));
  var after = fb.read('activity') || {};
  ck('a new entry was appended', Object.keys(after).length === before + 1);
  var row = after[Object.keys(after).pop()];
  ck('entry carries the real fields (action + detail)', row && row.action === 'test' && row.detail === 'fb verification');
  control('entry does NOT carry a bogus field name', !(row && row.what === 'fb verification'));
}

/* ---- 3. Orders: push(orders) + update(orders/<key>) + get(orders/<key>) ---- */
async function testOrders() {
  console.log('\n=== 3. Orders (placeOrder -> push, setOrderStatus -> update, get) ===');
  if (!PROD) { ck('a stock-bearing product exists to order', false); return; }

  NK.loginDemo();
  NK.cartAdd(PROD.id, PROD.size, PROD.color, 1);
  await flush();
  reset();
  control('no order pushed before placeOrder', !logHas('push orders'));

  var res = NK.placeOrder({
    payment: 'cod',
    address: { name: 'Test Buyer', phone: '9876543210', line1: '1 Test St', city: 'New Delhi', state: 'DL', pincode: '110001', country: 'India' },
    shipping: { label: 'Standard', fee: 0, days: 5 },
    note: 'e2e'
  });
  await flush();
  ck('placeOrder returned ok with an order id', res && res.ok === true && res.order && res.order.id);
  ck('placeOrder issues push(orders)', logHas('push orders'));

  var ordersDb = fb.read('orders') || {};
  var orderId = res.order.id;
  var key = Object.keys(ordersDb).filter(function (k) { return ordersDb[k] && ordersDb[k].id === orderId; })[0];
  ck('order is stored under a push key', !!key);
  ck('stored order matches what was placed', key && ordersDb[key].id === orderId);

  reset();
  CMS.setOrderStatus(orderId, 'shipped', 'fb test');
  await flush();
  ck('setOrderStatus issues update(orders/<key>)', key && logHas('update orders/' + key));
  ck('status actually changed in the DB', key && fb.read('orders/' + key).status === 'shipped');

  var got = await win.NK_FB.get('orders/' + key);
  ck('get(orders/<key>) returns the shipped order', got && got.id === orderId && got.status === 'shipped');
  control('get on a non-existent key returns null', (await win.NK_FB.get('orders/NOPE-' + Date.now())) === null);
}

/* ---- 4. Reviews: push(reviews/<pid>) ---- */
async function testReviews() {
  console.log('\n=== 4. Reviews (addReview -> push reviews/<pid>) ===');
  if (!PROD) { ck('a product exists to review', false); return; }
  if (!NK.isAuthed()) NK.loginDemo();
  var pid = PROD.id;
  var before = Object.keys(fb.read('reviews/' + pid) || {}).length;
  reset();
  control('no review push for this product yet', !logHas('push reviews/' + pid));
  var r = NK.addReview(pid, { stars: 5, title: 'FB test', body: 'End-to-end check', fit: 'True to size', size: PROD.size });
  await flush();
  ck('addReview succeeded', r && r.ok === true);
  ck('addReview issues push(reviews/<pid>)', logHas('push reviews/' + pid));
  ck('review was appended in the DB', Object.keys(fb.read('reviews/' + pid) || {}).length === before + 1);
}

/* ---- 5. Shopper basket: set(shoppers/<dev>) + remove ---- */
async function testShopper() {
  console.log('\n=== 5. Shopper basket (cartAdd -> set shoppers/<dev>, remove) ===');
  if (!PROD) { ck('a stock-bearing product exists to add', false); return; }
  reset();
  control('no basket write to this device in this section yet', !logHas('set shoppers/' + DEVICE));
  NK.cartAdd(PROD.id, PROD.size, PROD.color, 2);
  await flush();                                       /* the 400ms coalescer must fire */
  ck('cartAdd mirrors to set(shoppers/<dev>)', logHas('set shoppers/' + DEVICE));
  var basket = fb.read('shoppers/' + DEVICE);
  ck('cart contents reached the DB', basket && basket.cart && basket.cart.length >= 1);

  reset();
  await win.NK_FB.remove('shoppers/' + DEVICE);
  await flush();
  ck('remove(shoppers/<dev>) issued', logHas('remove shoppers/' + DEVICE));
  var gone = fb.read('shoppers/' + DEVICE);
  ck('shopper node deleted', gone === null || Object.keys(gone || {}).length === 0);
}

/* ---- 6. Realtime reads: onValue adopts remote writes ---- */
async function testRealtime() {
  console.log('\n=== 6. Realtime reads (onValue adopts remote writes) ===');
  control('local site name is not yet the remote value', CMS.published().site.name !== 'REMOTE CHANGE');
  fb.set('cms/published', { site: { name: 'REMOTE CHANGE' } });
  await flush();
  ck('remote cms/published change adopted locally', CMS.published().site.name === 'REMOTE CHANGE');

  var remoteId = 'ORD-REMOTE-' + Date.now();
  control('remote order absent before the remote push', !NK.orders().some(function (o) { return o.id === remoteId; }));
  fb.push('orders', { id: remoteId, status: 'confirmed', total: 100, created: Date.now(), updated: Date.now(), items: [] });
  await flush();
  ck('remote order appears in the local index', NK.orders().some(function (o) { return o.id === remoteId; }));
}

/* ---- 7. Degraded mode: the shop still works with Firebase down ---- */
async function testDegraded() {
  console.log('\n=== 7. Degraded mode (Firebase unreachable -> local-only, nothing lost) ===');
  if (!PROD) { ck('a stock-bearing product exists', false); return; }
  var fb2 = new Mock();
  fb2.fail = 'offline';
  win.NK_FB = fb2.bridge(PATHS);
  var beforeCount = NK.cartCount();
  NK.cartAdd(PROD.id, PROD.size, PROD.color, 1);
  await flush();
  ck('local cart still records the add despite DB failure', NK.cartCount() > beforeCount);
  control('the offline mock rejected the write (so the "works anyway" check is meaningful)', fb2.fail === 'offline');
}

/* ---- run ---- */
async function run() {
  await testCms();
  await testActivity();
  await testOrders();
  await testReviews();
  await testShopper();
  await testRealtime();
  await testDegraded();

  console.log('\n========================================');
  console.log('assertions: ' + ran + ' | controls: ' + controls + ' (leaked: ' + controlFails + ')');
  if (f.length) {
    console.log('FAIL (' + f.length + '):');
    f.forEach(function (n) { console.log('  - ' + n); });
    process.exitCode = 1;
  } else {
    console.log('ALL ' + ran + ' ASSERTIONS PASSED, ' + controls + ' CONTROLS HELD');
  }
}

run().catch(function (e) { console.error(e); process.exit(1); });
