/* Exercises the Online Store surface headlessly: the theme list, the live
   customizer, the homepage builder, navigation and banners.

   The assertions that matter most here are not that the admin screens render —
   it is that what they write is what the *storefront* then reads. A homepage
   builder that reorders a list nothing consumes is theatre, so this suite
   edits through the admin API and then re-renders the customer home page to
   prove the change arrived.
   Run: NK_ADMIN=1 node tools/t-theme.js */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, CMS = w.NK_CMS, V = w.AVIEWS, T = w.ATHEME, SHOP = w.NK_VIEWS;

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
  var open = (html.match(/<(div|section|table|svg|a|span|label|button|article|nav|header|footer)\b/g) || []).length;
  var close = (html.match(/<\/(div|section|table|svg|a|span|label|button|article|nav|header|footer)>/g) || []).length;
  check(name + ' balanced tags', open === close, open + ' open vs ' + close + ' close');
}

console.log('views registered: ' + Object.keys(V).sort().join(', '));
['themes', 'customize', 'pages', 'navigation', 'banners'].forEach(function (k) {
  check('view ' + k + ' registered', !!V[k], 'missing from w.AVIEWS');
});

/* --- every screen renders, and every customizer group renders ------------ */
['themes', 'pages', 'navigation', 'banners'].forEach(function (k) {
  var html;
  try { html = V[k].render(ctx(k)); }
  catch (e) { fails.push(k + ' threw: ' + e.message); return; }
  assertHtml(k, html);
  if (V[k].unmount) V[k].unmount();
});

/* A group that throws would leave the left pane blank, which looks like a
   broken panel rather than a missing setting. */
T.GROUPS.forEach(function (g) {
  var html;
  try { html = T.controls(g.k); }
  catch (e) { fails.push('controls/' + g.k + ' threw: ' + e.message); return; }
  check('controls/' + g.k + ' renders something', typeof html === 'string' && html.length > 40,
    'len ' + ((html || '').length));
  check('controls/' + g.k + ' no undefined', (html || '').indexOf('undefined') < 0);
});
console.log('customizer groups: ' + T.GROUPS.map(function (g) { return g.k; }).join(', '));

var custHtml = V.customize.render(ctx('customize'));
assertHtml('customize', custHtml);
['tc__l', 'tc__c', 'tc__r', 'tc__stage', 'tc__dev'].forEach(function (c) {
  check('customize paints .' + c, custHtml.indexOf("class='" + c) > -1 ||
    custHtml.indexOf(c) > -1, 'pane missing');
});
check('customize offers all three devices',
  Object.keys(T.DEVICES).every(function (d) { return custHtml.indexOf("data-tcdev='" + d + "'") > -1; }),
  Object.keys(T.DEVICES).join(','));
check('desktop is full width', T.DEVICES.desktop === 0, String(T.DEVICES.desktop));
check('mobile is narrower than tablet', T.DEVICES.mobile < T.DEVICES.tablet,
  T.DEVICES.mobile + ' vs ' + T.DEVICES.tablet);
if (V.customize.unmount) V.customize.unmount();

/* --- the preview must not restyle the admin panel around it --------------
   themeCss() emits global html/body/.btn rules. previewVars() takes only the
   variable block and rescopes it; if that ever regresses, changing a store
   colour repaints the back office too. */
