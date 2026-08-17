/* Exercises the catalogue screens headlessly: the products list and its
   filters, the product editor, categories, collections and inventory — plus
   the guarantee the whole admin rests on, that an edit stays in the draft
   until someone publishes it.
   Run: NK_ADMIN=1 node tools/t-prod.js */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, CMS = w.NK_CMS, NK = w.NK, V = w.AVIEWS, P = w.APROD;

var fails = [];
function check(name, cond, detail) {
  if (!cond) fails.push(name + (detail ? ' — ' + detail : ''));
}
function ctx(route, parts, query) {
  return { route: route, parts: parts || [], query: query || {} };
}

console.log('views registered: ' + Object.keys(V).sort().join(', '));
['products', 'categories', 'collections', 'inventory'].forEach(function (k) {
  check('view ' + k + ' registered', !!V[k], 'missing from w.AVIEWS');
});

/* --- markup sanity, shared by every screen ------------------------------ */
function assertHtml(name, html) {
  check(name + ' returns markup', typeof html === 'string' && html.length > 500,
    typeof html + ' len ' + ((html || '').length));
  if (typeof html !== 'string') return;
  check(name + ' no undefined', html.indexOf('undefined') < 0);
  check(name + ' no NaN', html.indexOf('NaN') < 0);
  check(name + ' no [object', html.indexOf('[object') < 0);
  var open = (html.match(/<(div|section|table|svg|a|span|label|button)\b/g) || []).length;
  var close = (html.match(/<\/(div|section|table|svg|a|span|label|button)>/g) || []).length;
  check(name + ' balanced tags', open === close, open + ' open vs ' + close + ' close');
}

/* --- the products route is two screens behind one key -------------------
   parseHash() resolves #/products/nk-1001 to route 'products' with parts
   ['nk-1001'], so the editor cannot own a route key. If the dispatcher ever
   regresses, every product link in the panel lands back on the list. */
var sample = CMS.adminProducts()[0];
check('catalogue is populated', !!sample && CMS.adminProducts().length > 100,
  CMS.adminProducts().length + ' products');

var listHtml = V.products.render(ctx('products'));
assertHtml('products/list', listHtml);
check('list shows a table', listHtml.indexOf("<table class='tbl'") > -1);

var editHtml = V.products.render(ctx('products', [sample.id]));
assertHtml('products/editor', editHtml);
check('editor renders the product', editHtml.indexOf(w.AUI.esc(sample.name)) > -1,
  'name not in markup');
check('editor is not the list', editHtml.indexOf('data-selall') < 0,
  'the list rendered where the editor was asked for');
check('list is not the editor', listHtml.indexOf('data-save>') < 0);
V.products.unmount();

/* a deleted id must explain itself rather than throw */
var gone = V.products.render(ctx('products', ['nk-does-not-exist']));
check('missing product renders a message', gone.indexOf('not found') > -1);
V.products.unmount();

/* --- filters, sort and paging ------------------------------------------- */
var PAGE = P.PAGE;
var all = CMS.adminProducts();
[{ status: 'draft' }, { stock: 'out' }, { stock: 'low' }, { cat: 'men' },
 { q: 'shirt' }, { sort: 'price-hi' }, { sort: 'stock-lo' }, { page: 2 }
].forEach(function (q) {
  var label = 'list ' + JSON.stringify(q);
  var html;
  try { html = V.products.render(ctx('products', [], q)); }
  catch (e) { fails.push(label + ' threw: ' + e.message); return; }
  assertHtml(label, html);
  V.products.unmount();
});

/* the page really is a slice, not the whole catalogue */
var rowsOnPage = (V.products.render(ctx('products')).match(/<tr data-id=/g) || []).length;
check('list pages its rows', rowsOnPage === Math.min(PAGE, all.length),
  rowsOnPage + ' rows for a page size of ' + PAGE);
V.products.unmount();

/* a filter must actually narrow the set */
var drafts = all.filter(function (p) { return (p.status || 'active') === 'draft'; }).length;
var draftRows = (V.products.render(ctx('products', [], { status: 'draft' })).match(/<tr data-id=/g) || []).length;
check('status filter narrows', draftRows === Math.min(PAGE, drafts),
  draftRows + ' rows vs ' + drafts + ' drafts');
