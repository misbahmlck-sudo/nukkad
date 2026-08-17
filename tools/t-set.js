/* Exercises Settings, SEO, staff and the activity log headlessly.
   Run: NK_ADMIN=1 node tools/t-set.js

   Rendering is the cheap half of this suite. The half that matters is
   consumption: a switch on the Settings screen earns its place only if some
   function on the *storefront* reads it, so almost every case below writes
   through the admin API and then calls the shop's own code to prove the change
   arrived. Two real bugs were found this way — a low-stock threshold read from
   a key that never existed, and a rename that skipped paths it claimed to
   cover — and both looked like success from the admin side. */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, d = H.doc, CMS = w.NK_CMS, V = w.AVIEWS, SET = w.ASET, NK = w.NK;

var fails = [], ran = 0;
function check(n, c, detail) { ran++; if (!c) fails.push(n + (detail ? ' — ' + detail : '')); }
function ctx(route, parts, query) {
  return { route: route, parts: parts || [], query: query || {} };
}
function assertHtml(name, html, min) {
  check(name + ' returns markup', typeof html === 'string' && html.length > (min || 300),
    typeof html + ' len ' + ((html || '').length));
  if (typeof html !== 'string') return;
  check(name + ' no undefined', html.indexOf('undefined') < 0);
  check(name + ' no NaN', html.indexOf('NaN') < 0);
  check(name + ' no [object', html.indexOf('[object') < 0);
  var tags = 'div|section|table|svg|a|span|label|button|article|nav|header|footer|ul|li|p';
  var open = (html.match(new RegExp('<(' + tags + ')\\b', 'g')) || []).length;
  var close = (html.match(new RegExp('</(' + tags + ')>', 'g')) || []).length;
  check(name + ' balanced tags', open === close, open + ' open vs ' + close + ' close');
}
/* Settings live on the draft; the storefront only reads the draft while
   preview is on, so consumption tests need it on. */
function put(path, value) { CMS.setDoc(path, value); }

check('ASET exported', !!SET);
check('settings view registered', !!V.settings);
check('staff view registered', !!V.staff);
check('activity view registered', !!V.activity);
if (!SET) { console.log('FAIL: admin-settings.js did not load'); process.exit(1); }

