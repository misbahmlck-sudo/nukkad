/* Static audit of the rendered markup: invented CSS classes, dead action
   hooks, missing alt text, unnamed controls, tag balance.
   Run: node tools/audit.js                                              */
'use strict';
var H = require('./harness.js');
var fs = require('fs'), path = require('path');
var win = H.win, NK = win.NK, X = win.NK_VIEWS || {}, A = win.NK_ACCOUNT || {};
var ROOT = path.join(__dirname, '..');

var problems = 0;
function head(t) { console.log('\n=== ' + t + ' ' + '='.repeat(Math.max(0, 58 - t.length))); }
function bad(msg) { problems++; console.log('  x ' + msg); }
function good(msg) { console.log('  . ' + msg); }

/* ---------- 1. build a corpus of every screen ---------------------------- */
var docs = [];
function grab(label, fn) {
  try {
    var o = fn();
    var h = (o && typeof o === 'object') ? (o.html || '') : (o || '');
    if (h) docs.push({ label: label, html: h });
  } catch (e) { bad('render ' + label + ': ' + e.message); }
}

/* logged in, with stock in the bag, so conditional branches render too */
var p1 = NK.all()[3], p2 = NK.all()[9];
NK.cartAdd(p1.id, NK.firstAvailableSize(p1), p1.colors[0].key, 2);
NK.cartAdd(p2.id, NK.firstAvailableSize(p2), p2.colors[0].key, 1);
NK.saveForLater(NK.lineKey(p2.id, NK.firstAvailableSize(p2), p2.colors[0].key));
NK.cartAdd(p2.id, NK.firstAvailableSize(p2), p2.colors[0].key, 1);
NK.wishToggle(NK.all()[5].id); NK.wishToggle(NK.all()[6].id);
NK.compareToggle(p1.id); NK.compareToggle(p2.id);
NK.markSeen(p1.id); NK.markSeen(p2.id);
NK.pushSearch('oversized tee');
NK.applyCoupon(NK.COUPONS[0].code);
NK.loginDemo();
var addr = NK.addressSave({ name: 'Aarav Mehta', phone: '9876543210', line1: '12 Gali No 4',
  area: 'Model Town', city: 'Ludhiana', state: 'Punjab', pin: '141002', type: 'Home', isDefault: true });
NK.setCheckoutAddress(addr.id);

grab('home', function () { return X.home({ query: {} }); });
grab('listing', function () { return X.listing({ cat: 'men', query: {} }); });
grab('listing-filtered', function () {
  return X.listing({ cat: 'women', query: { sizes: 'M', colors: 'Black', sort: 'plow', page: '2' } });
});
grab('listing-empty', function () {
  return X.listing({ cat: 'men', query: { sizes: 'XS', colors: 'Yellow', price: '0,1', rating: '5' } });
});
grab('offers', function () { return X.offers({ query: {} }); });
grab('search', function () { return X.search({ query: { q: 'hoodie' } }); });
grab('search-empty', function () { return X.search({ query: {} }); });
grab('search-miss', function () { return X.search({ query: { q: 'zzqqxx' } }); });
grab('product', function () { return X.product(p1.id, {}); });
grab('product-404', function () { return X.product('nope', {}); });
grab('cart', function () { return X.cart({ query: {} }); });
grab('wishlist', function () { return X.wishlist({ query: {} }); });
grab('compare', function () { return X.compare({ query: {} }); });
grab('info', function () { return X.info('shipping', {}); });
grab('login', function () { return A.login({ query: {} }); });
grab('register', function () { return A.register({ query: {} }); });
grab('forgot', function () { return A.forgot({ query: {} }); });
grab('profile', function () { return A.profile({ query: {} }); });
grab('addresses', function () { return A.addresses({ query: {} }); });
grab('settings', function () { return A.settings({ query: {} }); });
grab('cko-address', function () { return A.checkout('address', {}); });
grab('cko-delivery', function () { return A.checkout('delivery', {}); });
grab('cko-payment', function () { return A.checkout('payment', {}); });