var pvars = T.previewVars();
check('previewVars scopes to #tcPrev', pvars.indexOf('#tcPrev') === 0, pvars.slice(0, 40));
check('previewVars drops :root', pvars.indexOf(':root') < 0);
check('previewVars carries variables', pvars.indexOf('--bottle:') > -1);
check('previewVars is one block only', pvars.split('}').length === 2, pvars.split('}').length + ' blocks');
check('previewVars leaks no global selector',
  !/\b(html|body)\s*\{/.test(pvars) && pvars.indexOf('.btn') < 0);
assertHtml('previewHtml', T.previewHtml());

/* ==========================================================================
   The homepage builder must actually build the homepage.
   ====================================================================== */
check('storefront home renderer is available', !!(SHOP && SHOP.home), 'NK_VIEWS.home missing');

var secs = T.sections();
check('homepage sections come from the draft document', secs.length > 3, secs.length + ' sections');
/* Every seeded section must have a renderer on the storefront, or the builder
   offers an entry that draws nothing. */
CMS.setPreview(true);
var baseHome = SHOP.home().html;
secs.forEach(function (s) {
  check('section kind "' + s.key + '" is a known kind', !!T.KINDS[s.key], 'not in KINDS');
});
CMS.setPreview(false);

/* hiding a section removes it from the customer page */
var vis = T.sections().filter(function (s) { return s.visible !== false; });
var victim = vis.filter(function (s) { return s.key === 'testimonials' || s.key === 'brands'; })[0] || vis[vis.length - 1];
var listA = CMS.clone(T.sections());
listA.forEach(function (s) { if (s.key === victim.key) s.visible = false; });
T.saveSections(listA, 'test hide');
CMS.setPreview(true);
var hiddenHome = SHOP.home().html;
CMS.setPreview(false);
check('hiding a section shortens the home page', hiddenHome.length < baseHome.length,
  hiddenHome.length + ' vs ' + baseHome.length + ' (hid ' + victim.key + ')');

/* and restoring it puts it back */
var listB = CMS.clone(T.sections());
listB.forEach(function (s) { if (s.key === victim.key) s.visible = true; });
T.saveSections(listB, 'test show');
CMS.setPreview(true);
var shownHome = SHOP.home().html;
CMS.setPreview(false);
check('showing a section restores it', shownHome.length > hiddenHome.length,
  shownHome.length + ' vs ' + hiddenHome.length);

/* reordering changes the order the customer sees */
var listC = CMS.clone(T.sections()).filter(function (s) { return s.visible !== false; });
if (listC.length > 2) {
  var moved = T.moveIn(CMS.clone(listC), listC.length - 1, 0);
  check('moveIn actually moves', moved[0].key === listC[listC.length - 1].key,
    moved[0].key + ' vs ' + listC[listC.length - 1].key);
  check('moveIn keeps every item', moved.length === listC.length, moved.length + ' vs ' + listC.length);
  check('moveIn refuses an out-of-range target',
    T.moveIn(CMS.clone(listC), 0, 999).length === listC.length);
  T.saveSections(moved, 'test reorder');
  CMS.setPreview(true);
  var reordered = SHOP.home().html;
  CMS.setPreview(false);
  check('reordering changes the rendered order', reordered !== shownHome,
    'home page identical after moving ' + moved[0].key + ' to the top');
}
console.log('homepage: ' + secs.length + ' sections, hide/show/reorder all reach the storefront');

/* ==========================================================================
   Banners, navigation, announcements and the store name reach the storefront.
   ====================================================================== */
/* --- banner state is four states, not a boolean ------------------------- */
var now = Date.now(), DAY = 86400000;
check('disabled banner reads off', T.banState({ enabled: false }).key === 'off');
check('future banner reads scheduled', T.banState({ start: now + DAY }).key === 'sched');
check('past banner reads expired', T.banState({ end: now - DAY }).key === 'done');
check('in-window banner reads live',
  T.banState({ start: now - DAY, end: now + DAY }).key === 'live');
/* Enabled but outside its window is a different thing from switched off. */
check('an enabled but expired banner is not "live"',
  T.banState({ enabled: true, end: now - DAY }).key === 'done');

/* --- a hero banner title reaches the customer hero ---------------------- */
var bans = CMS.getDoc('banners', []);
check('banners come from the draft document', bans.length > 0, bans.length + ' banners');
var heroBan = bans.filter(function (b) { return b.placement === 'hero'; })[0];
if (heroBan) {
  var marker = 'Monsoon Drop ' + Math.floor(Math.random() * 100000);
  var nb = CMS.clone(bans);
  nb.forEach(function (b) {
    if (b.id === heroBan.id) { b.title = marker; b.enabled = true; b.start = 0; b.end = 0; }
  });
  CMS.setDoc('banners', nb, 'test banner');
  CMS.setPreview(true);
  var withBan = SHOP.home().html;
  CMS.setPreview(false);
  check('a hero banner title renders on the storefront', withBan.indexOf(marker) > -1,
    'title "' + marker + '" not found in the home page');

  /* A CMS-supplied title must be escaped exactly once: raw would allow markup
     injection, double-escaped would show the entities to the shopper. */
  var nb2 = CMS.clone(CMS.getDoc('banners', []));
  nb2.forEach(function (b) { if (b.id === heroBan.id) b.title = 'Tees & <b>more</b>'; });
  CMS.setDoc('banners', nb2, 'test escaping');
  CMS.setPreview(true);
  var esc = SHOP.home().html;
  CMS.setPreview(false);
  check('banner title is escaped', esc.indexOf('Tees &amp; &lt;b&gt;more&lt;/b&gt;') > -1,
    'not escaped exactly once');
  check('banner title is not double-escaped', esc.indexOf('&amp;amp;') < 0);
}

/* --- the store name is one value, read everywhere (requirement 11) ------- */
var newName = 'TESTMARK' + Math.floor(Math.random() * 100000);
var oldName = CMS.draft().branding.siteName;
var seoBefore = CMS.draft().seo.title;
var ren = CMS.renameStore(newName, 'test rename');
check('renameStore reports what it changed', !!ren && ren.from === oldName && ren.to === newName,
  JSON.stringify(ren));
check('the customizer preview shows the new name', T.previewHtml().indexOf(newName) > -1);
/* The seeded SEO title quotes the store name, so a rename has to carry it. */
check('renaming rewrites the SEO title that quoted the old name',
  CMS.draft().seo.title.indexOf(newName) > -1 && CMS.draft().seo.title.indexOf(oldName) < 0,
  CMS.draft().seo.title);
check('renaming keeps the rest of the SEO title intact',
  CMS.draft().seo.title === seoBefore.split(oldName).join(newName),
  CMS.draft().seo.title);
check('renaming does not touch order or customer records',
  CMS.customers().every(function (c) { return (c.name || '').indexOf(newName) < 0; }));
CMS.setPreview(true);
var renamed = SHOP.home();
CMS.setPreview(false);
check('renaming the store reaches the storefront page title',
  (renamed.title + renamed.desc + renamed.html).indexOf(newName) > -1,
  'new name absent from the rendered home page');
CMS.renameStore(oldName, 'test restore name');
check('renaming is reversible', CMS.draft().seo.title === seoBefore, CMS.draft().seo.title);
check('renameStore refuses a no-op', CMS.renameStore(oldName) === false);
check('renameStore refuses an empty name', CMS.renameStore('   ') === false);
console.log('branding: store name flows admin -> preview -> storefront');

/* --- navigation paths address both menu levels -------------------------- */
var hdr = T.navList('header');
check('header navigation comes from the document', hdr.length > 0, hdr.length + ' items');
check('resolveNav finds a top-level item',
  T.resolveNav('header.0') && T.resolveNav('header.0').item &&
  T.resolveNav('header.0').item.label === hdr[0].label,
  'header.0 did not resolve to ' + (hdr[0] && hdr[0].label));
var parentIx = -1;
hdr.forEach(function (it, i) { if (parentIx < 0 && it.children && it.children.length) parentIx = i; });
if (parentIx > -1) {
  var kidPath = 'header.' + parentIx + '.children.0';
  var r = T.resolveNav(kidPath);
  check('resolveNav finds a nested item',
    r && r.item && r.item.label === hdr[parentIx].children[0].label,
    kidPath + ' did not resolve');
  check('resolveNav returns the array holding the item', r && Array.isArray(r.arr));
}
/* Renaming a header item must change the shopper's header, not just the admin
   row — otherwise the navigation screen edits a list nobody reads. */
var navMark = 'NAVTEST' + Math.floor(Math.random() * 100000);
var nh = CMS.clone(hdr);
nh[0].label = navMark;
CMS.setDoc('navigation.header', nh, 'test nav rename');
check('navigation edit is readable back',
  T.navList('header')[0].label === navMark, T.navList('header')[0].label);
assertHtml('navigation after edit', V.navigation.render(ctx('navigation')));
check('the customizer preview shows the renamed link', T.previewHtml().indexOf(navMark) > -1);
CMS.setDoc('navigation.header', hdr, 'test nav restore');

/* --- announcements ------------------------------------------------------- */
var anns = CMS.getDoc('announcements', []);
check('announcements come from the document', anns.length > 0, anns.length + ' announcements');
var annMark = 'ANNTEST' + Math.floor(Math.random() * 100000);
var na = CMS.clone(anns);
na[0].text = annMark; na[0].enabled = true;
CMS.setDoc('announcements', na, 'test announcement');
check('the preview shows the announcement', T.previewHtml().indexOf(annMark) > -1);
CMS.setDoc('announcements', anns, 'test announcement restore');
console.log('navigation: ' + hdr.length + ' header items, nested paths resolve');

/* ==========================================================================
   Theme list, duplication and the draft gate.
   ====================================================================== */
var themes = CMS.themes();
check('themes are available', themes.length >= 5, themes.length + ' themes');
check('the marketplace ships built-in themes',
  themes.filter(function (t) { return t.builtin; }).length >= 5,
  themes.filter(function (t) { return t.builtin; }).length + ' built-in');
themes.forEach(function (t) {
  check('theme ' + t.id + ' has a config', !!t.config && !!t.config.colors && !!t.config.type);
  check('theme ' + t.id + ' names a version', !!t.version, String(t.version));
});
var themesHtml = V.themes.render(ctx('themes'));
check('the published theme is marked', themesHtml.indexOf('thm--on') > -1);
check('the published theme says so', themesHtml.indexOf('Published') > -1);
/* swatchStrip is what makes a theme card recognisable at a glance */
var strip = T.swatchStrip(themes[0].config);
check('swatchStrip paints swatches', (strip.match(/<i/g) || []).length >= 4,
  (strip.match(/<i/g) || []).length + ' swatches');
if (V.themes.unmount) V.themes.unmount();

var dupCount = CMS.themes().length;
var dup = CMS.duplicateTheme(themes[0].id);
check('duplicating a theme adds one', CMS.themes().length === dupCount + 1,
  CMS.themes().length + ' vs ' + (dupCount + 1));
check('the duplicate is not built-in', dup && dup.builtin !== true);
check('the duplicate carries its own id', dup && dup.id !== themes[0].id);
if (dup) {
  CMS.renameTheme(dup.id, 'Renamed by test');
  check('renaming a theme sticks', CMS.themeById(dup.id).name === 'Renamed by test',
    CMS.themeById(dup.id).name);
  CMS.deleteTheme(dup.id);
  check('deleting a theme removes it', !CMS.themeById(dup.id));
  check('deleting the duplicate restores the count', CMS.themes().length === dupCount);
}

/* --- a colour change waits for Publish (requirement 12) ------------------ */
CMS.publish('test baseline');
check('baseline is clean', CMS.isDirty() === false);
var wasPrimary = CMS.draft().theme.colors.primary;
CMS.saveThemeConfig({ colors: { primary: '#123456' } }, 'test colour');
check('the colour lands in the draft', CMS.draft().theme.colors.primary === '#123456',
  CMS.draft().theme.colors.primary);
check('the draft is dirty', CMS.isDirty() === true);
check('the published document is untouched',
  CMS.published().theme.colors.primary === wasPrimary,
  CMS.published().theme.colors.primary + ' vs ' + wasPrimary);
check('themeCss(live) still emits the published colour before publishing',
  CMS.themeCss(CMS.published()).indexOf('--bottle:' + wasPrimary) > -1);
/* preview shows the draft without publishing it */
CMS.setPreview(true);
check('preview shows the draft colour', CMS.themeCss(CMS.live()).indexOf('--bottle:#123456') > -1);
CMS.setPreview(false);
check('leaving preview restores the published colour',
  CMS.themeCss(CMS.live()).indexOf('--bottle:' + wasPrimary) > -1);
/* the review bar must be able to describe what is waiting */
var changes = CMS.draftChanges();
check('draftChanges lists the pending colour', changes.length > 0, changes.length + ' changes');
var dl = T.diffList(changes);
check('diffList renders the pending change', dl.indexOf('#123456') > -1);
check('diffList reuses the panel diff vocabulary', dl.indexOf("class='diff'") > -1 &&
  dl.indexOf('diff__c') > -1);
check('diffList handles an empty draft',
  T.diffList([]).indexOf('matches the published store') > -1);
CMS.publish('test colour publish');
check('publishing pushes the colour live',
  CMS.themeCss(CMS.live()).indexOf('--bottle:#123456') > -1);
check('publishing clears the dirty flag', CMS.isDirty() === false);
console.log('draft gate: colour held in draft, shown in preview, live only after publish');

/* --- versioning: snapshot, restore, discard (requirement 13) ------------- */
var snapCount = CMS.snapshots().length;
var snap = CMS.snapshot('Before the test edit');
check('a snapshot is recorded', CMS.snapshots().length === snapCount + 1,
  CMS.snapshots().length + ' vs ' + (snapCount + 1));
check('the snapshot carries a label', snap && !!snap.label, snap && snap.label);
check('the snapshot carries a version', snap && !!snap.version, snap && String(snap.version));
check('the snapshot is findable by id', snap && !!CMS.snapshotById(snap.id));

CMS.saveThemeConfig({ colors: { primary: '#abcdef' } }, 'test post-snapshot');
check('the post-snapshot colour is in the draft',
  CMS.draft().theme.colors.primary === '#abcdef');
CMS.restoreSnapshot(snap.id);
check('restoring a snapshot rolls the draft back',
  CMS.draft().theme.colors.primary === '#123456',
  CMS.draft().theme.colors.primary);

/* Discard is the other half of the loop: it must abandon the draft, not the
   published store. */
CMS.publish('test pre-discard');
var stable = CMS.draft().theme.colors.primary;
CMS.saveThemeConfig({ colors: { primary: '#fedcba' } }, 'test to discard');
CMS.discard('test discard');
check('discard abandons the draft edit', CMS.draft().theme.colors.primary === stable,
  CMS.draft().theme.colors.primary + ' vs ' + stable);
check('discard leaves nothing dirty', CMS.isDirty() === false);

/* publish() takes its own restore point before every publish, which is why the
   count here is not simply snapCount — two publishes happened above. */
var beforeDelete = CMS.snapshots().length;
check('publishing leaves its own restore point',
  CMS.snapshots().some(function (x) { return x.auto === true; }),
  'no auto-snapshot found');
CMS.deleteSnapshot(snap.id);
check('deleting a snapshot removes it', !CMS.snapshotById(snap.id));
check('deleting a snapshot drops exactly one',
  CMS.snapshots().length === beforeDelete - 1,
  CMS.snapshots().length + ' vs ' + (beforeDelete - 1));
console.log('versioning: snapshot -> edit -> restore -> discard all behave');

/* --- the activity log records who changed the design -------------------- */
var acts = CMS.activity();
check('theme edits are logged', acts.length > 0, acts.length + ' entries');
check('an activity entry names its action', acts.every(function (a) { return !!a.action; }));
check('an activity entry is timestamped', acts.every(function (a) { return !!a.at; }));

/* --- permission gating --------------------------------------------------- */
/* Design is the most destructive thing in the panel, so every Online Store
   screen must declare the permission the shell gates it on. */
['themes', 'customize', 'pages', 'navigation', 'banners'].forEach(function (k) {
  check(k + ' declares a permission', V[k] && typeof V[k].perm === 'string', V[k] && V[k].perm);
});
Object.keys(CMS.ROLES).forEach(function (role) {
  var perms = CMS.ROLES[role].perms, real = CMS.can;
  CMS.can = function (p) { return perms.indexOf(p) > -1; };
  try {
    ['themes', 'pages', 'navigation', 'banners'].forEach(function (k) {
      if (perms.indexOf(V[k].perm) < 0) return;   /* the shell blocks it upstream */
      var html = V[k].render(ctx(k));
      check('role ' + role + '/' + k + ' renders', html.length > 200, 'len ' + html.length);
      if (V[k].unmount) V[k].unmount();
    });
  } catch (e) { fails.push('role ' + role + ' threw: ' + e.message); }
  CMS.can = real;
});
console.log('permission gating checked for: ' + Object.keys(CMS.ROLES).join(', '));

/* --- the factory defaults a "restore" button would restore to ------------ */
['defaultHomepage', 'defaultBanners', 'defaultNavigation', 'defaultSettings'].forEach(function (fn) {
  check('CMS.' + fn + ' is exported', typeof CMS[fn] === 'function', typeof CMS[fn]);
  if (typeof CMS[fn] !== 'function') return;
  var out = CMS[fn]();
  check('CMS.' + fn + ' returns data', !!out && (Array.isArray(out) ? out.length > 0 : Object.keys(out).length > 0));
});
/* Every default homepage section must have a renderer, or "restore default"
   would hand the shopper a page with holes in it. */
CMS.defaultHomepage().forEach(function (s) {
  check('default section "' + s.key + '" is a known kind', !!T.KINDS[s.key]);
});

/* --- an empty store must not produce a broken screen -------------------- */
w.localStorage.clear();
w.sessionStorage.clear();
['themes', 'customize', 'pages', 'navigation', 'banners'].forEach(function (k) {
  try {
    var html = V[k].render(ctx(k));
    check('empty store: ' + k + ' renders', html.length > 200 && html.indexOf('NaN') < 0,
      'len ' + html.length);
    if (V[k].unmount) V[k].unmount();
  } catch (e) { fails.push('empty store ' + k + ' threw: ' + e.message); }
});
/* and the storefront must still render with no CMS data at all */
try {
  var bare = SHOP.home();
  check('empty store: the storefront home still renders',
    bare && bare.html.length > 1000, 'len ' + ((bare && bare.html.length) || 0));
} catch (e) { fails.push('empty store storefront threw: ' + e.message); }

console.log(fails.length ? '\nFAIL (' + fails.length + '):\n  ' + fails.join('\n  ')
  : '\nall Online Store checks passed');
process.exit(fails.length ? 1 : 0);