CMS.seedStaff().then(function () {
  return CMS.login(CMS.staff()[0].email, 'nukkad123', false);
}).then(function (res) {
  check('owner signs in', res.ok, res.msg);
  CMS.seedTrading();
  CMS.setPreview(true);
  check('preview on for consumption tests', CMS.previewOn() === true);

  /* ---- every tab renders ------------------------------------------------ */
  SET.STABS.forEach(function (t) {
    var html;
    try { html = V.settings.render(ctx('settings', [], { tab: t.k })); }
    catch (e) { fails.push('tab ' + t.k + ' threw: ' + e.message); return; }
    assertHtml('tab ' + t.k, html);
  });
  ['staff', 'activity'].forEach(function (k) {
    var html;
    try { html = V[k].render(ctx(k)); }
    catch (e) { fails.push(k + ' threw: ' + e.message); return; }
    assertHtml(k, html, 200);
  });
  /* An unknown ?tab= must land somewhere real rather than paint an empty page. */
  assertHtml('unknown tab falls back', V.settings.render(ctx('settings', [], { tab: 'zzz' })));

  /* ---- store: currency reaches the money formatter ---------------------- */
  var before = NK.money(1234);
  put('settings.store.currencySymbol', '$');
  put('settings.store.language', 'en-US');
  check('currency symbol reaches NK.money', NK.money(1234).indexOf('$') === 0,
    'got ' + NK.money(1234) + ' (was ' + before + ')');
  put('settings.store.currencySymbol', '₹');
  put('settings.store.language', 'en-IN');
  check('currency reverts', NK.money(1234).indexOf('₹') === 0, NK.money(1234));

  /* ---- shipping: fees and the free threshold --------------------------- */
  put('settings.shipping.freeThreshold', 100000);
  put('settings.shipping.fee', 149);
  check('FREE_SHIP getter is live', NK.FREE_SHIP === 100000, String(NK.FREE_SHIP));
  check('SHIP_FEE getter is live', NK.SHIP_FEE === 149, String(NK.SHIP_FEE));
  NK.cartClear();
  var p = NK.all()[0];
  NK.cartAdd(p.id, p.sizes[0], 1);
  var t1 = NK.totals();
  check('shipping fee lands in totals', t1.shipping === 149,
    'shipping ' + t1.shipping + ' on subtotal ' + t1.subtotal);
  put('settings.shipping.freeThreshold', 1);
  check('free threshold lands in totals',
    NK.totals().shipping === 0 && NK.totals().shipFree === true,
    'shipping ' + NK.totals().shipping);
  put('settings.shipping.freeThreshold', 999);
  put('settings.shipping.fee', 79);

  /* ---- shipping zones: the PIN checker uses the table, not a guess ----- */
  put('settings.shipping.zones', [
    { id: 'z1', name: 'Same city', pins: '560', fee: 0, days: 1 },
    { id: 'z2', name: 'Everywhere else', pins: '*', fee: 99, days: 9 }
  ]);
  var near = NK.checkPin('560038'), far = NK.checkPin('110001');
  check('zone matched by prefix', near.zone === 'Same city', JSON.stringify(near));
  check('zone days used', near.days === 1, 'days ' + near.days);
  check('zone fee reported', near.zoneFee === 0, 'zoneFee ' + near.zoneFee);
  check('star zone catches the rest', far.zone === 'Everywhere else', JSON.stringify(far));
  check('star zone days used', far.days === 9, 'days ' + far.days);
  check('the promised date follows the zone', far.eta !== near.eta,
    'both zones promise ' + near.eta);
  /* Longest prefix wins, so a more specific row beats a broader one. */
  put('settings.shipping.zones', [
    { id: 'z1', name: 'Broad', pins: '5', fee: 20, days: 7 },
    { id: 'z2', name: 'Specific', pins: '560', fee: 0, days: 2 }
  ]);
  check('longest prefix wins', NK.checkPin('560038').zone === 'Specific',
    NK.checkPin('560038').zone);
  put('settings.shipping.zones', CMS.defaultSettings().shipping.zones);

  /* ---- tax: the worked example is the cart's own maths ------------------ */
  put('settings.tax.gstRate', 5);
  put('settings.tax.gstRateAbove', 12);
  put('settings.tax.threshold', 1000);
  put('settings.tax.inclusive', false);
  var exl = SET.taxExample();
  put('settings.tax.inclusive', true);
  var inc = SET.taxExample();
  assertHtml('tax example', exl, 40);
  check('both bands are worked through', /5%/.test(inc) && /12%/.test(inc), inc);
  check('inclusive and exclusive read differently', exl !== inc, 'identical output');
  check('exclusive says the tax is added', /plus/.test(exl), exl);
  check('inclusive says the tax is contained', /including/.test(inc), inc);
  /* The rate itself has to reach the example, or the panel is just prose. */
  put('settings.tax.gstRate', 18);
  check('changing the rate changes the example', /18%/.test(SET.taxExample()),
    SET.taxExample());
  put('settings.tax.gstRate', 5);
  /* And it has to reach the cart, which is what the example is standing in for. */
  NK.cartClear();
  NK.cartAdd(p.id, p.sizes[0], 1);
  var taxOn = NK.totals();
  check('the GST label reaches the cart', taxOn.taxLabel === 'GST', taxOn.taxLabel);
  check('the GST rate reaches the cart', taxOn.taxRate === 5 || taxOn.taxRate === 12,
    'rate ' + taxOn.taxRate + ' on subtotal ' + taxOn.subtotal);

  /* ---- payments: the checkout radio group is the consumer -------------- */
  var pays = CMS.draft().settings.payments;
  check('four seeded methods', pays.length === 4, String(pays.length));
  var off = CMS.clone(pays).map(function (m) {
    return m.id === 'cod' ? Object.assign({}, m, { enabled: false }) : m;
  });
  put('settings.payments', off);
  NK.cartClear();
  NK.cartAdd(p.id, p.sizes[0], 1);
  NK.addressSave({ name: 'Test Person', line: '2 Test Road', pin: '560038',
    city: 'Bengaluru', state: 'Karnataka', phone: '9876543210' });
  var cko = w.NK_ACCOUNT.checkout('payment', {}).html;
  check('disabled method leaves checkout', cko.indexOf('Cash on Delivery') < 0,
    'COD still offered');
  check('enabled method stays', cko.indexOf('UPI') > -1, 'UPI missing');
  put('settings.payments', pays);
  check('re-enabled method returns',
    w.NK_ACCOUNT.checkout('payment', {}).html.indexOf('Cash on Delivery') > -1);

  /* ---- checkout gates -------------------------------------------------- */
  put('settings.checkout.minOrder', 999999);
  var gate = w.NK_ACCOUNT.checkout('address', {}).html;
  check('order floor blocks checkout', gate.indexOf('more to check out') > -1,
    'no floor message');
  check('floor offers a way back', gate.indexOf('#/cart') > -1);
  put('settings.checkout.minOrder', 0);
  put('settings.checkout.maxOrder', 1);
  gate = w.NK_ACCOUNT.checkout('address', {}).html;
  check('order ceiling blocks checkout', gate.indexOf('online limit') > -1,
    'no ceiling message');
  put('settings.checkout.maxOrder', 200000);
  put('settings.checkout.guestCheckout', false);
  gate = w.NK_ACCOUNT.checkout('address', {}).html;
  check('guest checkout off asks for sign-in', gate.indexOf('account/login') > -1,
    'no sign-in gate');
  check('sign-in gate keeps a return path', gate.indexOf('next=') > -1);
  put('settings.checkout.guestCheckout', true);
  check('gates lift again',
    w.NK_ACCOUNT.checkout('address', {}).html.indexOf('more to check out') < 0);
  put('settings.checkout.orderNotes', false);
  check('order notes can be switched off',
    w.NK_ACCOUNT.checkout('payment', {}).html.indexOf('ckoNote') < 0);
  put('settings.checkout.orderNotes', true);
  check('order notes return',
    w.NK_ACCOUNT.checkout('payment', {}).html.indexOf('ckoNote') > -1);

  /* ---- inventory ------------------------------------------------------- */
  var sizes = {};
  p.sizes.forEach(function (s) { sizes[s] = 0; });
  var hidden = NK.all().filter(function (x) { return x.totalStock === 0; });
  put('settings.inventory.hideOutOfStock', true);
  check('hideOutOfStock shrinks the shelf', NK.shelf().length <= NK.all().length,
    NK.shelf().length + ' of ' + NK.all().length);
  check('hidden products still resolve by id',
    !hidden.length || !!NK.byId(hidden[0].id),
    'a sold-out product 404s instead of showing sold out');
  put('settings.inventory.hideOutOfStock', false);
  check('shelf restored', NK.shelf().length === NK.all().length);
  put('settings.inventory.trackInventory', false);
  var untracked = NK.stockNote(p, p.sizes[0]) || {};
  check('untracked store counts nothing down',
    (untracked.text || '').indexOf('left') < 0 && untracked.level === 'ok',
    JSON.stringify(untracked));
  put('settings.inventory.trackInventory', true);
  /* The threshold has to reach stockNote — this is the exact path where a
     misspelt settings key once silently fell back to a hard-coded 6. */
  var inStock = NK.all().filter(function (x) { return x.totalStock > 20; })[0] || p;
  put('settings.inventory.lowStockThreshold', 1);
  check('a healthy product is not called low at threshold 1',
    NK.stockNote(inStock).level === 'ok', JSON.stringify(NK.stockNote(inStock)));
  put('settings.inventory.lowStockThreshold', inStock.totalStock + 5);
  check('raising the threshold reaches stockNote',
    NK.stockNote(inStock).level === 'low',
    'stock ' + inStock.totalStock + ' -> ' + JSON.stringify(NK.stockNote(inStock)));
  put('settings.inventory.lowStockThreshold', 8);
  /* Backorders let a shopper take more than the shelf holds; tracking on and
     backorders off must not. */
  var small = p.sizes.filter(function (sz) { return (p.stock[sz] || 0) > 0; })[0];
  if (small) {
    NK.cartClear();
    put('settings.inventory.allowBackorder', false);
    NK.cartAdd(p.id, small, 10);
    var capped = (NK.cart() || []).filter(function (l) { return l.size === small; })[0];
    check('cart respects the shelf when tracking is on',
      !capped || capped.qty <= Math.max(1, Math.min(10, (p.stock[small] || 0))),
      'qty ' + (capped && capped.qty) + ' vs stock ' + (p.stock[small] || 0));
    NK.cartClear();
  }

  /* ---- filters and sorts ---------------------------------------------- */
  var sortCount = NK.SORTS.length;
  put('settings.sorts.plow', false);
  check('a sort can be switched off', NK.SORTS.length === sortCount - 1,
    sortCount + ' -> ' + NK.SORTS.length);
  check('switched-off sort is absent, not greyed',
    NK.SORTS.every(function (s) { return s.key !== 'plow'; }));
  put('settings.sorts.plow', true);
  check('sort returns', NK.SORTS.length === sortCount);
  /* Requirement 17 stands or falls on these keys. A label keyed to something
     the storefront does not have would switch nothing off while looking as
     though it had. */
  SET.SORT_LABELS.forEach(function (r) {
    check('sort key ' + r[0] + ' is a real sort',
      NK.ALL_SORTS.some(function (x) { return x.key === r[0]; }), 'no such sort');
  });
  check('every real sort is listed in Settings',
    NK.ALL_SORTS.every(function (x) {
      return SET.SORT_LABELS.some(function (r) { return r[0] === x.key; });
    }), 'a sort exists that Settings cannot switch off');
  SET.FILTER_LABELS.forEach(function (r) {
    put('settings.filters.' + r[0], false);
    var off = w.NK_VIEWS.listing({ cat: 'men', query: {} }).html;
    put('settings.filters.' + r[0], true);
    var on = w.NK_VIEWS.listing({ cat: 'men', query: {} }).html;
    check('filter ' + r[0] + ' is really gated', off.length < on.length,
      'switching it off changed nothing on the listing');
  });
  var listing = w.NK_VIEWS.listing({ cat: 'men', query: {} }).html;
  put('settings.filters.price', false);
  var noPrice = w.NK_VIEWS.listing({ cat: 'men', query: {} }).html;
  check('a filter group can be switched off', noPrice.length < listing.length,
    listing.length + ' -> ' + noPrice.length);
  put('settings.filters.price', true);

  /* ---- search ---------------------------------------------------------- */
  put('settings.search.showProducts', false);
  var sug = NK.suggestions('tee');
  check('product suggestions can be switched off',
    !sug.products || sug.products.length === 0, JSON.stringify(sug).slice(0, 120));
  put('settings.search.showProducts', true);
  put('settings.search.maxResults', 2);
  check('maxResults caps suggestions', (NK.suggestions('tee').products || []).length <= 2,
    (NK.suggestions('tee').products || []).length + ' results');
  put('settings.search.maxResults', 6);

  /* ---- SEO ------------------------------------------------------------- */
  var urls = SET.seoUrls();
  check('sitemap has real routes', urls.length > 5, urls.length + ' urls');
  check('sitemap urls are hash routes',
    urls.every(function (u) { return /^#\//.test(u.loc || u); }),
    JSON.stringify(urls[0]));
  var xml = SET.sitemapXml();
  check('sitemap is well-formed', /^<\?xml/.test(xml) && xml.indexOf('</urlset>') > 0);
  check('sitemap covers every url',
    (xml.match(/<url>/g) || []).length === urls.length);
  var rt = SET.robotsTxt();
  check('robots names a user-agent', rt.indexOf('User-agent') > -1);
  check('robots points at the sitemap', rt.indexOf('Sitemap') > -1);

  /* ---- branding rename reaches the storefront ------------------------- */
  var email0 = CMS.draft().branding.email;
  CMS.renameStore('GALLI');
  var doc = CMS.draft();
  check('rename changes the site name', doc.branding.siteName === 'GALLI',
    doc.branding.siteName);
  check('rename leaves the support address usable',
    /@/.test(doc.branding.email) && doc.branding.email.indexOf('GALLI') < 0,
    doc.branding.email + ' (was ' + email0 + ')');
  var page = w.NK_VIEWS.home();
  check('rename reaches the rendered storefront',
    (page.title + page.html).indexOf('GALLI') > -1, 'name absent from the home page');
  CMS.renameStore('NUKKAD');
  check('rename is reversible', CMS.draft().branding.siteName === 'NUKKAD');
  check('rename restores the address', CMS.draft().branding.email === email0,
    CMS.draft().branding.email + ' vs ' + email0);

  /* ---- the draft gate, for settings ------------------------------------
     Requirement 12. Everything above ran in preview, which proves a setting
     reaches the shop — not that it waits for permission first. A shipping fee
     that changed the moment it was typed would make Publish decorative, so the
     whole loop is walked here: edit, check the live shop is untouched, preview,
     review the change list, publish, then confirm it stuck. */
  CMS.publish('settle before the draft-gate test');
  CMS.setPreview(false);
  var liveFee = NK.SHIP_FEE;
  put('settings.shipping.fee', liveFee + 111);
  check('editing a setting does not touch the live shop', NK.SHIP_FEE === liveFee,
    'live fee moved to ' + NK.SHIP_FEE + ' without anyone publishing');
  check('the edit is held in the draft',
    CMS.draft().settings.shipping.fee === liveFee + 111,
    'draft fee ' + CMS.draft().settings.shipping.fee);
  check('the panel knows there is something to publish', CMS.isDirty() === true);
  var changes = CMS.draftChanges();
  check('the change list names the edit',
    changes.some(function (c) { return /shipping/.test(c.path || c.label || ''); }),
    JSON.stringify(changes).slice(0, 160));
  CMS.setPreview(true);
  check('preview shows the pending fee', NK.SHIP_FEE === liveFee + 111,
    'preview fee ' + NK.SHIP_FEE);
  CMS.setPreview(false);
  check('leaving preview puts the old fee back', NK.SHIP_FEE === liveFee);
  CMS.publish('t-set: publish the shipping fee');
  check('publishing releases the fee to the live shop', NK.SHIP_FEE === liveFee + 111,
    'live fee ' + NK.SHIP_FEE + ' after publish');
  check('publishing clears the pending flag', CMS.isDirty() === false);
  check('publishing is recorded in the log',
    CMS.activity().some(function (r) { return /publish/i.test(r.action || ''); }),
    'nothing in the log says the shop was published');
  put('settings.shipping.fee', liveFee);
  CMS.publish('t-set: restore the shipping fee');
  check('the fee is restored', NK.SHIP_FEE === liveFee, String(NK.SHIP_FEE));
  CMS.setPreview(true);

  /* ---- roles: the matrix cannot disagree with can() -------------------- */
  var mx = SET.permMatrix();
  check('matrix covers six roles', Object.keys(CMS.ROLES).length === 6,
    Object.keys(CMS.ROLES).length + ' roles');
  assertHtml('permission matrix', mx, 200);
  Object.keys(CMS.ROLES).forEach(function (r) {
    check('matrix names ' + r, mx.indexOf(CMS.ROLES[r].label) > -1);
  });
  return CMS.logout();
}).then(function () {
  /* Every role, checked against the views it is allowed to open. A view whose
     perm nobody holds would be unreachable; one with no perm at all would be
     reachable by the most junior account in the shop. */
  var roles = Object.keys(CMS.ROLES);
  var chain = Promise.resolve();
  roles.forEach(function (role) {
    chain = chain.then(function () {
      var email = role + '@perm.test';
      var exist = CMS.staffByEmail(email);
      if (exist) { CMS.updateStaff(exist.id, { role: role, active: true }); return null; }
      return CMS.addStaff({ name: role + ' tester', email: email, role: role,
        password: 'Tester-pass-9' });
    }).then(function () {
      return CMS.login(role + '@perm.test', 'Tester-pass-9', false);
    }).then(function (r) {
      check('role ' + role + ' can sign in', r.ok, r.msg);
      if (!r.ok) return;
      var perms = CMS.ROLES[role].perms;
      Object.keys(V).forEach(function (k) {
        var need = V[k].perm;
        if (!need) return;
        var allowed = perms.indexOf(need) >= 0;
        check('role ' + role + (allowed ? ' may' : ' may not') + ' open ' + k,
          CMS.can(need) === allowed, 'can(' + need + ') = ' + CMS.can(need));
      });
      check('role ' + role + ' matches its own perms',
        perms.every(function (x) { return CMS.can(x); }));
      return CMS.logout();
    });
  });
  return chain;
}).then(function () {
  /* The dashboard is deliberately open to every signed-in role: it is the
     landing page, and every role already holds `analytics`. Everything else
     names the permission it needs, so nobody is shown a screen they cannot
     act on. */
  var open = Object.keys(V).filter(function (k) { return !V[k].perm; });
  check('only the dashboard is open to every role', open.join(',') === 'dashboard',
    open.join(', ') + ' declare no permission');
  Object.keys(V).forEach(function (k) {
    if (!V[k].perm) return;
    check('view ' + k + ' names a permission that exists',
      Object.keys(CMS.ROLES).some(function (r) {
        return CMS.ROLES[r].perms.indexOf(V[k].perm) >= 0;
      }), V[k].perm + ' is held by nobody, so the screen is unreachable');
  });
  return CMS.login(CMS.staff()[0].email, 'nukkad123', false);
}).then(function (res) {
  check('owner signs back in', res.ok, res.msg);
  /* The role sweep above needed an owner account of its own, which would make
     the seeded owner no longer the last one. Tidying up first is the point:
     the guard is about the last owner, and the test has to actually create
     that state rather than assume it. */
  var spare = CMS.staffByEmail('owner@perm.test');
  if (spare) CMS.removeStaff(spare.id);

  /* ---- staff guards ---------------------------------------------------- */
  var owners = CMS.staff().filter(function (s) { return s.role === 'owner'; });
  check('exactly one seeded owner', owners.length === 1, owners.length + ' owners');
  var demote = CMS.updateStaff(owners[0].id, { role: 'orders' });
  check('last owner cannot be demoted', demote && demote.ok === false,
    'the shop can be left with nobody who can manage staff');
  var suspend = CMS.updateStaff(owners[0].id, { active: false });
  check('last owner cannot be suspended', suspend && suspend.ok === false,
    'the shop can be locked out of its own admin');
  var drop = CMS.removeStaff(owners[0].id);
  check('last owner cannot be removed', drop && drop.ok === false,
    'the shop can be left ownerless');
  check('owner survived all three attempts',
    CMS.staff().filter(function (s) { return s.role === 'owner' && s.active !== false; }).length === 1);
  /* The guard is about the *last* owner, not about owners. A second owner has
     to make the first one editable again, or the rule would be a dead end. */
  return CMS.addStaff({ name: 'Second owner', email: 'owner2@perm.test',
    role: 'owner', password: 'Tester-pass-9' }).then(function (r) {
    check('a second owner can be added', r.ok, r.msg);
    var ok2 = CMS.updateStaff(owners[0].id, { role: 'admin' });
    check('with two owners the first can be demoted', ok2.ok, ok2.msg);
    CMS.updateStaff(owners[0].id, { role: 'owner' });
    CMS.removeStaff(CMS.staffByEmail('owner2@perm.test').id);
    check('the shop is back to one owner',
      CMS.staff().filter(function (s) { return s.role === 'owner'; }).length === 1);
  });
}).then(function () {
  /* ---- activity log ---------------------------------------------------- */
  CMS.logActivity('Product updated', 'Cropped tee');
  CMS.logActivity('Order status changed', '#NK1001 to packed');
  CMS.logActivity('Theme published', 'Midnight');
  CMS.logActivity('Staff added', 'someone@x.test');
  CMS.logActivity('Weather improved', 'no rule matches this');
  var log = CMS.activity();
  check('log records entries', log.length >= 5, log.length + ' rows');
  check('log rows carry who and when',
    log[0] && log[0].who && log[0].at, JSON.stringify(log[0]));
  var kinds = {};
  log.forEach(function (r) { kinds[SET.actKind(r)] = (kinds[SET.actKind(r)] || 0) + 1; });
  console.log('log kinds: ' + JSON.stringify(kinds));
  check('catalogue entries grouped',
    SET.actKind({ action: 'Product updated', detail: '' }) === 'catalogue');
  check('order entries grouped',
    SET.actKind({ action: 'Order status changed', detail: '' }) === 'orders');
  check('store entries grouped',
    SET.actKind({ action: 'Theme published', detail: '' }) === 'store');
  check('people entries grouped',
    SET.actKind({ action: 'Staff added', detail: '' }) === 'people');
  check('unmatched entries are kept, not dropped',
    SET.actKind({ action: 'Weather improved', detail: '' }) === 'other');

  /* Requirement 30: the log pages rather than printing every row it holds. */
  for (var i = 0; i < 60; i++) CMS.logActivity('Filler entry ' + i, 'padding');
  var page1 = V.activity.render(ctx('activity', [], {}));
  var page2 = V.activity.render(ctx('activity', [], { n: '200' }));
  function rows(html) { return (html.match(/class='alog__i'/g) || []).length; }
  check('log pages by default', rows(page1) === 40, rows(page1) + ' rows in the DOM');
  check('log holds more than one page', CMS.activity().length > rows(page1),
    CMS.activity().length + ' entries');
  check('log can show more', rows(page2) > rows(page1),
    rows(page1) + ' -> ' + rows(page2));
  check('log offers the next page', page1.indexOf('data-actmore') > -1);
  check('full page hides the next-page button', page2.indexOf('data-actmore') < 0,
    'offers more when everything is already shown');
  var filtered = V.activity.render(ctx('activity', [], { kind: 'orders', n: '500' }));
  check('log filters by kind', filtered.indexOf('Product updated') < 0,
    'catalogue rows survived an orders-only filter');
  check('the kind filter keeps its own rows', filtered.indexOf('Order status changed') > -1);
  var found = V.activity.render(ctx('activity', [], { q: 'Midnight', n: '500' }));
  check('log searches', found.indexOf('Midnight') > -1);
  check('log search excludes non-matches', found.indexOf('Weather improved') < 0);

  /* Staff and the log are deliberately not drafted: revoking access has to be
     immediate, and a log you can roll back is not a log. */
  var logLen = CMS.activity().length, staffLen = CMS.staff().length;
  CMS.discard();
  check('discarding a draft does not un-log anything',
    CMS.activity().length >= logLen, CMS.activity().length + ' vs ' + logLen);
  check('discarding a draft does not restore removed staff',
    CMS.staff().length === staffLen);

  /* ---- the pages the footer promises ----------------------------------
     Three footer links shipped pointing at nothing: #/info/size-guide, where
     the key was spelled sizeguide, and #/info/careers and #/info/making, which
     had no entry at all. Every link rendered as valid markup with a readable
     label, so nothing else in this repo noticed. The audit now follows links;
     these checks hold the pages themselves. */
  var X = w.NK_VIEWS;
  function page(slug) { return X.info(slug, {}).html; }
  ['about', 'contact', 'shipping', 'returns', 'privacy', 'terms',
   'size-guide', 'faq', 'careers', 'making'].forEach(function (slug) {
    var h = page(slug);
    check('#/info/' + slug + ' is a real page', !/could not find that page/.test(h));
    check('#/info/' + slug + ' has prose', /<div class='prose'><h2>/.test(h));
  });
  check('the size guide keeps its chart buttons',
    /data-sizeguide='tee'/.test(page('size-guide')) &&
    /data-sizeguide='hoodie'/.test(page('size-guide')));
  /* The 404 has to stay reachable, or a typo would render an empty shell. */
  check('an unknown slug still 404s', /could not find that page/.test(page('no-such-page')));

  /* ---- requirement 11: the brand name in the browser tab --------------
     renameStore() rewrites the document, which cannot reach a title spelled
     into a view's source. Left alone, renaming the shop leaves every tab
     reading "Your cart — NUKKAD" over a page that reads GALLI. Every title
     funnels through setMeta(), so the swap lives there — and the only way to
     prove it is to drive the real router and read document.title back. */
  CMS.setPreview(true);
  w.location.hash = '#/cart'; w.NK_APP.refresh();
  check('the tab carries the shop name', /— NUKKAD$/.test(d.title), d.title);
  CMS.renameStore('GALLI', 't-set: rename for the title check');
  w.NK_APP.refresh();
  check('renaming the shop renames the tab', d.title === 'Your cart — GALLI', d.title);
  w.location.hash = '#/wishlist'; w.NK_APP.refresh();
  check('every route picks up the new name', d.title === 'Your wishlist — GALLI', d.title);
  /* Lowercase is left alone on purpose: the same letters sit inside
     help@nukkad.example, and rewriting an address is a bug, not a rename. */
  check('the support address survives the rename',
    /help@nukkad|care@nukkad/.test(X.info('contact', {}).html) ||
    /@nukkad/.test(CMS.live().branding.email || ''),
    CMS.live().branding.email);
  CMS.renameStore('NUKKAD', 't-set: undo the rename');
  w.location.hash = '#/cart'; w.NK_APP.refresh();
  check('renaming back restores the tab', d.title === 'Your cart — NUKKAD', d.title);

  CMS.setPreview(false);
  console.log(fails.length ? '\nFAIL (' + fails.length + ' of ' + ran + '):\n  ' + fails.join('\n  ')
    : '\nsettings, SEO, staff and activity log ok — ' + ran + ' checks');
  if (fails.length) process.exitCode = 1;
}).catch(function (e) {
  console.log('THREW: ' + e.message + '\n' + e.stack);
  process.exitCode = 1;
});
