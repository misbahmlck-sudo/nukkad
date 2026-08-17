/* ==========================================================================
   NUKKAD admin — Online Store
   Themes, the live customizer, the homepage builder, navigation and banners.

   Everything here writes into the SAME draft document the storefront reads
   (NK_CMS.draft), so a colour change, a renamed site or a reordered homepage
   section is real: save the draft, preview it, publish it. Nothing on these
   screens keeps a private copy of the site's design.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var CMS = w.NK_CMS, A = w.AUI, U = w.ASHELL, P = w.APROD;
  var VIEWS = w.AVIEWS = w.AVIEWS || {};
  var esc = A.esc, attr = A.attr, on = A.on, icon = A.icon, qs = A.qs, qsa = A.qsa;
  var card = P.card, field = P.field, toggle = P.toggle, empty = P.empty;

  function go(to) { w.ADMIN.go(to); }
  function setQuery(patch) { w.ADMIN.setQuery(patch); }
  function tabs(list, active, key) {
    return "<div class='tabs' role='tablist'>" + list.map(function (t) {
      return "<button class='" + (t.k === active ? 'is-on' : '') + "' type='button' role='tab' " +
        "aria-selected='" + (t.k === active ? 'true' : 'false') + "' data-" + key + "='" + attr(t.k) + "'>" +
        esc(t.t) + (t.n !== undefined ? " <span class='tabs__n'>" + t.n + '</span>' : '') + '</button>';
    }).join('') + '</div>';
  }

  /* An image for the preview tiles. Generated products carry no uploaded file,
     so fall back to the same SVG engine the storefront uses. */
  function pimg(p) {
    if (!p) return '';
    var im = p.images && p.images.length ? p.images[0] : p.image;
    if (im) return typeof im === 'string' ? im : (im.src || im.url || '');
    if (w.NK_IMG && w.NK_IMG.product) {
      try { return w.NK_IMG.product({ id: p.id, cat: p.cat, sub: p.sub, color: (p.colors || [])[0] }); }
      catch (e) { /* fall through to the empty tile */ }
    }
    return '';
  }

  /* ======================================================================
     1. THEMES  (#/themes)
     Requirement 9: name, version, last modified, published state, and the six
     actions. Requirement 13 lives on the Versions tab.
     ====================================================================== */

  function swatchStrip(cfg) {
    var c = (cfg && cfg.colors) || {};
    return ['primary', 'secondary', 'accent', 'ink', 'wash'].map(function (k) {
      return "<i style='background:" + attr(c[k] || '#ccc') + "'></i>";
    }).join('');
  }

  function themeCard(t, liveId) {
    var isLive = t.id === liveId;
    var cfg = t.config || {};
    return "<article class='thm" + (isLive ? ' thm--on' : '') + "' data-thm='" + attr(t.id) + "'>" +
      "<div class='thm__sw' aria-hidden='true'>" + swatchStrip(cfg) + '</div>' +
      "<div class='thm__i'>" +
        "<b class='thm__n'>" + esc(t.name) +
          (isLive ? "<span class='thm__on'>Published</span>" : '') + '</b>' +
        "<span class='thm__m'>" +
          (t.builtin ? 'Built-in theme' : 'Custom theme') + ' · v' + esc(String(t.version || '1.0')) +
          ' · edited ' + esc(A.ago(t.modified || t.created)) + '</span>' +
        "<span class='thm__m'>" + esc((cfg.type && cfg.type.display || '').split(',')[0].replace(/'/g, '')) +
          ' · ' + esc(String((cfg.layout && cfg.layout.width) || 1320)) + 'px wide</span>' +
      '</div>' +
      "<div class='thm__a'>" +
        "<button class='abtn abtn--sm abtn--pri' type='button' data-tcust='" + attr(t.id) + "'>Customize</button>" +
        "<button class='abtn abtn--sm' type='button' data-tprev='" + attr(t.id) + "'>Preview</button>" +
        "<button class='abtn abtn--sm abtn--ghost' type='button' data-tdup='" + attr(t.id) + "'>Duplicate</button>" +
        (t.builtin ? '' :
          "<button class='abtn abtn--sm abtn--ghost' type='button' data-tren='" + attr(t.id) + "'>Rename</button>") +
        (isLive ? '' :
          "<button class='abtn abtn--sm' type='button' data-tpub='" + attr(t.id) + "'>Publish</button>") +
        (t.builtin || isLive ? '' :
          "<button class='abtn abtn--sm abtn--danger' type='button' data-tdel='" + attr(t.id) + "'>Delete</button>") +
      '</div></article>';
  }

  function diffList(changes, limit) {
    if (!changes.length) {
      return "<p class='hint'>The draft matches the published store — nothing is waiting to go live.</p>";
    }
    /* Same three-column vocabulary the rest of the panel uses for comparisons,
       including the labels it collapses onto on a narrow screen. */
    var head = "<div class='diff__r diff__r--h'><span class='diff__c'>Setting</span>" +
      "<span class='diff__c'>Published</span><span class='diff__c'>Draft</span></div>";
    var rows = changes.slice(0, limit || 12).map(function (ch) {
      return "<div class='diff__r'>" +
        "<span class='diff__c diff__k' data-l='Setting'>" + esc(ch.path) + '</span>' +
        "<span class='diff__c diff__old' data-l='Published'>" +
          esc(A.truncate(String(ch.from), 40)) + '</span>' +
        "<span class='diff__c diff__new' data-l='Draft'>" +
          esc(A.truncate(String(ch.to), 40)) + '</span></div>';
    }).join('');
    return "<div class='diff'>" + head + rows +
      (changes.length > (limit || 12)
        ? "<p class='hint'>and " + (changes.length - (limit || 12)) + ' more change' +
          (changes.length - (limit || 12) === 1 ? '' : 's') + '</p>'
        : '') + '</div>';
  }

  function versionsTab() {
    var snaps = CMS.snapshots(), changes = CMS.draftChanges();
    var body = snaps.length ? snaps.map(function (s) {
      return "<div class='rowz' data-snap='" + attr(s.id) + "'>" +
        "<span class='rowz__t'><b>" + esc(s.label) + '</b>' +
          "<span class='rowz__x'>v" + esc(String(s.version)) + ' · ' + esc(A.dtTime(s.at)) +
          ' · by ' + esc(s.who) + (s.note ? ' · ' + esc(s.note) : '') + '</span></span>' +
        "<span class='rowz__a'>" +
          "<button class='abtn abtn--sm abtn--ghost' type='button' data-vcmp='" + attr(s.id) + "'>Compare</button>" +
          "<button class='abtn abtn--sm' type='button' data-vres='" + attr(s.id) + "'>Restore</button>" +
          "<button class='abtn abtn--sm abtn--pri' type='button' data-vpub='" + attr(s.id) + "'>Publish</button>" +
          "<button class='abtn abtn--sm abtn--danger' type='button' data-vdel='" + attr(s.id) + "'>Delete</button>" +
        '</span></div>';
    }).join('') : empty('history', 'No versions saved yet',
      'Take a snapshot before a big redesign — you can restore or publish any snapshot later.',
      "<button class='abtn abtn--pri' type='button' data-vnew>Take a snapshot</button>");

    return card('Recently changed', diffList(changes), {
      sub: changes.length
        ? changes.length + ' unpublished change' + (changes.length === 1 ? '' : 's') + ' in the draft'
        : 'Draft and live are identical',
      actions: "<button class='abtn abtn--sm' type='button' data-vnew>Take a snapshot</button>"
    }) +
    card('Version history', body, {
      sub: snaps.length + ' snapshot' + (snaps.length === 1 ? '' : 's') + ' · newest first',
      flush: !!snaps.length
    });
  }

  VIEWS.themes = {
    title: 'Themes',
    sub: 'The look of the storefront, and every version you have saved.',
    perm: 'themes',
    render: function (c) {
      var tab = c.query.tab === 'versions' ? 'versions' : 'themes';
      var list = CMS.themes(), liveId = CMS.draft().themeId;
      var head = tabs([
        { k: 'themes', t: 'Themes', n: list.length },
        { k: 'versions', t: 'Versions', n: CMS.snapshots().length }
      ], tab, 'ttab');

      if (tab === 'versions') return head + versionsTab();

      return head +
        card('Theme library',
          "<div class='thmg'>" + list.map(function (t) { return themeCard(t, liveId); }).join('') + '</div>',
          { sub: 'Customizing a theme applies it to your draft. The live store only changes when you publish.',
            flush: true }) +
        card('Unpublished design changes', diffList(CMS.draftChanges(), 8), {
          actions: "<button class='abtn abtn--sm abtn--ghost' type='button' data-ttab='versions'>All versions</button>"
        });
    },
    mount: function (c, root) {
      on(root, 'click', '[data-ttab]', function (e, t) { setQuery({ tab: t.getAttribute('data-ttab') }); });

      on(root, 'click', '[data-tcust]', function (e, t) {
        CMS.applyTheme(t.getAttribute('data-tcust'));
        go('customize');
      });

      /* Preview opens the real storefront with preview mode on, so what you
         judge is the actual shop rather than a mock of it. */
      on(root, 'click', '[data-tprev]', function (e, t) {
        CMS.applyTheme(t.getAttribute('data-tprev'));
        CMS.setPreview(true);
        w.open('../index.html', '_blank');
        U.info('Preview opened', 'The storefront opened in a new tab showing your draft. Shoppers still see the published store.');
      });

      on(root, 'click', '[data-tdup]', function (e, t) {
        var src = CMS.themeById(t.getAttribute('data-tdup'));
        U.prompt({ title: 'Duplicate theme', label: 'Name', value: src.name + ' copy', confirm: 'Duplicate' })
          .then(function (name) {
            if (!name) return;
            var made = CMS.duplicateTheme(src.id, name);
            U.ok('Theme duplicated', esc(made.name) + ' is ready to customize.');
            w.ADMIN.render();
          });
      });

      on(root, 'click', '[data-tren]', function (e, t) {
        var id = t.getAttribute('data-tren'), th = CMS.themeById(id);
        U.prompt({ title: 'Rename theme', label: 'Name', value: th.name, confirm: 'Save' })
          .then(function (name) {
            if (!name || !CMS.renameTheme(id, name)) return;
            U.ok('Theme renamed');
            w.ADMIN.render();
          });
      });

      /* Publishing a theme publishes the whole draft, which may hold other
         pending edits. Say so plainly instead of surprising the operator. */
      on(root, 'click', '[data-tpub]', function (e, t) {
        var id = t.getAttribute('data-tpub'), th = CMS.themeById(id);
        var pending = CMS.draftChanges().length;
        U.confirm({
          title: 'Publish ' + th.name + '?',
          body: 'This applies the theme and publishes your draft to the live store' +
            (pending ? ', including ' + pending + ' other pending change' + (pending === 1 ? '' : 's') : '') +
            '. A snapshot of the current live version is kept, so you can restore it.',
          confirm: 'Publish now'
        }).then(function (ok) {
          if (!ok) return;
          CMS.applyTheme(id);
          CMS.publish('Published theme ' + th.name);
          U.ok('Theme published', th.name + ' is live on the storefront.');
          w.ADMIN.render();
        });
      });

      on(root, 'click', '[data-tdel]', function (e, t) {
        var id = t.getAttribute('data-tdel'), th = CMS.themeById(id);
        U.confirm({ title: 'Delete ' + th.name + '?', body: 'This cannot be undone.',
          confirm: 'Delete theme', danger: true }).then(function (ok) {
          if (!ok || !CMS.deleteTheme(id)) return;
          U.ok('Theme deleted');
          w.ADMIN.render();
        });
      });

      /* ---- versions ---- */
      on(root, 'click', '[data-vnew]', function () {
        U.prompt({ title: 'Take a snapshot', label: 'What is this version?',
          value: 'Snapshot ' + A.dt(Date.now()), confirm: 'Save version' }).then(function (label) {
          if (label === null) return;
          CMS.snapshot(label || undefined, '');
          U.ok('Version saved', 'You can restore or publish it from the Versions tab.');
          w.ADMIN.render();
        });
      });

      on(root, 'click', '[data-vcmp]', function (e, t) {
        var s = CMS.snapshotById(t.getAttribute('data-vcmp'));
        var changes = CMS.diffDocs(s.doc, CMS.draft());
        U.modal({
          title: 'Compare with ' + s.label,
          body: changes.length
            ? "<p class='hint'>Left is the snapshot, right is your current draft.</p>" + diffList(changes, 60)
            : "<p class='hint'>This snapshot is identical to your current draft.</p>",
          size: 'xl',
          confirm: 'Close'
        });
      });

      on(root, 'click', '[data-vres]', function (e, t) {
        var id = t.getAttribute('data-vres'), s = CMS.snapshotById(id);
        U.confirm({
          title: 'Restore ' + s.label + '?',
          body: 'Your current draft is replaced by this version. The live store is untouched until you publish.',
          confirm: 'Restore'
        }).then(function (ok) {
          if (!ok || !CMS.restoreSnapshot(id)) return;
          U.ok('Version restored', 'Preview it, then publish when it looks right.');
          w.ADMIN.render();
        });
      });

      on(root, 'click', '[data-vpub]', function (e, t) {
        var id = t.getAttribute('data-vpub'), s = CMS.snapshotById(id);
        U.confirm({ title: 'Publish ' + s.label + '?',
          body: 'This version becomes the live store immediately.', confirm: 'Publish' })
          .then(function (yes) {
            if (!yes || !CMS.publishSnapshot(id)) return;
            U.ok('Version published', s.label + ' is live.');
            w.ADMIN.render();
          });
      });

      on(root, 'click', '[data-vdel]', function (e, t) {
        var id = t.getAttribute('data-vdel'), s = CMS.snapshotById(id);
        U.confirm({ title: 'Delete ' + s.label + '?', body: 'The snapshot is removed permanently.',
          confirm: 'Delete', danger: true }).then(function (ok) {
          if (!ok || !CMS.deleteSnapshot(id)) return;
          U.ok('Version deleted');
          w.ADMIN.render();
        });
      });
    }
  };

  /* ======================================================================
     2. LIVE CUSTOMIZER  (#/customize)
     Left: controls. Centre: live preview at a real device width. Right:
     advanced properties. Every control writes into draft().theme through
     CMS.saveThemeConfig, so the preview and the storefront read one document.
     ====================================================================== */

  var DEVICES = { desktop: 0, tablet: 820, mobile: 390 };
  var GROUPS = [
    { k: 'branding', t: 'Branding', i: 'store' },
    { k: 'colors', t: 'Colours', i: 'palette' },
    { k: 'type', t: 'Typography', i: 'type' },
    { k: 'header', t: 'Header', i: 'menu' },
    { k: 'footer', t: 'Footer', i: 'layers' },
    { k: 'buttons', t: 'Buttons', i: 'tag' },
    { k: 'cards', t: 'Product cards', i: 'box' },
    { k: 'layout', t: 'Layout', i: 'dash' }
  ];
  /* Requirement 10 asks for ten named colours. These are the ten that carry
     the storefront; the rest are on the advanced panel. */
  var NAMED = [
    ['primary', 'Primary'], ['secondary', 'Secondary'], ['accent', 'Accent'],
    ['ink', 'Text'], ['paper', 'Page'], ['wash', 'Section wash'],
    ['line', 'Borders'], ['header', 'Header'], ['footer', 'Footer'], ['button', 'Buttons']
  ];
  var ADVANCED = [
    ['primaryDark', 'Primary dark'], ['primaryLight', 'Primary light'],
    ['secondaryDark', 'Secondary dark'], ['muted', 'Muted text'],
    ['wash2', 'Wash alt'], ['line2', 'Border strong'], ['card', 'Card surface'],
    ['buttonHover', 'Button hover'], ['buttonText', 'Button text'],
    ['ok', 'Success'], ['warn', 'Warning']
  ];
  var FONTS = [
    { v: "'Bricolage Grotesque','Instrument Sans',system-ui,'Segoe UI',sans-serif", t: 'Bricolage Grotesque' },
    { v: "'Instrument Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", t: 'Instrument Sans' },
    { v: "'DM Mono',ui-monospace,'SFMono-Regular',Menlo,monospace", t: 'DM Mono' },
    { v: "Georgia,'Times New Roman',serif", t: 'Georgia (serif)' },
    { v: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", t: 'System sans' }
  ];

  var TC = { group: 'colors', device: 'desktop' };

  function colorRow(k, label, val) {
    return "<label class='cpick'><input type='color' data-c='" + attr(k) + "' value='" +
      attr(val || '#000000') + "' aria-label='" + attr(label) + "'>" +
      "<span class='cpick__s'><b>" + esc(label) + "</b><code>" + esc(val || '') + '</code></span></label>';
  }
  function range(gk, k, label, val, min, max, step, suffix) {
    return "<label class='f'><span class='f__lab'>" + esc(label) +
      "<b class='f__val'>" + esc(String(val)) + esc(suffix || '') + '</b></span>' +
      "<input class='rng' type='range' data-r='" + attr(gk + '.' + k) + "' min='" + min +
      "' max='" + max + "' step='" + step + "' value='" + attr(String(val)) + "'></label>";
  }

  function controls(group) {
    var th = CMS.draft().theme, b = CMS.draft().branding;
    var out = '';

    if (group === 'branding') {
      /* Requirement 11: the site name is one value, read everywhere. */
      out = "<p class='hint'>The store name is used in the header, the footer, the browser tab, " +
        'invoices and emails. Change it once here.</p>' +
        "<div class='fgrid'>" +
        field({ k: 'branding.siteName', label: 'Store name', value: b.siteName }) +
        field({ k: 'branding.tagline', label: 'Tagline', value: b.tagline }) +
        field({ k: 'branding.storeName', label: 'Legal entity', value: b.storeName,
          hint: 'Printed on invoices' }) +
        field({ k: 'branding.email', label: 'Support email', type: 'email', value: b.email }) +
        field({ k: 'branding.phone', label: 'Support phone', value: b.phone }) +
        field({ k: 'branding.logoWidth', label: 'Logo width', type: 'number', value: b.logoWidth, suffix: 'px' }) +
        '</div>' +
        field({ k: 'branding.description', label: 'Store description', type: 'textarea', rows: 3, value: b.description }) +
        field({ k: 'branding.address', label: 'Registered address', type: 'textarea', rows: 2, value: b.address }) +
        field({ k: 'branding.logo', label: 'Logo image', value: b.logo,
          placeholder: 'Paste an image URL, or use Upload', hint: 'Leave empty to use the generated mark' }) +
        "<div class='rowz__a'>" +
          "<button class='abtn abtn--sm' type='button' data-upl='logo'>Upload logo</button>" +
          "<button class='abtn abtn--sm' type='button' data-upl='favicon'>Upload favicon</button>" +
          (b.logo ? "<button class='abtn abtn--sm abtn--ghost' type='button' data-clrlogo>Remove logo</button>" : '') +
        '</div>';
    } else if (group === 'colors') {
      out = NAMED.map(function (p) { return colorRow(p[0], p[1], th.colors[p[0]]); }).join('');
    } else if (group === 'type') {
      out = field({ k: 'type.display', label: 'Headings', type: 'select', value: th.type.display, opts: FONTS }) +
        field({ k: 'type.body', label: 'Body text', type: 'select', value: th.type.body, opts: FONTS }) +
        range('type', 'baseSize', 'Base size', th.type.baseSize, 13, 20, 1, 'px') +
        range('type', 'scale', 'Heading scale', th.type.scale, 0.8, 1.4, 0.05, '×') +
        range('type', 'lineHeight', 'Line height', th.type.lineHeight, 1.3, 2, 0.05, '') +
        range('type', 'headingSpacing', 'Heading tracking', th.type.headingSpacing, -0.06, 0.06, 0.01, 'em') +
        "<div class='fgrid'>" +
        field({ k: 'type.headingWeight', label: 'Heading weight', type: 'select', value: th.type.headingWeight,
          opts: [400, 500, 600, 700, 800] }) +
        field({ k: 'type.bodyWeight', label: 'Body weight', type: 'select', value: th.type.bodyWeight,
          opts: [300, 400, 500, 600] }) +
        '</div>';
    } else if (group === 'header') {
      var anns = CMS.getDoc('announcements', []);
      out = colorRow('header', 'Header background', th.colors.header) +
        colorRow('ink', 'Header text', th.colors.ink) +
        range('layout', 'width', 'Content width', th.layout.width, 1080, 1680, 20, 'px') +
        range('layout', 'gutter', 'Side gutter', th.layout.gutter, 16, 72, 4, 'px') +
        "<h3 class='grp__sh'>Announcement bar</h3>" +
        "<p class='hint'>The rotating strip above the header. Shoppers can dismiss it.</p>" +
        anns.map(function (a, i) {
          return "<div class='rowz' data-annr='" + attr(a.id) + "'>" +
            "<span class='rowz__t'><b>" + esc(A.truncate(a.text, 44)) + '</b>' +
            "<span class='rowz__x'>" + esc(a.href || 'no link') + '</span></span>' +
            "<span class='rowz__a'>" + toggle('ann.' + i, '', a.enabled !== false) +
            "<button class='abtn abtn--sm abtn--ghost' type='button' data-annedit='" + attr(a.id) + "'>Edit</button>" +
            '</span></div>';
        }).join('');
    } else if (group === 'footer') {
      out = colorRow('footer', 'Footer background', th.colors.footer) +
        colorRow('secondary', 'Footer accent', th.colors.secondary) +
        "<p class='hint'>Footer link columns are managed on the " +
        "<a href='#/navigation'>Navigation</a> screen.</p>" +
        "<h3 class='grp__sh'>Social links</h3>" +
        (CMS.draft().branding.social || []).map(function (s, i) {
          return "<div class='fgrid fgrid--tight'>" +
            field({ k: 'social.' + i + '.label', label: 'Label', value: s.label }) +
            field({ k: 'social.' + i + '.url', label: 'URL', value: s.url }) + '</div>';
        }).join('');
    } else if (group === 'buttons') {
      out = range('buttons', 'radius', 'Corner radius', th.buttons.radius, 0, 32, 1, 'px') +
        range('buttons', 'padY', 'Height', th.buttons.padY, 8, 20, 1, 'px') +
        range('buttons', 'padX', 'Width', th.buttons.padX, 12, 40, 2, 'px') +
        field({ k: 'buttons.weight', label: 'Label weight', type: 'select', value: th.buttons.weight,
          opts: [500, 600, 700, 800] }) +
        field({ k: 'buttons.hover', label: 'Hover effect', type: 'select', value: th.buttons.hover,
          opts: [{ v: 'lift', t: 'Lift' }, { v: 'darken', t: 'Darken' }, { v: 'none', t: 'None' }] }) +
        toggle('buttons.uppercase', 'Uppercase labels', th.buttons.uppercase);
    } else if (group === 'cards') {
      out = field({ k: 'cards.ratio', label: 'Image shape', type: 'select', value: th.cards.ratio,
          opts: [{ v: '3 / 4', t: 'Portrait 3:4' }, { v: '1 / 1', t: 'Square' },
                 { v: '4 / 5', t: 'Tall 4:5' }, { v: '4 / 3', t: 'Landscape 4:3' }] }) +
        range('cards', 'radius', 'Corner radius', th.cards.radius, 0, 28, 1, 'px') +
        field({ k: 'cards.shadow', label: 'Shadow', type: 'select', value: th.cards.shadow,
          opts: [{ v: 'none', t: 'None' }, { v: 'soft', t: 'Soft' },
                 { v: 'hard', t: 'Hard offset' }, { v: 'deep', t: 'Deep' }] }) +
        toggle('cards.showBadge', 'Discount badge', th.cards.showBadge) +
        toggle('cards.showWishlist', 'Wishlist heart', th.cards.showWishlist) +
        toggle('cards.showQuick', 'Quick view button', th.cards.showQuick) +
        toggle('cards.showSwatches', 'Colour swatches', th.cards.showSwatches) +
        toggle('cards.showRating', 'Star rating', th.cards.showRating);
    } else {
      out = range('layout', 'width', 'Content width', th.layout.width, 1080, 1680, 20, 'px') +
        range('layout', 'gutter', 'Side gutter', th.layout.gutter, 16, 72, 4, 'px') +
        field({ k: 'layout.density', label: 'Density', type: 'select', value: th.layout.density,
          opts: [{ v: 'compact', t: 'Compact' }, { v: 'comfortable', t: 'Comfortable' },
                 { v: 'roomy', t: 'Roomy' }] }) +
        "<h3 class='grp__sh'>Corner radius</h3>" +
        range('radius', 's', 'Small', th.radius.s, 0, 20, 1, 'px') +
        range('radius', 'base', 'Base', th.radius.base, 0, 28, 1, 'px') +
        range('radius', 'l', 'Large', th.radius.l, 0, 40, 2, 'px') +
        range('radius', 'xl', 'Extra large', th.radius.xl, 0, 56, 2, 'px');
    }
    return out;
  }

  /* The preview is a real slice of the storefront — brand, banner, product
     cards and footer — built from the draft and painted with the draft's own
     custom properties. themeCss() also emits global rules for the shop, so only
     its :root block is taken and rescoped, otherwise it would restyle the
     admin panel around it. */
  function previewVars() {
    var css = CMS.themeCss(CMS.draft());
    return css.slice(0, css.indexOf('}') + 1).replace(':root', '#tcPrev');
  }

  function previewHtml() {
    var doc = CMS.draft(), b = doc.branding, cd = doc.theme.cards;
    var nav = (doc.navigation.header || []).slice(0, 5);
    var hero = (doc.banners || []).filter(function (x) {
      return x.placement === 'hero' && x.enabled !== false;
    })[0] || { title: b.siteName, subtitle: b.tagline, cta: 'Shop now', eyebrow: 'New', a: '#0C3B2E', b: '#14523E' };
    var prods = CMS.adminProducts().filter(function (p) {
      return (p.status || 'active') === 'active';
    }).slice(0, 4);
    var upper = doc.theme.buttons.uppercase;

    return "<div class='pv' id='tcPrev'>" +
      "<div class='pv__ann'>" + esc(((doc.announcements || [])[0] || {}).text || 'Free shipping') + '</div>' +
      "<header class='pv__hd'><span class='pv__brand'>" + esc(b.siteName) + '</span>' +
        "<nav class='pv__nav'>" + nav.map(function (n) {
          return '<span>' + esc(n.label) + '</span>';
        }).join('') + '</nav>' +
        "<span class='pv__ic' aria-hidden='true'>" + icon('search') + icon('box') + '</span>' +
      '</header>' +
      "<section class='pv__hero' style='background:linear-gradient(120deg," +
        attr(hero.a || '#0C3B2E') + ',' + attr(hero.b || '#14523E') + ")'>" +
        "<span class='pv__eb'>" + esc(hero.eyebrow || 'Featured') + '</span>' +
        "<b class='pv__ht'>" + esc(hero.title || '') + '</b>' +
        "<span class='pv__hs'>" + esc(A.truncate(hero.subtitle || '', 78)) + '</span>' +
        "<span class='pv__btn'>" + esc(upper ? (hero.cta || 'Shop now').toUpperCase() : (hero.cta || 'Shop now')) + '</span>' +
      '</section>' +
      "<div class='pv__sec'><b class='pv__st'>New arrivals</b>" +
      "<div class='pv__grid'>" + (prods.length ? prods.map(function (p) {
        var off = p.mrp && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
        var im = pimg(p);
        return "<article class='pv__card'>" +
          "<span class='pv__img'>" + (im ? "<img src='" + attr(im) + "' alt='' loading='lazy'>" : '') +
            (cd.showBadge && off ? "<i class='pv__bdg'>" + off + '% off</i>' : '') +
            (cd.showWishlist ? "<i class='pv__wl'>" + icon('star') + '</i>' : '') +
            (cd.showQuick ? "<i class='pv__qv'>Quick view</i>" : '') + '</span>' +
          "<span class='pv__nm'>" + esc(A.truncate(p.name, 34)) + '</span>' +
          (cd.showRating ? "<span class='pv__rt'>" + icon('star') + esc(String(p.rating || 4.3)) + '</span>' : '') +
          "<span class='pv__pr'>" + A.money(p.price) +
            (off ? "<s>" + A.money(p.mrp) + '</s>' : '') + '</span>' +
          (cd.showSwatches ? "<span class='pv__sws'>" + (p.colors || []).slice(0, 4).map(function (cl) {
            return "<i style='background:" + attr((cl && cl.hex) || '#ccc') + "'></i>";
          }).join('') + '</span>' : '') +
          '</article>';
      }).join('') : "<p class='hint'>No active products to preview.</p>") + '</div></div>' +
      "<footer class='pv__ft'><b>" + esc(b.siteName) + '</b><span>' + esc(b.tagline) + '</span>' +
        "<span class='pv__fl'>" + (doc.navigation.footer || []).map(function (col) {
          return '<span>' + esc(col.label) + '</span>';
        }).join('') + '</span></footer>' +
      '</div>';
  }

  function stage() {
    var wid = DEVICES[TC.device];
    return "<div class='tc__stage' id='tcStage'" +
      (wid ? " style='max-width:" + wid + "px'" : '') + '>' + previewHtml() + '</div>';
  }

  function rightPane() {
    var th = CMS.draft().theme;
    var builtins = CMS.themes().filter(function (t) { return t.builtin; });
    return "<div class='grp'><div class='grp__h'><b>Base theme</b></div><div class='grp__b'>" +
      "<p class='hint'>Switching replaces the colours, type and layout of your draft.</p>" +
      builtins.map(function (t) {
        return "<button class='tc__pre" + (CMS.draft().themeId === t.id ? ' is-on' : '') +
          "' type='button' data-tcpre='" + attr(t.id) + "'>" +
          "<span class='thm__sw'>" + swatchStrip(t.config) + '</span>' +
          '<b>' + esc(t.name) + '</b></button>';
      }).join('') + '</div></div>' +
      "<div class='grp'><div class='grp__h'><b>Advanced colours</b></div><div class='grp__b'>" +
      ADVANCED.map(function (p) { return colorRow(p[0], p[1], th.colors[p[0]]); }).join('') +
      '</div></div>' +
      "<div class='grp'><div class='grp__h'><b>Reset</b></div><div class='grp__b'>" +
      "<p class='hint'>Puts one group back to the values this theme shipped with.</p>" +
      "<div class='rowz__a'>" + GROUPS.filter(function (g) { return g.k !== 'branding'; }).map(function (g) {
        return "<button class='abtn abtn--sm abtn--ghost' type='button' data-tcrst='" + attr(g.k) + "'>" +
          esc(g.t) + '</button>';
      }).join('') + '</div></div></div>';
  }

  VIEWS.customize = {
    title: 'Customize',
    sub: 'Edit the live design, preview it at any width, publish when it is right.',
    perm: 'themes',
    render: function () {
      var th = CMS.themeById(CMS.draft().themeId);
      var g = GROUPS.filter(function (x) { return x.k === TC.group; })[0] || GROUPS[1];
      return "<style id='tcVars'>" + previewVars() + '</style>' +
        "<div class='tc'>" +
          "<div class='tc__l'>" +
            "<div class='tc__th'>" + icon('palette') + '<b>' + esc(th ? th.name : 'Theme') + '</b>' +
              "<a class='backl' href='#/themes'>All themes</a></div>" +
            "<nav class='tc__nav'>" + GROUPS.map(function (x) {
              return "<button class='" + (x.k === TC.group ? 'is-on' : '') + "' type='button' data-tcg='" +
                attr(x.k) + "'>" + icon(x.i) + esc(x.t) + '</button>';
            }).join('') + '</nav>' +
            "<div class='tc__ctl' id='tcCtl'><h3 class='grp__sh'>" + esc(g.t) + '</h3>' +
              controls(TC.group) + '</div>' +
          '</div>' +
          "<div class='tc__c'>" +
            "<div class='tc__bar'>" +
              "<div class='tc__dev' role='group' aria-label='Preview width'>" +
                Object.keys(DEVICES).map(function (k) {
                  return "<button class='" + (TC.device === k ? 'is-on' : '') + "' type='button' data-tcdev='" +
                    k + "' aria-pressed='" + (TC.device === k ? 'true' : 'false') + "'>" +
                    esc(k.charAt(0).toUpperCase() + k.slice(1)) + '</button>';
                }).join('') +
              '</div>' +
              "<span class='tc__w'>" + (DEVICES[TC.device] ? DEVICES[TC.device] + 'px' : 'Full width') + '</span>' +
              "<button class='abtn abtn--sm' type='button' data-tcfull>Open in storefront</button>" +
            '</div>' + stage() +
          '</div>' +
          "<div class='tc__r'>" + rightPane() + '</div>' +
        '</div>';
    },
    mount: function (c, root) {
      /* Repaint the preview only. Re-rendering the whole view on every keystroke
         would throw away focus and the caret position in the control the
         operator is still typing into. */
      function paint() {
        var st = qs('#tcStage', root), vars = qs('#tcVars', root);
        if (vars) vars.textContent = previewVars();
        if (st) st.innerHTML = previewHtml();
      }
      function repaintControls() {
        var box = qs('#tcCtl', root);
        var g = GROUPS.filter(function (x) { return x.k === TC.group; })[0];
        if (box) box.innerHTML = "<h3 class='grp__sh'>" + esc(g.t) + '</h3>' + controls(TC.group);
        qsa('.tc__nav button', root).forEach(function (btn) {
          btn.classList.toggle('is-on', btn.getAttribute('data-tcg') === TC.group);
        });
      }

      on(root, 'click', '[data-tcg]', function (e, t) {
        TC.group = t.getAttribute('data-tcg');
        repaintControls();
      });

      on(root, 'click', '[data-tcdev]', function (e, t) {
        TC.device = t.getAttribute('data-tcdev');
        var st = qs('#tcStage', root), lab = qs('.tc__w', root);
        if (st) st.style.maxWidth = DEVICES[TC.device] ? DEVICES[TC.device] + 'px' : '';
        if (lab) lab.textContent = DEVICES[TC.device] ? DEVICES[TC.device] + 'px' : 'Full width';
        qsa('[data-tcdev]', root).forEach(function (b) {
          var isOn = b.getAttribute('data-tcdev') === TC.device;
          b.classList.toggle('is-on', isOn);
          b.setAttribute('aria-pressed', String(isOn));
        });
      });

      on(root, 'click', '[data-tcfull]', function () {
        CMS.setPreview(true);
        w.open('../index.html', '_blank');
        U.info('Preview opened', 'The storefront opened in a new tab with your draft applied.');
      });

      /* colour inputs — live while dragging, one draft write per settle */
      var writeColor = A.debounce(function (k, v) {
        CMS.saveThemeConfig({ colors: (function () { var o = {}; o[k] = v; return o; })() });
      }, 220);
      on(root, 'input', '[data-c]', function (e, t) {
        var k = t.getAttribute('data-c'), v = t.value;
        var codeEl = t.parentNode.querySelector('code');
        if (codeEl) codeEl.textContent = v;
        CMS.draft().theme.colors[k] = v;
        paint();
        writeColor(k, v);
      });

      var writeRange = A.debounce(function (path, v) {
        var bits = path.split('.'), patch = {};
        patch[bits[0]] = (function () { var o = {}; o[bits[1]] = v; return o; })();
        CMS.saveThemeConfig(patch);
      }, 200);
      on(root, 'input', '[data-r]', function (e, t) {
        var path = t.getAttribute('data-r'), bits = path.split('.');
        var v = Number(t.value);
        var lab = t.parentNode.querySelector('.f__val');
        if (lab) lab.textContent = t.value + (path.indexOf('Spacing') > -1 ? 'em'
          : path.indexOf('scale') > -1 ? '×'
          : path.indexOf('lineHeight') > -1 ? '' : 'px');
        CMS.draft().theme[bits[0]][bits[1]] = v;
        paint();
        writeRange(path, v);
      });

      /* text / select controls: branding writes to the document, everything
         else into the theme config */
      function commit(t) {
        var k = t.getAttribute('data-k'), v = t.value;
        if (k.indexOf('branding.') === 0) {
          var key = k.slice(9);
          if (key === 'logoWidth') v = Number(v) || 32;
          /* Renaming the store also carries the name through the SEO title,
             the description and any copy that quotes it, so it goes through
             renameStore rather than a plain field write. */
          if (key === 'siteName') {
            var res = CMS.renameStore(v, 'Store renamed');
            if (res && res.touched.length) {
              U.ok('Store renamed to ' + res.to,
                res.touched.length + ' other field' +
                (res.touched.length === 1 ? '' : 's') +
                ' that quoted the old name were updated to match.');
            }
          } else {
            CMS.setDoc('branding.' + key, v, 'Branding changed');
          }
          CMS.applyBranding(d);
          w.ADMIN.paintBrand();
          paint();
          return;
        }
        if (k.indexOf('social.') === 0) {
          var sb = k.split('.');
          CMS.setDoc('branding.social.' + sb[1] + '.' + sb[2], v, 'Social links changed');
          return;
        }
        var bits = k.split('.'), num = ['baseSize', 'scale', 'lineHeight', 'headingSpacing',
          'headingWeight', 'bodyWeight', 'radius', 'padY', 'padX', 'weight', 'width', 'gutter'];
        var patch = {};
        patch[bits[0]] = (function () {
          var o = {}; o[bits[1]] = num.indexOf(bits[1]) > -1 ? Number(v) : v; return o;
        })();
        CMS.saveThemeConfig(patch);
        paint();
      }
      on(root, 'change', '[data-k]', function (e, t) { commit(t); });
      on(root, 'input', '.ta[data-k]', A.debounce(function (e, t) { commit(t); }, 400));

      P.wireToggles(root, function (k, val) {
        if (k.indexOf('ann.') === 0) {
          CMS.setDoc('announcements.' + k.slice(4) + '.enabled', val, 'Announcement bar changed');
          paint();
          return;
        }
        var bits = k.split('.'), patch = {};
        patch[bits[0]] = (function () { var o = {}; o[bits[1]] = val; return o; })();
        CMS.saveThemeConfig(patch);
        paint();
      });

      on(root, 'click', '[data-annedit]', function (e, t) {
        var id = t.getAttribute('data-annedit');
        var list = CMS.getDoc('announcements', []);
        var i = -1;
        list.forEach(function (a, ix) { if (a.id === id) i = ix; });
        if (i < 0) return;
        U.modal({
          title: 'Edit announcement',
          body: field({ k: 'atext', label: 'Text', value: list[i].text }) +
            field({ k: 'ahref', label: 'Link', value: list[i].href }),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-saveann>Save</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-saveann]', function () {
              var box = h.el.querySelector('[data-mb]');
              CMS.setDoc('announcements.' + i + '.text', qs("[data-k='atext']", box).value, 'Announcement edited');
              CMS.setDoc('announcements.' + i + '.href', qs("[data-k='ahref']", box).value, 'Announcement edited');
              h.close();
              U.ok('Announcement updated');
              repaintControls();
              paint();
            });
          }
        });
      });

      /* Requirement 24 names Upload Image as a button that must work. There is
         no server here, so the file is read into a data URL and stored in the
         draft — the same value the storefront renders. */
      on(root, 'click', '[data-upl]', function (e, t) {
        var slot = t.getAttribute('data-upl');
        var inp = d.createElement('input');
        inp.type = 'file';
        inp.accept = 'image/png,image/jpeg,image/svg+xml,image/webp';
        inp.addEventListener('change', function () {
          var f = inp.files && inp.files[0];
          if (!f) return;
          if (f.size > 400 * 1024) {
            U.err('That file is too large', 'Logos are stored in the browser here, so keep them under 400 KB.');
            return;
          }
          var fr = new w.FileReader();
          fr.onload = function () {
            CMS.setDoc('branding.' + slot, String(fr.result), 'Logo uploaded');
            CMS.applyBranding(d);
            w.ADMIN.paintBrand();
            U.ok(slot === 'logo' ? 'Logo updated' : 'Favicon updated', 'Publish to put it on the live store.');
            repaintControls();
            paint();
          };
          fr.readAsDataURL(f);
        });
        inp.click();
      });

      on(root, 'click', '[data-clrlogo]', function () {
        CMS.setDoc('branding.logo', '', 'Logo removed');
        CMS.applyBranding(d);
        w.ADMIN.paintBrand();
        repaintControls();
        paint();
      });

      on(root, 'click', '[data-tcpre]', function (e, t) {
        var id = t.getAttribute('data-tcpre');
        U.confirm({ title: 'Switch to ' + CMS.themeById(id).name + '?',
          body: 'Colours, typography and layout in your draft are replaced. Content is untouched.',
          confirm: 'Switch theme' }).then(function (ok) {
          if (!ok) return;
          CMS.applyTheme(id);
          w.ADMIN.render();
        });
      });

      on(root, 'click', '[data-tcrst]', function (e, t) {
        var g = t.getAttribute('data-tcrst');
        var base = CMS.draft().theme.base || 'default';
        var preset = CMS.THEME_PRESETS[base] || CMS.THEME_PRESETS.default;
        if (!preset[g]) return;
        var patch = {};
        patch[g] = CMS.clone(preset[g]);
        CMS.saveThemeConfig(patch);
        U.ok('Reset', g + ' is back to the theme default.');
        w.ADMIN.render();
      });
    }
  };

  /* ======================================================================
     3. HOMEPAGE BUILDER  (#/pages)
     The section list here is the list views.js renders, in this order, with
     these settings. Reordering a row moves the real section on the shop.
     ====================================================================== */

  var KINDS = {
    hero: { name: 'Hero carousel', s: { autoplay: true, interval: 6000 } },
    trust: { name: 'Trust strip', s: {} },
    categories: { name: 'Shop by category', s: { heading: 'Shop by category', eyebrow: 'Departments' } },
    promoSplit: { name: 'Promotional banners', s: {} },
    newArrivals: { name: 'New arrivals', s: { heading: 'New arrivals', eyebrow: 'Just landed', limit: 12, cta: 'View all', ctaHref: '#/new' } },
    bestSellers: { name: 'Best sellers', s: { heading: 'Best sellers', eyebrow: 'Proven', limit: 8, cta: 'View all', ctaHref: '#/c/men?sort=popular' } },
    trending: { name: 'Trending now', s: { heading: 'Trending now', eyebrow: 'This week', limit: 12, cta: 'See the list', ctaHref: '#/trending' } },
    deals: { name: 'Deal of the day', s: { heading: 'Deal of the day', eyebrow: 'Ends tonight', limit: 8 } },
    collections: { name: 'Featured collections', s: { heading: 'Collections', eyebrow: 'Curated' } },
    recommended: { name: 'Recommended for you', s: { heading: 'Recommended', eyebrow: 'Picked for you', limit: 8 } },
    story: { name: 'Brand story', s: { heading: 'Built on the corner', body: '' } },
    testimonials: { name: 'Customer reviews', s: { heading: 'What people say', eyebrow: 'Reviews' } },
    brands: { name: 'Brand logos', s: {} },
    app: { name: 'App promo', s: { heading: 'Get the app' } },
    newsletter: { name: 'Newsletter', s: { heading: 'Join the list', body: '' } },
    recentlyViewed: { name: 'Recently viewed', s: { heading: 'Recently viewed' } }
  };
  var SFIELDS = {
    heading: { label: 'Heading' },
    eyebrow: { label: 'Eyebrow', hint: 'Small label above the heading' },
    body: { label: 'Body copy', type: 'textarea', rows: 2 },
    cta: { label: 'Link label' },
    ctaHref: { label: 'Link target', placeholder: '#/c/men' },
    limit: { label: 'Products to show', type: 'number', min: 2, max: 24 },
    interval: { label: 'Slide interval', type: 'number', suffix: 'ms', min: 2000, max: 15000, step: 500 }
  };

  function sections() { return CMS.getDoc('homepage', []); }
  function saveSections(list, label) { CMS.setDoc('homepage', list, label || 'Homepage changed'); }
  function moveIn(list, from, to) {
    if (to < 0 || to >= list.length) return list;
    var item = list.splice(from, 1)[0];
    list.splice(to, 0, item);
    return list;
  }

  function builderRows() {
    var list = sections();
    if (!list.length) {
      return empty('layers', 'No sections on the homepage',
        'Add one to start building, or restore the default layout.',
        "<button class='abtn abtn--pri' type='button' data-secadd>Add a section</button>");
    }
    return list.map(function (s, i) {
      var kind = KINDS[s.key] || { name: s.key };
      var keys = Object.keys(s.settings || {});
      return "<div class='rowz rowz--drag" + (s.visible === false ? ' is-off' : '') +
        "' draggable='true' data-secrow='" + attr(s.id) + "' data-secix='" + i + "'>" +
        "<span class='rowz__g' aria-hidden='true'>" + icon('grip') + '</span>' +
        "<span class='rowz__t'><b>" + esc(s.name || kind.name) +
          (s.visible === false ? " <span class='pill pill--muted'>Hidden</span>" : '') +
          (s.locked ? " <span class='pill pill--muted'>Locked</span>" : '') + '</b>' +
          "<span class='rowz__x'>" + esc(s.key) +
          (keys.length ? ' · ' + keys.length + ' setting' + (keys.length === 1 ? '' : 's') : '') +
          ((s.settings || {}).heading ? ' · “' + esc(A.truncate(s.settings.heading, 30)) + '”' : '') +
          '</span></span>' +
        "<span class='rowz__a'>" +
          "<button class='ad__ic ad__ic--sm' type='button' data-secup='" + i +
            "' aria-label='Move " + attr(s.name) + " up'" + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
          "<button class='ad__ic ad__ic--sm' type='button' data-secdn='" + i +
            "' aria-label='Move " + attr(s.name) + " down'" + (i === list.length - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
          "<button class='ad__ic ad__ic--sm' type='button' data-secvis='" + attr(s.id) +
            "' aria-label='" + (s.visible === false ? 'Show' : 'Hide') + ' ' + attr(s.name) + "'>" +
            icon(s.visible === false ? 'eyeoff' : 'eye') + '</button>' +
          (keys.length ? "<button class='abtn abtn--sm abtn--ghost' type='button' data-secedit='" +
            attr(s.id) + "'>Edit</button>" : '') +
          (s.locked ? '' : "<button class='ad__ic ad__ic--sm' type='button' data-secdel='" + attr(s.id) +
            "' aria-label='Remove " + attr(s.name) + "'>" + icon('trash') + '</button>') +
        '</span></div>';
    }).join('');
  }

  function pagesTab() {
    var pages = [
      { t: 'About us', u: '#/info/about' }, { t: 'Contact', u: '#/info/contact' },
      { t: 'Shipping policy', u: '#/info/shipping' }, { t: 'Returns & exchanges', u: '#/info/returns' },
      { t: 'Size guide', u: '#/info/size-guide' }, { t: 'Privacy policy', u: '#/info/privacy' },
      { t: 'Terms of service', u: '#/info/terms' }, { t: 'Track order', u: '#/track' },
      { t: 'Offers', u: '#/offers' }
    ];
    return card('Storefront pages',
      "<div class='tw'><table class='tbl'><thead><tr><th>Page</th><th>URL</th><th>Status</th>" +
      "<th class='tbl__r'>Actions</th></tr></thead><tbody>" +
      pages.map(function (p) {
        return '<tr><td><b>' + esc(p.t) + '</b></td><td><code>' + esc(p.u) + '</code></td>' +
          "<td><span class='pill pill--ok'>Published</span></td>" +
          "<td class='tbl__r'><a class='abtn abtn--sm abtn--ghost' href='../index.html" + attr(p.u) +
          "' target='_blank' rel='noopener'>View</a></td></tr>";
      }).join('') + '</tbody></table></div>',
      { sub: 'These pages ship with the storefront. Their copy lives in the storefront views; ' +
        'their titles and meta descriptions are editable under Settings → SEO.', flush: true });
  }

  VIEWS.pages = {
    title: 'Pages',
    sub: 'Build the homepage section by section, and see every storefront page.',
    perm: 'themes',
    render: function (c) {
      var tab = c.query.tab === 'pages' ? 'pages' : 'home';
      var list = sections();
      var head = tabs([
        { k: 'home', t: 'Homepage', n: list.length },
        { k: 'pages', t: 'Pages', n: 9 }
      ], tab, 'ptab');
      if (tab === 'pages') return head + pagesTab();

      var hidden = list.filter(function (s) { return s.visible === false; }).length;
      return head + card('Homepage sections', builderRows(), {
        sub: 'Drag a row, or use the arrows, to reorder. ' + list.length + ' section' +
          (list.length === 1 ? '' : 's') + (hidden ? ', ' + hidden + ' hidden' : '') +
          ' — this is the order shoppers see.',
        actions: "<button class='abtn abtn--sm' type='button' data-secadd>Add section</button>" +
          "<button class='abtn abtn--sm abtn--ghost' type='button' data-secreset>Restore default</button>",
        flush: !!list.length
      }) +
      card('Preview', "<p class='hint'>The homepage renders these sections in this order. " +
        'Open the storefront in preview mode to walk through the draft.</p>' +
        "<div class='rowz__a'><button class='abtn abtn--sm' type='button' data-secprev>Preview homepage</button>" +
        "<a class='abtn abtn--sm abtn--ghost' href='#/customize'>Open the customizer</a></div>");
    },
    mount: function (c, root) {
      function refresh() { w.ADMIN.render(); }

      on(root, 'click', '[data-ptab]', function (e, t) { setQuery({ tab: t.getAttribute('data-ptab') }); });

      on(root, 'click', '[data-secup]', function (e, t) {
        var i = Number(t.getAttribute('data-secup'));
        saveSections(moveIn(sections(), i, i - 1), 'Homepage reordered');
        refresh();
      });
      on(root, 'click', '[data-secdn]', function (e, t) {
        var i = Number(t.getAttribute('data-secdn'));
        saveSections(moveIn(sections(), i, i + 1), 'Homepage reordered');
        refresh();
      });

      on(root, 'click', '[data-secvis]', function (e, t) {
        var id = t.getAttribute('data-secvis'), list = sections();
        list.forEach(function (s) { if (s.id === id) s.visible = s.visible === false; });
        saveSections(list, 'Homepage section visibility changed');
        refresh();
      });

      on(root, 'click', '[data-secdel]', function (e, t) {
        var id = t.getAttribute('data-secdel'), list = sections();
        var sec = list.filter(function (s) { return s.id === id; })[0];
        U.confirm({ title: 'Remove ' + sec.name + '?',
          body: 'The section comes off the homepage. You can add it back at any time.',
          confirm: 'Remove', danger: true }).then(function (yes) {
          if (!yes) return;
          saveSections(list.filter(function (s) { return s.id !== id; }), 'Homepage section removed');
          U.ok('Section removed');
          refresh();
        });
      });

      on(root, 'click', '[data-secedit]', function (e, t) {
        var id = t.getAttribute('data-secedit'), list = sections();
        var ix = -1;
        list.forEach(function (s, i) { if (s.id === id) ix = i; });
        if (ix < 0) return;
        var sec = list[ix], st = sec.settings || {};
        var body = field({ k: '__name', label: 'Section name', value: sec.name,
          hint: 'Shown here in the builder, not on the storefront' });
        Object.keys(st).forEach(function (k) {
          if (typeof st[k] === 'boolean') { body += toggle('s.' + k, SFIELDS[k] ? SFIELDS[k].label : k, st[k]); return; }
          var meta = SFIELDS[k] || { label: k };
          body += field({ k: 's.' + k, label: meta.label, type: meta.type, rows: meta.rows,
            min: meta.min, max: meta.max, step: meta.step, suffix: meta.suffix,
            placeholder: meta.placeholder, hint: meta.hint, value: st[k] });
        });
        U.modal({
          title: 'Edit ' + sec.name,
          body: body,
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-savesec>Save section</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-savesec]', function () {
              var box = h.el.querySelector('[data-mb]');
              var nm = qs("[data-k='__name']", box);
              if (nm && nm.value.trim()) CMS.setDoc('homepage.' + ix + '.name', nm.value.trim(), 'Homepage section renamed');
              qsa('[data-k]', box).forEach(function (inp) {
                var k = inp.getAttribute('data-k');
                if (k.indexOf('s.') !== 0) return;
                var key = k.slice(2), v = inp.value;
                if (typeof st[key] === 'number') v = Number(v) || 0;
                CMS.setDoc('homepage.' + ix + '.settings.' + key, v, 'Homepage section edited');
              });
              qsa('[data-t]', box).forEach(function (inp) {
                var key = inp.getAttribute('data-t').slice(2);
                CMS.setDoc('homepage.' + ix + '.settings.' + key, !!inp.checked, 'Homepage section edited');
              });
              h.close();
              U.ok('Section updated', 'Preview the homepage, then publish.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-secadd]', function () {
        var used = {};
        sections().forEach(function (s) { used[s.key] = 1; });
        var opts = Object.keys(KINDS).map(function (k) {
          return { v: k, t: KINDS[k].name + (used[k] ? ' (already on the page)' : '') };
        });
        U.modal({
          title: 'Add a section',
          body: "<p class='hint'>Sections are rendered by the storefront in the order shown in the builder. " +
            'A new section lands at the bottom — drag it where you want it.</p>' +
            field({ k: 'kind', label: 'Section', type: 'select', value: 'newArrivals', opts: opts }),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-addsec>Add section</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-addsec]', function () {
              var box = h.el.querySelector('[data-mb]');
              var key = qs("[data-k='kind']", box).value, kind = KINDS[key];
              var list = sections();
              list.push({ id: CMS.uid('sec'), key: key, name: kind.name, visible: true,
                locked: false, settings: CMS.clone(kind.s) });
              saveSections(list, 'Homepage section added');
              h.close();
              U.ok(kind.name + ' added', 'It is at the bottom of the homepage.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-secreset]', function () {
        U.confirm({ title: 'Restore the default homepage?',
          body: 'Your section order, headings and hidden sections are replaced by the layout the store shipped with.',
          confirm: 'Restore', danger: true }).then(function (ok) {
          if (!ok) return;
          saveSections(CMS.defaultHomepage(), 'Homepage restored to default');
          U.ok('Homepage restored');
          refresh();
        });
      });

      on(root, 'click', '[data-secprev]', function () {
        CMS.setPreview(true);
        w.open('../index.html', '_blank');
        U.info('Preview opened', 'The homepage opened in a new tab with your draft sections.');
      });

      /* Drag and drop. The arrows above do the same job for keyboard and
         touch, so nothing here is the only route to reordering. */
      var dragIx = null;
      qsa('[data-secrow]', root).forEach(function (row) {
        row.addEventListener('dragstart', function (e) {
          dragIx = Number(row.getAttribute('data-secix'));
          row.classList.add('is-drag');
          if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragIx)); }
        });
        row.addEventListener('dragend', function () {
          row.classList.remove('is-drag');
          qsa('.rowz--over', root).forEach(function (r) { r.classList.remove('rowz--over'); });
        });
        row.addEventListener('dragover', function (e) {
          e.preventDefault();
          if (dragIx === null) return;
          row.classList.add('rowz--over');
        });
        row.addEventListener('dragleave', function () { row.classList.remove('rowz--over'); });
        row.addEventListener('drop', function (e) {
          e.preventDefault();
          row.classList.remove('rowz--over');
          var to = Number(row.getAttribute('data-secix'));
          if (dragIx === null || to === dragIx) return;
          saveSections(moveIn(sections(), dragIx, to), 'Homepage reordered');
          dragIx = null;
          refresh();
        });
      });
    }
  };

  /* ======================================================================
     4. NAVIGATION  (#/navigation)
     Header and footer menus, two levels deep. app.js builds the storefront
     chrome from these arrays.
     ====================================================================== */

  function navList(where) { return CMS.getDoc('navigation.' + where, []); }
  function saveNav(where, list, label) {
    CMS.setDoc('navigation.' + where, list, label || 'Navigation changed');
  }

  function navRow(item, where, path, depth, last) {
    var kids = item.children || [];
    return "<div class='rowz rowz--drag" + (depth ? ' rowz--kid' : '') +
      "' data-navrow='" + attr(path) + "'>" +
      "<span class='rowz__g' aria-hidden='true'>" + icon(depth ? 'chev' : 'grip') + '</span>' +
      "<span class='rowz__t'><b>" + esc(item.label) +
        (item.mega ? " <span class='pill pill--info'>Mega menu</span>" : '') +
        (item.hot ? " <span class='pill pill--warn'>Highlighted</span>" : '') + '</b>' +
        "<span class='rowz__x'>" + esc(item.url || 'no link — heading only') +
        (kids.length ? ' · ' + kids.length + ' child item' + (kids.length === 1 ? '' : 's') : '') +
        '</span></span>' +
      "<span class='rowz__a'>" +
        "<button class='ad__ic ad__ic--sm' type='button' data-navup='" + attr(path) +
          "' aria-label='Move up'" + (path.split('.').pop() === '0' ? ' disabled' : '') + '>' + icon('up') + '</button>' +
        "<button class='ad__ic ad__ic--sm' type='button' data-navdn='" + attr(path) +
          "' aria-label='Move down'" + (last ? ' disabled' : '') + '>' + icon('down') + '</button>' +
        (depth ? '' : "<button class='abtn abtn--sm abtn--ghost' type='button' data-navkid='" + attr(path) +
          "'>Add child</button>") +
        "<button class='abtn abtn--sm abtn--ghost' type='button' data-navedit='" + attr(path) + "'>Edit</button>" +
        "<button class='ad__ic ad__ic--sm' type='button' data-navdel='" + attr(path) +
          "' aria-label='Delete " + attr(item.label) + "'>" + icon('trash') + '</button>' +
      '</span></div>' +
      kids.map(function (k, i) {
        return navRow(k, where, path + '.children.' + i, depth + 1, i === kids.length - 1);
      }).join('');
  }

  function navPane(where) {
    var list = navList(where);
    if (!list.length) {
      return empty('link', 'No menu items yet', 'Add the first item to build this menu.',
        "<button class='abtn abtn--pri' type='button' data-navadd='" + where + "'>Add item</button>");
    }
    return list.map(function (it, i) {
      return navRow(it, where, where + '.' + i, 0, i === list.length - 1);
    }).join('');
  }

  function navItemForm(item) {
    item = item || { label: '', url: '', mega: false, hot: false };
    return field({ k: 'nlabel', label: 'Label', value: item.label, placeholder: 'Men' }) +
      field({ k: 'nurl', label: 'Link', value: item.url, placeholder: '#/c/men',
        hint: 'Leave empty for a heading that only opens its children' }) +
      toggle('nmega', 'Open the category mega menu', !!item.mega,
        'Header items only — shows the full department panel on hover') +
      toggle('nhot', 'Highlight this item', !!item.hot, 'Draws the eye, for sales and offers');
  }

  function readNavForm(box) {
    return {
      label: qs("[data-k='nlabel']", box).value.trim(),
      url: qs("[data-k='nurl']", box).value.trim(),
      mega: !!qs("[data-t='nmega']", box).checked,
      hot: !!qs("[data-t='nhot']", box).checked
    };
  }

  /* Paths look like 'header.2.children.1'. Resolving the parent array and the
     index separately is what lets one set of handlers edit both levels. */
  function resolveNav(path) {
    var bits = path.split('.'), where = bits.shift();
    var list = navList(where), arr = list, ix = Number(bits.shift());
    while (bits.length) {
      arr = arr[ix].children;
      bits.shift();
      ix = Number(bits.shift());
    }
    return { where: where, root: list, arr: arr, ix: ix, item: arr[ix] };
  }

  VIEWS.navigation = {
    title: 'Navigation',
    sub: 'The header menu, the mega menus and the footer link columns.',
    perm: 'themes',
    render: function (c) {
      var where = c.query.menu === 'footer' ? 'footer' : 'header';
      return tabs([
        { k: 'header', t: 'Header menu', n: navList('header').length },
        { k: 'footer', t: 'Footer columns', n: navList('footer').length }
      ], where, 'nmenu') +
      card(where === 'header' ? 'Header menu' : 'Footer columns', navPane(where), {
        sub: where === 'header'
          ? 'Top-level items appear in the header. Turn on the mega menu for department items.'
          : 'Each top-level item is a footer column; its children are the links inside it.',
        actions: "<button class='abtn abtn--sm' type='button' data-navadd='" + where + "'>Add item</button>" +
          "<button class='abtn abtn--sm abtn--ghost' type='button' data-navreset>Restore default</button>",
        flush: !!navList(where).length
      });
    },
    mount: function (c, root) {
      var where = c.query.menu === 'footer' ? 'footer' : 'header';
      function refresh() { w.ADMIN.render(); }

      on(root, 'click', '[data-nmenu]', function (e, t) { setQuery({ menu: t.getAttribute('data-nmenu') }); });

      on(root, 'click', '[data-navadd]', function (e, t) {
        var w2 = t.getAttribute('data-navadd');
        U.modal({
          title: 'Add menu item',
          body: navItemForm(),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-navsave>Add item</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-navsave]', function () {
              var v = readNavForm(h.el.querySelector('[data-mb]'));
              if (!v.label) { U.err('A menu item needs a label'); return; }
              var list = navList(w2);
              list.push({ id: CMS.uid('nav'), label: v.label, url: v.url, mega: v.mega,
                hot: v.hot, children: [] });
              saveNav(w2, list, 'Menu item added');
              h.close();
              U.ok('Menu item added', v.label + ' is in the ' + w2 + ' menu.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-navkid]', function (e, t) {
        var path = t.getAttribute('data-navkid'), r = resolveNav(path);
        U.modal({
          title: 'Add an item under ' + r.item.label,
          body: navItemForm(),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-navsave>Add item</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-navsave]', function () {
              var v = readNavForm(h.el.querySelector('[data-mb]'));
              if (!v.label) { U.err('A menu item needs a label'); return; }
              r.item.children = r.item.children || [];
              r.item.children.push({ id: CMS.uid('nav'), label: v.label, url: v.url, children: [] });
              saveNav(r.where, r.root, 'Nested menu item added');
              h.close();
              U.ok('Item added', v.label + ' sits under ' + r.item.label + '.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-navedit]', function (e, t) {
        var path = t.getAttribute('data-navedit'), r = resolveNav(path);
        U.modal({
          title: 'Edit ' + r.item.label,
          body: navItemForm(r.item),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-navsave>Save</button>",
          onMount: function (h) {
            on(h.el, 'click', '[data-navsave]', function () {
              var v = readNavForm(h.el.querySelector('[data-mb]'));
              if (!v.label) { U.err('A menu item needs a label'); return; }
              r.item.label = v.label;
              r.item.url = v.url;
              r.item.mega = v.mega;
              r.item.hot = v.hot;
              saveNav(r.where, r.root, 'Menu item edited');
              h.close();
              U.ok('Menu item updated');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-navdel]', function (e, t) {
        var path = t.getAttribute('data-navdel'), r = resolveNav(path);
        var kids = (r.item.children || []).length;
        U.confirm({
          title: 'Delete ' + r.item.label + '?',
          body: kids
            ? 'This removes the item and its ' + kids + ' child link' + (kids === 1 ? '' : 's') + '.'
            : 'The link comes off the menu.',
          confirm: 'Delete', danger: true
        }).then(function (ok) {
          if (!ok) return;
          r.arr.splice(r.ix, 1);
          saveNav(r.where, r.root, 'Menu item deleted');
          U.ok('Menu item deleted');
          refresh();
        });
      });

      on(root, 'click', '[data-navup]', function (e, t) {
        var r = resolveNav(t.getAttribute('data-navup'));
        moveIn(r.arr, r.ix, r.ix - 1);
        saveNav(r.where, r.root, 'Menu reordered');
        refresh();
      });
      on(root, 'click', '[data-navdn]', function (e, t) {
        var r = resolveNav(t.getAttribute('data-navdn'));
        moveIn(r.arr, r.ix, r.ix + 1);
        saveNav(r.where, r.root, 'Menu reordered');
        refresh();
      });

      on(root, 'click', '[data-navreset]', function () {
        U.confirm({ title: 'Restore the default ' + where + ' menu?',
          body: 'Your changes to this menu are replaced by the menu the store shipped with.',
          confirm: 'Restore', danger: true }).then(function (ok) {
          if (!ok) return;
          saveNav(where, CMS.defaultNavigation()[where], 'Menu restored to default');
          U.ok('Menu restored');
          refresh();
        });
      });
    }
  };

  /* ======================================================================
     5. BANNERS  (#/banners)
     Hero slides and promotional tiles: desktop and mobile art, copy, a CTA,
     a schedule and an order. The storefront reads the same list.
     ====================================================================== */

  var PLACEMENTS = [
    { k: 'hero', t: 'Hero carousel', hint: 'Full-width slides at the top of the homepage' },
    { k: 'promo', t: 'Promo tiles', hint: 'The split banners further down the homepage' }
  ];

  function banners() { return CMS.getDoc('banners', []); }
  function saveBanners(list, label) { CMS.setDoc('banners', list, label || 'Banners changed'); }

  /* A banner can be enabled but out of its window, which is a different thing
     from being switched off — the operator needs to see which. */
  function banState(b) {
    var t = Date.now();
    if (b.enabled === false) return { key: 'off', label: 'Disabled', tone: 'muted' };
    if (b.start && t < b.start) return { key: 'sched', label: 'Scheduled', tone: 'info' };
    if (b.end && t > b.end) return { key: 'done', label: 'Expired', tone: 'warn' };
    return { key: 'live', label: 'Live', tone: 'ok' };
  }

  function banCard(b, i, total) {
    var st = banState(b);
    var art = b.image
      ? "<img src='" + attr(b.image) + "' alt='' loading='lazy'>"
      : "<span class='ban__gr' style='background:linear-gradient(120deg," +
        attr(b.a || '#0C3B2E') + ',' + attr(b.b || '#14523E') + ")'></span>";
    return "<article class='ban' data-banrow='" + attr(b.id) + "'>" +
      "<span class='ban__art' aria-hidden='true'>" + art +
        (b.mobileImage ? "<i class='ban__m' title='Has a mobile image'>" + icon('menu') + '</i>' : '') +
      '</span>' +
      "<div class='ban__i'>" +
        "<b class='ban__t'>" + esc(b.title || 'Untitled banner') +
          " <span class='pill pill--" + st.tone + "'>" + esc(st.label) + '</span></b>' +
        "<span class='ban__s'>" + esc(A.truncate(b.subtitle || '', 74)) + '</span>' +
        "<span class='ban__m2'>" + esc(b.cta || 'no button') + ' → ' + esc(b.ctaHref || '—') +
          ' · ' + esc(A.dt(b.start)) + ' to ' + esc(A.dt(b.end)) + '</span>' +
      '</div>' +
      "<div class='ban__a'>" +
        "<button class='ad__ic ad__ic--sm' type='button' data-banup='" + attr(b.id) +
          "' aria-label='Move up'" + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
        "<button class='ad__ic ad__ic--sm' type='button' data-bandn='" + attr(b.id) +
          "' aria-label='Move down'" + (i === total - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' +
        "<button class='ad__ic ad__ic--sm' type='button' data-bantog='" + attr(b.id) +
          "' aria-label='" + (b.enabled === false ? 'Enable' : 'Disable') + " banner'>" +
          icon(b.enabled === false ? 'eyeoff' : 'eye') + '</button>' +
        "<button class='abtn abtn--sm abtn--ghost' type='button' data-banedit='" + attr(b.id) + "'>Edit</button>" +
        "<button class='ad__ic ad__ic--sm' type='button' data-bandel='" + attr(b.id) +
          "' aria-label='Delete banner'>" + icon('trash') + '</button>' +
      '</div></article>';
  }

  function banForm(b) {
    b = b || { title: '', subtitle: '', eyebrow: '', cta: 'Shop now', ctaHref: '#/c/men',
      image: '', mobileImage: '', a: '#0C3B2E', b: '#14523E', accent: '#FFB703',
      placement: 'hero', enabled: true, start: Date.now(), end: Date.now() + 30 * 86400000 };
    return "<div class='fgrid'>" +
      field({ k: 'btitle', label: 'Title', value: b.title, placeholder: 'The Monsoon Drop' }) +
      field({ k: 'beyebrow', label: 'Eyebrow', value: b.eyebrow, placeholder: 'New season' }) +
      '</div>' +
      field({ k: 'bsub', label: 'Subtitle', type: 'textarea', rows: 2, value: b.subtitle }) +
      "<div class='fgrid'>" +
      field({ k: 'bcta', label: 'Button label', value: b.cta }) +
      field({ k: 'bhref', label: 'Button link', value: b.ctaHref, placeholder: '#/c/men' }) +
      '</div>' +
      "<div class='fgrid'>" +
      field({ k: 'bplace', label: 'Placement', type: 'select', value: b.placement,
        opts: PLACEMENTS.map(function (p) { return { v: p.k, t: p.t }; }) }) +
      field({ k: 'bstart', label: 'Starts', type: 'date', value: A.dateInput(b.start) }) +
      field({ k: 'bend', label: 'Ends', type: 'date', value: A.dateInput(b.end) }) +
      '</div>' +
      "<h3 class='grp__sh'>Artwork</h3>" +
      "<p class='hint'>Give a desktop image and a mobile image so the crop is right on a phone " +
      'rather than a shrunken version of the wide art. With no image, the gradient below is used.</p>' +
      field({ k: 'bimg', label: 'Desktop image', value: b.image, placeholder: 'https://… or upload' }) +
      field({ k: 'bmimg', label: 'Mobile image', value: b.mobileImage, placeholder: 'https://… or upload' }) +
      "<div class='rowz__a'>" +
        "<button class='abtn abtn--sm' type='button' data-banupl='bimg'>Upload desktop</button>" +
        "<button class='abtn abtn--sm' type='button' data-banupl='bmimg'>Upload mobile</button>" +
      '</div>' +
      "<h3 class='grp__sh'>Gradient</h3>" +
      "<div class='cpicks'>" +
        colorRow('ba', 'From', b.a) + colorRow('bb', 'To', b.b) +
        colorRow('baccent', 'Accent', b.accent) +
      '</div>' +
      toggle('benabled', 'Enabled', b.enabled !== false);
  }

  function readBanForm(box) {
    return {
      title: qs("[data-k='btitle']", box).value.trim(),
      eyebrow: qs("[data-k='beyebrow']", box).value.trim(),
      subtitle: qs("[data-k='bsub']", box).value.trim(),
      cta: qs("[data-k='bcta']", box).value.trim(),
      ctaHref: qs("[data-k='bhref']", box).value.trim(),
      placement: qs("[data-k='bplace']", box).value,
      start: A.fromDateInput(qs("[data-k='bstart']", box).value),
      end: A.fromDateInput(qs("[data-k='bend']", box).value),
      image: qs("[data-k='bimg']", box).value.trim(),
      mobileImage: qs("[data-k='bmimg']", box).value.trim(),
      a: qs("[data-c='ba']", box).value,
      b: qs("[data-c='bb']", box).value,
      accent: qs("[data-c='baccent']", box).value,
      enabled: !!qs("[data-t='benabled']", box).checked
    };
  }

  /* Shared by Add and Edit: the upload buttons and the live colour codes. */
  function wireBanForm(h) {
    on(h.el, 'input', '[data-c]', function (e, t) {
      var codeEl = t.parentNode.querySelector('code');
      if (codeEl) codeEl.textContent = t.value;
    });
    on(h.el, 'click', '[data-banupl]', function (e, t) {
      var target = t.getAttribute('data-banupl');
      var inp = d.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/png,image/jpeg,image/webp';
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        if (f.size > 900 * 1024) {
          U.err('That image is too large', 'Banners are stored in the browser here, so keep them under 900 KB. ' +
            'For a real store, host the file and paste its URL instead.');
          return;
        }
        var fr = new w.FileReader();
        fr.onload = function () {
          var box = h.el.querySelector('[data-mb]');
          qs("[data-k='" + target + "']", box).value = String(fr.result);
          U.ok('Image attached', 'Save the banner to keep it.');
        };
        fr.readAsDataURL(f);
      });
      inp.click();
    });
  }

  VIEWS.banners = {
    title: 'Banners',
    sub: 'Hero slides and promo tiles, with their own artwork and schedule.',
    perm: 'themes',
    render: function (c) {
      var place = c.query.place === 'promo' ? 'promo' : 'hero';
      var meta = PLACEMENTS.filter(function (p) { return p.k === place; })[0];
      var mine = banners().filter(function (b) { return (b.placement || 'hero') === place; })
        .sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
      var live = mine.filter(function (b) { return banState(b).key === 'live'; }).length;

      return tabs(PLACEMENTS.map(function (p) {
        return { k: p.k, t: p.t, n: banners().filter(function (b) {
          return (b.placement || 'hero') === p.k;
        }).length };
      }), place, 'bplace') +
      card(meta.t, mine.length
        ? "<div class='bang'>" + mine.map(function (b, i) { return banCard(b, i, mine.length); }).join('') + '</div>'
        : empty('image', 'No banners here yet', meta.hint,
            "<button class='abtn abtn--pri' type='button' data-banadd>Add a banner</button>"), {
        sub: meta.hint + ' · ' + live + ' of ' + mine.length + ' showing now',
        actions: "<button class='abtn abtn--sm' type='button' data-banadd>Add banner</button>" +
          "<button class='abtn abtn--sm abtn--ghost' type='button' data-banprev>Preview</button>",
        flush: !!mine.length
      });
    },
    mount: function (c, root) {
      var place = c.query.place === 'promo' ? 'promo' : 'hero';
      function refresh() { w.ADMIN.render(); }
      function ordered() {
        return banners().filter(function (b) { return (b.placement || 'hero') === place; })
          .sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
      }
      /* order is stored per placement, so renumber the group after a move */
      function renumber(group) {
        var all = banners();
        group.forEach(function (b, i) {
          all.forEach(function (x) { if (x.id === b.id) x.order = i; });
        });
        saveBanners(all, 'Banners reordered');
      }

      on(root, 'click', '[data-bplace]', function (e, t) { setQuery({ place: t.getAttribute('data-bplace') }); });

      on(root, 'click', '[data-banadd]', function () {
        U.modal({
          title: 'Add a banner',
          size: 'lg',
          body: banForm({ placement: place, enabled: true, cta: 'Shop now', ctaHref: '#/c/men',
            a: '#0C3B2E', b: '#14523E', accent: '#FFB703',
            start: Date.now(), end: Date.now() + 30 * 86400000 }),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-bansave>Add banner</button>",
          onMount: function (h) {
            wireBanForm(h);
            on(h.el, 'click', '[data-bansave]', function () {
              var v = readBanForm(h.el.querySelector('[data-mb]'));
              if (!v.title) { U.err('A banner needs a title'); return; }
              if (v.end && v.start && v.end < v.start) {
                U.err('Check the dates', 'The end date is before the start date.');
                return;
              }
              var all = banners();
              v.id = CMS.uid('ban');
              v.seed = 'ban-' + v.id;
              v.order = all.filter(function (b) { return b.placement === v.placement; }).length;
              all.push(v);
              saveBanners(all, 'Banner created');
              h.close();
              U.ok('Banner added', v.title + ' is in the ' + v.placement + ' group.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-banedit]', function (e, t) {
        var id = t.getAttribute('data-banedit');
        var all = banners(), cur = all.filter(function (b) { return b.id === id; })[0];
        if (!cur) return;
        U.modal({
          title: 'Edit banner',
          size: 'lg',
          body: banForm(cur),
          foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
            "<button class='abtn abtn--pri' type='button' data-bansave>Save banner</button>",
          onMount: function (h) {
            wireBanForm(h);
            on(h.el, 'click', '[data-bansave]', function () {
              var v = readBanForm(h.el.querySelector('[data-mb]'));
              if (!v.title) { U.err('A banner needs a title'); return; }
              if (v.end && v.start && v.end < v.start) {
                U.err('Check the dates', 'The end date is before the start date.');
                return;
              }
              Object.keys(v).forEach(function (k) { cur[k] = v[k]; });
              saveBanners(all, 'Banner edited');
              h.close();
              U.ok('Banner updated', 'Preview the storefront, then publish.');
              refresh();
            });
          }
        });
      });

      on(root, 'click', '[data-bantog]', function (e, t) {
        var id = t.getAttribute('data-bantog'), all = banners();
        var cur = all.filter(function (b) { return b.id === id; })[0];
        cur.enabled = cur.enabled === false;
        saveBanners(all, cur.enabled ? 'Banner enabled' : 'Banner disabled');
        refresh();
      });

      on(root, 'click', '[data-bandel]', function (e, t) {
        var id = t.getAttribute('data-bandel');
        var cur = banners().filter(function (b) { return b.id === id; })[0];
        U.confirm({ title: 'Delete ' + (cur.title || 'this banner') + '?',
          body: 'It comes off the storefront once you publish.', confirm: 'Delete', danger: true })
          .then(function (ok) {
            if (!ok) return;
            saveBanners(banners().filter(function (b) { return b.id !== id; }), 'Banner deleted');
            U.ok('Banner deleted');
            refresh();
          });
      });

      on(root, 'click', '[data-banup]', function (e, t) {
        var id = t.getAttribute('data-banup'), group = ordered();
        var i = -1;
        group.forEach(function (b, ix) { if (b.id === id) i = ix; });
        renumber(moveIn(group, i, i - 1));
        refresh();
      });
      on(root, 'click', '[data-bandn]', function (e, t) {
        var id = t.getAttribute('data-bandn'), group = ordered();
        var i = -1;
        group.forEach(function (b, ix) { if (b.id === id) i = ix; });
        renumber(moveIn(group, i, i + 1));
        refresh();
      });

      on(root, 'click', '[data-banprev]', function () {
        CMS.setPreview(true);
        w.open('../index.html', '_blank');
        U.info('Preview opened', 'The storefront opened in a new tab with your draft banners.');
      });
    }
  };

  w.ATHEME = {
    VIEWS: VIEWS, KINDS: KINDS, DEVICES: DEVICES, GROUPS: GROUPS, NAMED: NAMED,
    PLACEMENTS: PLACEMENTS, banState: banState, sections: sections, saveSections: saveSections,
    navList: navList, resolveNav: resolveNav, moveIn: moveIn, previewHtml: previewHtml,
    previewVars: previewVars, controls: controls, diffList: diffList, swatchStrip: swatchStrip
  };
}(window, document));