var ord = NK.placeOrder({ payment: 'card', detail: 'Card ending 1111',
  address: NK.defaultAddress(), shipping: NK.shipOptions('141002')[1] });
if (ord.ok) {
  grab('cko-done', function () { return A.checkout('done', { id: ord.order.id }); });
  grab('orders', function () { return A.orders({ query: {} }); });
  grab('order-detail', function () { return A.orderDetail(ord.order.id, {}); });
  grab('track', function () { return A.track(ord.order.id, {}); });
  NK.cancelOrder(ord.order.id);
  grab('order-cancelled', function () { return A.orderDetail(ord.order.id, {}); });
  grab('track-cancelled', function () { return A.track(ord.order.id, {}); });
}
grab('orders-empty', function () { NK.logout(); NK.loginDemo(); return A.orders({ query: {} }); });
grab('track-form', function () { return A.track('', {}); });

var shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
docs.push({ label: 'index.html', html: shell });
var ALL = docs.map(function (d) { return d.html; }).join('\n');
head('corpus');
good(docs.length + ' screens, ' + (ALL.length / 1024).toFixed(0) + ' KB of markup');

/* ---------- 2. classes used in markup but absent from the stylesheet ------ */
var css = fs.readFileSync(path.join(ROOT, 'assets/css/styles.css'), 'utf8');
var cssNoStr = css.replace(/\/\*[\s\S]*?\*\//g, '');
var defined = {};
cssNoStr.replace(/(^|[}])([^{}]+)\{/g, function (m, _b, sel) {
  sel.replace(/\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g, function (mm, c) { defined[c] = 1; return mm; });
  return m;
});

var used = {};
ALL.replace(/class\s*=\s*(['"])([\s\S]*?)\1/g, function (m, _q, list) {
  list.split(/\s+/).forEach(function (c) { if (c) (used[c] = used[c] || 0, used[c]++); });
  return m;
});
/* classes the JS toggles at runtime rather than printing into markup */
var jsAdded = {};
['ui.js', 'app.js', 'views.js', 'account.js'].forEach(function (f) {
  var src = fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8');
  src.replace(/classList\.(?:add|remove|toggle)\(\s*(['"])([^'"]+)\1/g, function (m, _q, c) {
    c.split(/\s+/).forEach(function (x) { if (x) jsAdded[x] = 1; });
    return m;
  });
  /* a node built in code gets its classes by assignment, not by markup:
     sheet.className = 'fsheet'; — invisible to both the corpus and the
     class="..." scan below, so the rule would read as dead */
  src.replace(/\.className\s*=\s*(['"])([A-Za-z0-9_\- ]*)\1/g, function (m, _q, c) {
    c.split(/\s+/).forEach(function (x) { if (x) jsAdded[x] = 1; });
    return m;
  });
});

/* Sheets, modals, toasts and drawers are built imperatively on first open, so a
   corpus of rendered views cannot see them. Scanning the source for class="..."
   literals catches the panels that would otherwise ship completely unstyled.
   A class attribute is usually cut in half by concatenation —
     "<div class='fgrp" + (open ? ' is-open' : '') + "'>"
   so pattern A reads the run of class-legal characters straight after the quote
   and pattern B recovers the conditional halves. */
var srcUsed = {};
function note(f, c) { (srcUsed[c] = srcUsed[c] || {}, srcUsed[c][f] = 1); }
var definedList = Object.keys(defined);

['ui.js', 'app.js', 'views.js', 'account.js', 'imagery.js'].forEach(function (f) {
  var src = fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8');

  /* A: the literal head of a class attribute. A capture ending in - or _ was cut
     mid-name by a concatenated modifier ("st--" + o.status), so it stands in for
     the whole family rather than for a class of its own. */
  src.replace(/class\s*=\s*\\?['"]([A-Za-z0-9_\- ]*)/g, function (m, list) {
    list.trim().split(/\s+/).forEach(function (c) {
      if (!c) return;
      if (/[-_]$/.test(c)) definedList.forEach(function (d) { if (d.indexOf(c) === 0) note(f, d); });
      else note(f, c);
    });
    return m;
  });

  /* B: a quoted string of nothing but a leading space and words is *probably* a
     conditional class append (' card--out'), but it is just as likely to be prose
     (' still in transit'). Only names the stylesheet already declares are taken,
     which keeps this pass to its one job: not calling a live rule dead. */
  src.replace(/(['"]) ((?:[A-Za-z][A-Za-z0-9_-]*)(?: [A-Za-z][A-Za-z0-9_-]*)*)\1/g, function (m, _q, list) {
    list.trim().split(/\s+/).forEach(function (c) { if (defined[c]) note(f, c); });
    return m;
  });
});

head('classes in markup with no CSS rule');
var orphans = Object.keys(used).filter(function (c) { return !defined[c]; }).sort();
if (!orphans.length) good('every class in the rendered markup has a rule');
else orphans.forEach(function (c) {
  var where = docs.filter(function (d) {
    return new RegExp('class\\s*=\\s*[\'"][^\'"]*\\b' + c.replace(/[-]/g, '\\-') + '\\b').test(d.html);
  }).map(function (d) { return d.label; }).slice(0, 3).join(', ');
  bad('.' + c + '  (x' + used[c] + ' in ' + where + ')');
});

head('CSS rules never used in markup');
var unusedCss = Object.keys(defined).filter(function (c) {
  return !used[c] && !jsAdded[c] && !srcUsed[c] && !/^(is-|has-|no-|nk-)/.test(c);
}).sort();
good(unusedCss.length ? unusedCss.length + ' unreferenced: ' + unusedCss.join(' ') : 'none');

head('runtime-only markup with no CSS rule');
var srcOrphans = Object.keys(srcUsed).filter(function (c) {
  return !defined[c] && !used[c] && !/^(is-|has-|no-|nk-)/.test(c);
}).sort();
if (!srcOrphans.length) good('every class printed by the scripts has a rule');
else srcOrphans.forEach(function (c) {
  bad('.' + c + '  (in ' + Object.keys(srcUsed[c]).join(', ') + ')');
});

module.exports = { docs: docs, ALL: ALL, ROOT: ROOT, bad: bad, good: good, head: head,
  count: function () { return problems; } };
/* ---------- 3. action hooks that nothing listens for --------------------- */
/* The brief is explicit that no button may be decorative. Every data-* hook and
   every id the markup carries is a promise that some script reacts to it; this
   compares the promises against the selectors and lookups the scripts actually
   make. It is the check that would have caught the drawer accordions, whose
   buttons were wired with a missing selector and so did nothing at all. */
var JS = {};
['ui.js', 'app.js', 'views.js', 'account.js', 'imagery.js', 'store.js', 'cms.js'].forEach(function (f) {
  JS[f] = fs.readFileSync(path.join(ROOT, 'assets/js', f), 'utf8');
});
var JSALL = Object.keys(JS).map(function (f) { return JS[f]; }).join('\n');

/* data-foo="x" -> foo. Skip the ARIA/HTML natives and the ones read as data. */
var hooks = {};
ALL.replace(/\sdata-([a-z][a-z0-9-]*)\s*=/g, function (m, name) {
  hooks[name] = (hooks[name] || 0) + 1; return m;
});
head('action hooks with no listener');
var deadHooks = Object.keys(hooks).sort().filter(function (h) {
  /* a hook counts as live if any script selects it, reads it, or switches on it */
  return !new RegExp('data-' + h + '\\b').test(JSALL) &&
         !new RegExp('dataset\\.' + h.replace(/-([a-z])/g, function (_m, c) { return c.toUpperCase(); }) + '\\b').test(JSALL);
});
if (!deadHooks.length) good(Object.keys(hooks).length + ' data-* hooks, all referenced by a script');
else deadHooks.forEach(function (h) { bad('data-' + h + '  (x' + hooks[h] + ' in markup, no script reads it)'); });

/* ids are the other half: the scripts reach for them with qs('#x')
   Ids inside a data: URI belong to that image's own document, not to the page,
   so a hundred cards can each carry a gradient called bg without clashing. */
function stripData(h) { return h.replace(/data:image\/svg\+xml,[^'"]*/g, 'data:svg'); }
var ids = {};
stripData(ALL).replace(/\sid\s*=\s*(['"])([^'"]+)\1/g, function (m, _q, v) { ids[v] = (ids[v] || 0) + 1; return m; });
head('duplicate ids');
/* one id may legitimately repeat across screens — only a clash inside a single
   document is a defect, so re-count per view rather than over the corpus */
var realDupes = [];
Object.keys(ids).forEach(function (i) {
  docs.forEach(function (d) {
    var n = (stripData(d.html).match(new RegExp("\\sid\\s*=\\s*['\"]" + i.replace(/[-[\]{}()*+?.\\^$|]/g, '\\$&') + "['\"]", 'g')) || []).length;
    if (n > 1) realDupes.push('#' + i + '  (' + d.label + ' x' + n + ')');
  });
});
if (!realDupes.length) good(Object.keys(ids).length + ' ids, none repeated within a screen');
else realDupes.slice(0, 14).forEach(bad);

/* ---------- 4. attributes broken by their own contents ------------------- */
/* Every attribute the scripts write is single-quoted, so an apostrophe reaching
   a value closes it early and the remainder is reparsed as attributes. A sound
   value is followed by whitespace, > or />; anything else means the quote landed
   in the wrong place. Double-quoted attributes are exempt — an apostrophe is
   ordinary text in those, which is how index.html carries its SVG favicon. */
head('attribute values that break their own quoting');
var attrBad = [];
docs.forEach(function (d) {
  var re = /\s([a-zA-Z][a-zA-Z0-9-]*)='([^']*)'([^\s>\/])/g, m;
  var html = d.html.replace(/\s[a-zA-Z][a-zA-Z0-9-]*\s*=\s*"[^"]*"/g, ' ');
  while ((m = re.exec(html)) && attrBad.length < 12) {
    attrBad.push(m[1] + "='" + m[2].slice(0, 46) + "' -> stray " + JSON.stringify(m[3]) + '  (' + d.label + ')');
  }
});
if (!attrBad.length) good('every single-quoted attribute closes cleanly');
else attrBad.forEach(bad);

/* ---------- 6. the admin panel ------------------------------------------
   The panel is a second application over the same data layer, with its own
   stylesheet and its own scripts, so it needs the same two guarantees the
   storefront gets: a class the scripts print must have a rule in admin.css,
   and a data-* hook a screen paints must be read by some listener. Without
   this the panel fails quietly — an unstyled table still renders, and a dead
   button still looks like a button. */
head('admin: classes printed with no rule in admin.css');

var ADM_JS = ['admin-ui.js', 'admin-shell.js', 'admin-dash.js', 'admin-products.js',
              'admin-orders.js', 'admin-theme.js', 'admin-settings.js', 'admin-app.js'];
var admSrc = {};
ADM_JS.forEach(function (f) {
  var fp = path.join(ROOT, 'assets/js', f);
  if (fs.existsSync(fp)) admSrc[f] = fs.readFileSync(fp, 'utf8');
});
var ADMALL = Object.keys(admSrc).map(function (f) { return admSrc[f]; }).join('\n');

/* admin.css plus styles.css: the panel reuses storefront utilities on purpose,
   and the admin shell markup lives in admin/index.html. */
var admCss = fs.readFileSync(path.join(ROOT, 'assets/css/admin.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
var admDefined = {};
(admCss + '\n' + cssNoStr).replace(/\.(-?[A-Za-z_][\w-]*)/g, function (m, c) {
  admDefined[c] = 1; return m;
});
/* classes toggled at runtime rather than printed */
ADMALL.replace(/classList\.(?:add|remove|toggle)\(\s*(['"])([^'"]+)\1/g, function (m, _q, c) {
  c.split(/\s+/).forEach(function (x) { if (x) admDefined[x] = admDefined[x] || 'js'; });
  return m;
});
var admShell = fs.readFileSync(path.join(ROOT, 'admin/index.html'), 'utf8');

var admUsed = {};
function admNote(f, c) { (admUsed[c] = admUsed[c] || {}, admUsed[c][f] = 1); }
Object.keys(admSrc).concat(['admin/index.html']).forEach(function (f) {
  var src = f === 'admin/index.html' ? admShell : admSrc[f];
  /* class='a b c' and class="a b c", including the literal head of a
     concatenated value — a capture ending in - or _ was cut mid-name by a
     modifier expression, so it stands in for the whole family. */
  src.replace(/class\s*=\s*(?:\\?['"])([A-Za-z0-9 _-]+)/g, function (m, list) {
    list.split(/\s+/).forEach(function (c) {
      if (!c || /[-_]$/.test(c)) return;
      admNote(f, c);
    });
    return m;
  });
});

var admOrphans = Object.keys(admUsed).filter(function (c) {
  return !admDefined[c] && !/^(is|has|no)-/.test(c);
}).sort();
if (!admOrphans.length) good('every class the panel prints has a rule');
else admOrphans.forEach(function (c) {
  bad("." + c + "  printed by " + Object.keys(admUsed[c]).join(', ') + " — no rule");
});

head('admin: action hooks with no listener');
var admHooks = {};
var SKIP = /^(id|for|href|src|value|name|type|role|title|label|hidden|open|selected|checked|disabled|placeholder|colspan|rowspan|min|max|step|rows|cols|autocomplete|inputmode|maxlength|pattern|accept|multiple|target|rel|width|height|viewbox|fill|stroke|d|points|cx|cy|r|x|y|x1|x2|y1|y2|transform|style|class|tabindex|contenteditable|draggable|list|form|method|action|loading|decoding|sizes|srcset|alt|dir|lang|spellcheck)$/i;
(ADMALL + '\n' + admShell).replace(/\bdata-([a-z][a-z0-9-]*)\s*=/gi, function (m, h) {
  if (!SKIP.test(h)) admHooks[h] = (admHooks[h] || 0) + 1;
  return m;
});
/* data-ann is a container attribute the handlers reach through
   data-editann / data-mvann / data-delann — it is read only as the parent
   row, never by its own name. */
/* Container attributes: the row itself is only a handle for locating a record
   — every action on it lives on a child button (data-annedit, data-banup,
   data-navedit, data-tcust...). Reading the container would be the bug. */
var ADM_STRUCTURAL = {
  'data-ann': 1, 'data-annr': 1, 'data-banrow': 1, 'data-navrow': 1, 'data-thm': 1
};
var admDead = Object.keys(admHooks).sort().filter(function (h) {
  if (ADM_STRUCTURAL['data-' + h]) return false;
  /* a hook counts as wired if a selector, an attribute read or a dataset read
     mentions it anywhere in the panel's scripts */
  var camel = h.replace(/-([a-z])/g, function (_m, c) { return c.toUpperCase(); });
  return ADMALL.indexOf('data-' + h + ']') < 0 &&
         /* a selector built by concatenation: "[data-irow='" + id + "']" */
         ADMALL.indexOf('[data-' + h + '=') < 0 &&
         ADMALL.indexOf("'data-" + h + "'") < 0 &&
         ADMALL.indexOf('"data-' + h + '"') < 0 &&
         ADMALL.indexOf('.' + camel) < 0;
});
if (!admDead.length) good(Object.keys(admHooks).length + ' data-* hooks, all read by a script');
else admDead.forEach(function (h) { bad('data-' + h + ' is painted but never read'); });

head('admin: scripts referenced by admin/index.html');
var missingScript = [];
admShell.replace(/<script[^>]+src\s*=\s*["']([^"']+)["']/g, function (m, src) {
  var fp = path.join(ROOT, 'admin', src);
  if (!fs.existsSync(fp)) missingScript.push(src);
  return m;
});
if (!missingScript.length) good('every <script src> resolves to a file on disk');
else missingScript.forEach(function (s) { bad(s + ' is loaded but does not exist'); });

/* ==========================================================================
   RESPONSIVE

   Requirements 22 and 28 ask for a panel that works on a phone rather than a
   shrunken desktop, so the checks below are about the two ways a layout
   actually breaks on a narrow screen: something wider than the viewport that
   nothing lets you scroll, and a tap target too small to hit.

   360px is the floor — narrower than an iPhone SE — and 44px is the tap size
   both platforms' guidelines settle on.
   ========================================================================== */
head('responsive: fixed widths that cannot fit a 360px screen');

var VIEWPORT = 360;
/* A rule inside a min-width media query is describing a wider screen and is
   irrelevant here; one inside max-width is the narrow-screen answer itself. */
function blocks(css, label) {
  var out = [], depth = 0, i = 0, guard = '';
  var re = /@media([^{]*)\{|([^{}]+)\{([^{}]*)\}|\}/g, m;
  while ((m = re.exec(css))) {
    if (m[1] !== undefined) { depth++; guard = m[1]; }
    else if (m[2] !== undefined) out.push({ sel: m[2].trim(), body: m[3], guard: depth ? guard : '', file: label });
    else if (depth) { depth--; guard = ''; }
  }
  return out;
}
var scrollers = /overflow(?:-x)?\s*:\s*(auto|scroll)/;
/* Anything inside one of these is allowed to be wider than the screen: the
   wrapper is what you scroll. .tw is the admin table scroller. */
var SCROLL_PARENTS = [];
function collectScrollers(rules) {
  rules.forEach(function (r) {
    if (scrollers.test(r.body)) {
      r.sel.split(',').forEach(function (sl) {
        var last = sl.trim().split(/[\s>+~]+/).pop();
        var cls = (last.match(/\.[-\w]+/g) || []).pop();
        if (cls) SCROLL_PARENTS.push(cls.slice(1));
      });
    }
  });
}
var adminRules = blocks(admCss, 'admin.css');
var shopRules = blocks(fs.readFileSync(path.join(ROOT, 'assets/css/styles.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ''), 'styles.css');
collectScrollers(adminRules); collectScrollers(shopRules);

var wide = [];
adminRules.concat(shopRules).forEach(function (r) {
  if (/min-width\s*:/.test(r.guard)) return;
  var m = /(?:^|[;{\s])(?:min-)?width\s*:\s*(\d+(?:\.\d+)?)px/.exec(r.body);
  if (!m) return;
  var px = parseFloat(m[1]);
  if (px <= VIEWPORT) return;
  /* A narrow-screen override for the same selector is the fix, so look for one. */
  var covered = adminRules.concat(shopRules).some(function (o) {
    return o.sel === r.sel && /max-width\s*:\s*(\d+)px/.test(o.guard) &&
      /(?:min-)?width\s*:/.test(o.body) && o !== r;
  });
  if (covered) return;
  /* Or a scrollable ancestor, which is how the wide tables are handled. */
  var inScroller = SCROLL_PARENTS.some(function (c) {
    return r.sel.indexOf('.' + c) > -1 && r.sel.indexOf('.' + c) < r.sel.lastIndexOf('.');
  });
  if (inScroller) return;
  wide.push(r.file + '  ' + r.sel + '  ' + m[0].trim() + (r.guard ? '  @media' + r.guard.trim() : ''));
});
if (!wide.length) good('nothing is pinned wider than a 360px viewport without a way out');
else wide.forEach(function (x) { bad(x); });

head('responsive: admin tap targets below 44px');

/* Only the controls the panel actually prints, and only the ones a finger has
   to hit: a decorative span being 20px tall is not a usability problem. */
/* Written as complete selectors rather than bare class names. An earlier
   version stored names and prefixed a dot, which quietly never matched the
   two-part entries — the check looked green because it was measuring nothing. */
var TAPPY = ['.abtn', '.abtn--sm', '.ad__ic', '.sw--bare', '.chip2', '.chip2 button',
             '.ad__nav .ad__parent', '.amodal__x', '.tabs button'];
/* An × inside an already-enlarged chip is a nested control, where WCAG 2.5.8
   asks for 24px rather than 44. */
var NESTED = { '.chip2 button': 24 };
/* Only controls the panel actually prints: a rule for a class no markup uses
   is dead, and dead rules were reporting problems no screen could reach. */
TAPPY = TAPPY.filter(function (sel) {
  var cls = (sel.match(/\.[-\w]+/g) || []).map(function (c) { return c.slice(1); });
  return cls.every(function (c) { return !!admUsed[c]; });
});
var small = [], sized = {};
adminRules.concat(shopRules).forEach(function (r) {
  /* The touch block is the answer being checked, not part of the question. */
  if (/pointer:\s*coarse/.test(r.guard)) return;
  var h = /(?:^|[;{\s])(?:min-)?height\s*:\s*(\d+(?:\.\d+)?)px/.exec(r.body);
  if (!h) return;
  TAPPY.forEach(function (sel) {
    if (r.sel.split(',').some(function (sl) {
      return sl.trim() === sel || sl.trim().indexOf(sel + ':') === 0;
    })) sized[sel] = Math.max(sized[sel] || 0, parseFloat(h[1]));
  });
});
/* A control may be under 44px on a desktop — that is a design choice for a
   cursor. What it may not be is under 44px on a finger, so anything cramped
   has to be enlarged in the coarse-pointer block. */
var coarse = /@media\s*\(hover:\s*none\)[^{]*\{([\s\S]*?)\n\}/.exec(admCss);
var coarseBody = coarse ? coarse[1] : '';
Object.keys(sized).forEach(function (t) {
  var floor = NESTED[t] || 44;
  if (sized[t] >= floor) return;
  var m2 = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
    '[^{]*\\{[^}]*(?:min-)?height\\s*:\\s*(\\d+)px').exec(coarseBody);
  var lifted = m2 && parseFloat(m2[1]) >= floor;
  if (!lifted) {
    small.push(t + ' is ' + sized[t] + 'px' +
      (m2 ? ', only ' + m2[1] + 'px on touch' : ' and is not enlarged for touch') +
      ' — needs ' + floor + 'px');
  }
});
if (!Object.keys(sized).length) bad('measured nothing — the class list is stale');
else if (!small.length) {
  good('cursor sizes ' + Object.keys(sized).map(function (t) {
    return t + ' ' + sized[t] + 'px';
  }).join(', ') + ' — each lifted to its floor (44px, 24px if nested) ' +
    'under (pointer:coarse)');
} else small.forEach(function (x) { bad(x); });

head('responsive: mobile plumbing');

var vp = /<meta[^>]+name=['"]viewport['"][^>]+>/.exec(admShell);
if (vp && /width=device-width/.test(vp[0])) good('admin declares a device-width viewport');
else bad('admin/index.html has no device-width viewport meta');

if (/@media[^{]*max-width/.test(admCss)) {
  var qs = (admCss.match(/@media[^{]*max-width\s*:\s*(\d+)px/g) || [])
    .map(function (m) { return /(\d+)px/.exec(m)[1]; });
  var uniq = qs.filter(function (v, i) { return qs.indexOf(v) === i; }).sort(function (a, b) { return b - a; });
  good('admin narrow-screen breakpoints: ' + uniq.join('px, ') + 'px  (' + qs.length + ' blocks)');
} else bad('admin.css has no narrow-screen media queries at all');

/* Requirement 28 asks for a mobile preview inside the customizer, and the
   sidebar has to be reachable on a phone. Both are markup, so check for them. */
var burger = /id=["']adBurger["']/.test(admShell);
var burgerWired = /adBurger/.test(ADMALL);
if (burger && burgerWired) good('sidebar has a mobile toggle, and a script listens to it');
else if (burger) bad('#adBurger exists but no script reads it — a button that does nothing');
else bad('no mobile sidebar toggle — the nav is unreachable on a phone');

/* Requirement 28: the customizer previews at a real phone width, so the widths
   are read out of the source rather than assumed. */
var dev = /var DEVICES = \{([^}]*)\}/.exec(ADMALL);
if (!dev) bad('no mobile preview in the customizer (requirement 28)');
else {
  var widths = {};
  dev[1].replace(/(\w+)\s*:\s*(\d+)/g, function (m, k, v) { widths[k] = +v; return m; });
  var phone = Object.keys(widths).filter(function (k) {
    return widths[k] > 0 && widths[k] <= 480;
  });
  if (phone.length && /data-tcdev/.test(ADMALL)) {
    good('customizer previews at ' + Object.keys(widths).map(function (k) {
      return k + ' ' + (widths[k] ? widths[k] + 'px' : 'full');
    }).join(', '));
  } else bad('customizer has no phone-width preview (requirement 28)');
}


/* ---------- links that lead nowhere -------------------------------------- */
head('links: every internal href resolves to a real page');
/* This section exists because three footer links shipped pointing at a 404 and
   every other check in this file passed anyway. Nothing rendered the anchors
   wrong — the markup was valid, the class names were real, the labels read
   well. The address behind them was simply not a page. So the audit has to
   follow a link rather than inspect it: read the routes the router actually
   answers, read the info slugs the view actually has, and hold every printed
   href against both. */
var appSrc = fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8');
var viewSrc = fs.readFileSync(path.join(ROOT, 'assets/js/views.js'), 'utf8');

/* The router is a switch on the first path segment. Reading the cases out of it
   beats keeping a second list here that would drift from the first. */
var routed = {};
(appSrc.match(/case '([-\w]*)':/g) || []).forEach(function (m) {
  routed[m.replace(/case '|':/g, '')] = 1;
});
/* '' is the empty hash — the home route. */
routed[''] = 1;

/* The info pages are a keyed object literal, so its keys are the valid slugs.
   Quoted and bare keys both, since 'size-guide' cannot be written bare. */
var infoBlock = (viewSrc.match(/var INFO = \{[\s\S]*?\n  \};/) || [''])[0];
var infoSlugs = {};
(infoBlock.match(/\n    '?([-\w]+)'?: \{/g) || []).forEach(function (m) {
  infoSlugs[m.replace(/[\s'{:]/g, '')] = 1;
});

if (Object.keys(routed).length < 5 || !Object.keys(infoSlugs).length) {
  bad('could not read the route or info-slug list — this check is measuring nothing');
} else {
  /* Only literal hrefs. A link built from a variable is covered by the render
     tests, which walk real ids; guessing at its value here would invent faults. */
  var seenLink = {}, linkCount = 0;
  docs.forEach(function (d) {
    (d.html.match(/href='#\/[^']*'/g) || []).forEach(function (h) {
      var href = h.slice(6, -1);
      /* This slice was off by one in its first version, which dropped the "#"
         and left every link parsing as the empty home route — so the check
         passed 312 links without examining any of them. A parse this check
         depends on has to prove it worked, or a green line means nothing. */
      if (href.slice(0, 2) !== '#/') {
        bad('link parser is broken: ' + h + ' parsed as ' + href);
        return;
      }
      var key = d.label + ' ' + href;
      if (seenLink[key]) return;
      seenLink[key] = 1; linkCount++;
      var parts = href.replace(/^#\//, '').split('?')[0].split('/');
      var top = parts[0] || '';
      if (!routed[top]) {
        bad(d.label + ': ' + href + ' — the router has no case for "' + top + '"');
        return;
      }
      /* info is the one route whose *second* segment selects the page, so a
         typo there is a 404 the router itself cannot catch. */
      if (top === 'info' && parts[1] && !infoSlugs[parts[1]]) {
        bad(d.label + ': ' + href + ' — no info page keyed "' + parts[1] + '"');
      }
    });
  });
  good(linkCount + ' internal links across ' + docs.length + ' screens, against ' +
    Object.keys(routed).length + ' routes and ' + Object.keys(infoSlugs).length + ' info pages');
  /* The footer is where the dead links were, and it is not one of the screens
     above — it is painted by app.js at boot. So read it from the source. */
  var footSlugs = (appSrc.match(/#\/info\/[-\w]+/g) || []).map(function (u) {
    return u.replace('#/info/', '');
  });
  var deadFoot = footSlugs.filter(function (sl) { return !infoSlugs[sl]; });
  if (deadFoot.length) bad('footer links to missing info pages: ' + deadFoot.join(', '));
  else good('footer: all ' + footSlugs.length + ' policy links have a page behind them');
}

/*NUKKAD_AUDIT_NEXT*/