V.products.unmount();
console.log('list: ' + all.length + ' products, ' + rowsOnPage + ' rows/page, ' + drafts + ' drafts');

/* --- an edit lands in the draft and NOT on the storefront ---------------
   This is the Edit → Save draft → Preview → Publish loop in one assertion.
   NK.all() is what a shopper sees; CMS.adminProducts() is the draft. */
var target = CMS.adminProducts().filter(function (p) {
  return (p.status || 'active') === 'active';
})[0];
var wasPrice = target.price;
var newPrice = wasPrice + 777;

CMS.saveProduct(target.id, { price: newPrice }, 'test');
var inDraft = CMS.adminProduct(target.id);
var onShop = NK.all().filter(function (p) { return p.id === target.id; })[0];
check('edit reaches the draft', inDraft.price === newPrice, inDraft.price + ' vs ' + newPrice);
check('edit does NOT reach the storefront before publish',
  onShop && onShop.price === wasPrice, onShop ? onShop.price + ' vs ' + wasPrice : 'product missing from shop');
check('draft is marked dirty', CMS.isDirty() === true);

/* preview shows the draft without publishing it */
CMS.setPreview(true);
var previewed = NK.all().filter(function (p) { return p.id === target.id; })[0];
check('preview shows the draft price', previewed && previewed.price === newPrice,
  previewed ? String(previewed.price) : 'missing');
CMS.setPreview(false);
var backToPublished = NK.all().filter(function (p) { return p.id === target.id; })[0];
check('leaving preview restores the published price', backToPublished.price === wasPrice,
  String(backToPublished.price));

CMS.publish('test publish');
var afterPublish = NK.all().filter(function (p) { return p.id === target.id; })[0];
check('publish pushes the price to the storefront', afterPublish.price === newPrice,
  afterPublish.price + ' vs ' + newPrice);
check('publish clears the dirty flag', CMS.isDirty() === false);
console.log('draft/publish: ' + wasPrice + ' → draft ' + newPrice +
  ', shop held at ' + wasPrice + ' until publish');

/* --- stock writes carry a reason and an author -------------------------- */
var before = CMS.stockLog().length;
var sizes = Object.keys(target.stock || {});
check('sample product has sizes', sizes.length > 0);
if (sizes.length) {
  var size = sizes[0];
  var had = Number(target.stock[size]) || 0;
  CMS.setStock(target.id, size, had + 5, 'Counted on the inventory screen');
  var log = CMS.stockLog();
  check('stock write is logged', log.length === before + 1, log.length + ' vs ' + (before + 1));
  var m = log[0];
  check('log names the product', m.productId === target.id);
  check('log records the size', m.size === size);
  check('log records the delta', m.delta === 5, String(m.delta));
  check('log carries a reason', !!m.reason && m.reason.indexOf('inventory screen') > -1, m.reason);
  check('log carries an author', !!m.who, String(m.who));
  check('stock reaches the draft', (CMS.adminProduct(target.id).stock || {})[size] === had + 5);
  console.log('stock: ' + m.productName + ' ' + size + ' ' + m.from + ' → ' + m.to +
    ' (' + m.reason + ', by ' + m.who + ')');
}

/* --- inventory: the dashboard links here with ?filter=low and ?filter=out */
['all', 'low', 'out', 'size', 'color', 'history'].forEach(function (k) {
  var html;
  try { html = V.inventory.render(ctx('inventory', [], { filter: k })); }
  catch (e) { fails.push('inventory/' + k + ' threw: ' + e.message); return; }
  assertHtml('inventory/' + k, html);
  check('inventory/' + k + ' marks its tab', html.indexOf("data-iv-tab='" + k + "' class='is-on'") > -1,
    'active tab not painted');
});
/* an unknown filter falls back rather than rendering an empty screen */
assertHtml('inventory/bogus', V.inventory.render(ctx('inventory', [], { filter: 'nonsense' })));

function invRows(filter) {
  return (V.inventory.render(ctx('inventory', [], { filter: filter })).match(/<tr data-irow=/g) || []).length;
}
var handLow = 0, handOut = 0;
CMS.adminProducts().forEach(function (p) {
  if ((p.status || 'active') === 'archived') return;
  var st = P.stockState(p);
  if (st.key === 'low') handLow++;
  if (st.key === 'out') handOut++;
});
check('?filter=low matches a hand count', invRows('low') === Math.min(PAGE, handLow),
  invRows('low') + ' rows vs ' + handLow + ' low');
check('?filter=out matches a hand count', invRows('out') === Math.min(PAGE, handOut),
  invRows('out') + ' rows vs ' + handOut + ' out');
check('history lists the movement', V.inventory.render(ctx('inventory', [], { filter: 'history' }))
  .indexOf('inventory screen') > -1);
console.log('inventory: ' + handLow + ' low, ' + handOut + ' out of stock');

/* --- categories and collections edit the same arrays the shop reads ----- */
assertHtml('categories', V.categories.render(ctx('categories')));
var catList = CMS.getDoc('categories', []);
check('categories come from the draft document', catList.length > 0, catList.length + ' categories');
var firstCat = catList[0];
var catWas = firstCat.name;
check('category edit writes back',
  P.saveCatMeta(firstCat.slug, { name: catWas + ' (edited)' }) === true);
check('category edit is readable',
  CMS.getDoc('categories', [])[0].name === catWas + ' (edited)',
  CMS.getDoc('categories', [])[0].name);
P.saveCatMeta(firstCat.slug, { name: catWas });

assertHtml('collections', V.collections.render(ctx('collections')));
var colls = CMS.getDoc('collections', []);
check('collections come from the draft document', colls.length > 0, colls.length + ' collections');
/* every seeded rule must be one this screen knows how to evaluate, or the
   collection silently falls back to hand-picked and shows nothing */
colls.forEach(function (c) {
  check('collection rule "' + c.rule + '" is known', !!P.RULES[c.rule], c.name);
});
var autoNew = colls.filter(function (c) { return c.rule === 'auto-new'; })[0];
if (autoNew) {
  var members = P.membersOf(autoNew);
  check('automatic collection resolves members', members.length > 0, members.length + ' members');
  check('automatic collection holds only active products',
    members.every(function (p) { return (p.status || 'active') === 'active'; }));
}
console.log('taxonomy: ' + catList.length + ' categories, ' + colls.length + ' collections');

/* --- permission gating --------------------------------------------------
   A role without a permission must not be offered the door at all. */
var GATED = { products: /href='#\/products/, inventory: /href='#\/inventory/ };
Object.keys(CMS.ROLES).forEach(function (role) {
  var real = CMS.can, perms = CMS.ROLES[role].perms;
  CMS.can = function (p) { return perms.indexOf(p) > -1; };
  try {
    ['products', 'categories', 'collections', 'inventory'].forEach(function (name) {
      var v = V[name];
      if (!v) return;
      check('role ' + role + ' can state ' + name + ' perm', typeof v.perm === 'string');
      if (perms.indexOf(v.perm) < 0) return;      /* the shell blocks it upstream */
      var html = v.render(ctx(name));
      Object.keys(GATED).forEach(function (perm) {
        if (perms.indexOf(perm) > -1) return;
        check('role ' + role + '/' + name + ' offers no ' + perm + ' link', !GATED[perm].test(html));
      });
      if (v.unmount) v.unmount();
    });
  } catch (e) { fails.push('role ' + role + ' threw: ' + e.message); }
  CMS.can = real;
});
console.log('permission gating checked for: ' + Object.keys(CMS.ROLES).join(', '));

/* --- the empty store must not produce a broken screen ------------------- */
w.localStorage.clear();
w.sessionStorage.clear();
['products', 'categories', 'collections', 'inventory'].forEach(function (name) {
  try {
    var html = V[name].render(ctx(name));
    check('empty store: ' + name + ' renders', html.length > 300 && html.indexOf('NaN') < 0,
      'len ' + html.length);
    if (V[name].unmount) V[name].unmount();
  } catch (e) { fails.push('empty store ' + name + ' threw: ' + e.message); }
});

console.log(fails.length ? '\nFAIL (' + fails.length + '):\n  ' + fails.join('\n  ')
  : '\nall catalogue checks passed');
process.exit(fails.length ? 1 : 0);
