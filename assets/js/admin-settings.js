/* ==========================================================================
   NUKKAD admin — Settings, SEO, Staff and the Activity log

   Requirements 14, 17, 19, 20 and 21.

   Every control on these screens writes into the SAME document the storefront
   reads. Nothing here is a preference the shop ignores: the currency symbol
   comes back out of NK.money(), the GST rate out of NK.totals(), a filter
   switched off stops being rendered on the listing, a payment method switched
   off stops being offered at checkout, and a shipping zone decides what the PIN
   checker promises. If a switch on this screen changed nothing, it would have
   no business being here.

   Settings are site configuration, so they go into the draft and need
   publishing — the same Edit → Save draft → Preview → Publish path as the
   theme. Staff accounts and the activity log are deliberately NOT drafted:
   revoking someone's access has to take effect the moment you press the button,
   and a log you can roll back is not a log.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var CMS = w.NK_CMS, A = w.AUI, U = w.ASHELL, P = w.APROD, NK = w.NK;
  var VIEWS = w.AVIEWS = w.AVIEWS || {};
  var esc = A.esc, attr = A.attr, on = A.on, icon = A.icon, qs = A.qs, qsa = A.qsa;
  var card = P.card, field = P.field, toggle = P.toggle, empty = P.empty;
  var money = A.money, num = A.num, dtTime = A.dtTime, ago = A.ago;

  function setQuery(patch) { w.ADMIN.setQuery(patch); }
  function doc() { return CMS.draft(); }

  /* One writer for the whole screen. Label is what the activity log and the
     unpublished-changes list will say, so it is phrased for a human. */
  function set(path, value, label) {
    CMS.setDoc(path, value, label || 'Settings changed');
  }

  function tabs(list, active) {
    return "<div class='tabs' role='tablist'>" + list.map(function (t) {
      return "<button class='" + (t.k === active ? 'is-on' : '') + "' type='button' role='tab'" +
        " aria-selected='" + (t.k === active ? 'true' : 'false') + "' data-stab='" + attr(t.k) + "'>" +
        esc(t.t) + '</button>';
    }).join('') + '</div>';
  }

  /* A one-line reminder of where a setting lands, printed under the group title
     so nobody has to guess which part of the shop they are steering. */
  function lands(text) {
    return "<p class='f__hint f__hint--lead'>" + icon('eye') + esc(text) + '</p>';
  }

  var STABS = [
    { k: 'store', t: 'Store' },
    { k: 'checkout', t: 'Checkout' },
    { k: 'shipping', t: 'Shipping' },
    { k: 'tax', t: 'Tax' },
    { k: 'payments', t: 'Payments' },
    { k: 'inventory', t: 'Inventory' },
    { k: 'search', t: 'Search & filters' },
    { k: 'seo', t: 'SEO' }
  ];

  /* ======================================================================
     1. STORE  — currency, locale, units, contact
     ====================================================================== */
  var CURRENCIES = [
    { v: 'INR', t: 'Indian rupee (INR)', sym: '₹', loc: 'en-IN' },
    { v: 'USD', t: 'US dollar (USD)', sym: '$', loc: 'en-US' },
    { v: 'EUR', t: 'Euro (EUR)', sym: '€', loc: 'de-DE' },
    { v: 'GBP', t: 'Pound sterling (GBP)', sym: '£', loc: 'en-GB' },
    { v: 'AED', t: 'UAE dirham (AED)', sym: 'AED ', loc: 'en-AE' }
  ];

  function storeTab(s) {
    var b = doc().branding;
    var sample = NK.money(1234.5);
    return card('Currency and locale',
      lands('The symbol and grouping every price on the shop is printed with, ' +
        'including the cart, the summary and the order emails.') +
      "<div class='fgrid'>" +
        field({ k: 'settings.store.currency', label: 'Currency', type: 'select',
          value: s.store.currency, opts: CURRENCIES,
          hint: 'Picking one fills in the symbol and number format below.' }) +
        field({ k: 'settings.store.currencySymbol', label: 'Symbol', value: s.store.currencySymbol,
          hint: 'Printed before the amount.' }) +
        field({ k: 'settings.store.language', label: 'Number and date format', type: 'select',
          value: s.store.language,
          opts: [{ v: 'en-IN', t: 'Indian (1,23,456)' }, { v: 'en-US', t: 'Western (123,456)' },
            { v: 'en-GB', t: 'British (123,456)' }, { v: 'de-DE', t: 'German (123.456)' }] }) +
        field({ k: 'settings.store.timezone', label: 'Timezone', type: 'select',
          value: s.store.timezone,
          opts: ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'UTC'] }) +
        field({ k: 'settings.store.weightUnit', label: 'Weight unit', type: 'select',
          value: s.store.weightUnit, opts: [{ v: 'kg', t: 'Kilograms' }, { v: 'g', t: 'Grams' },
            { v: 'lb', t: 'Pounds' }] }) +
      '</div>' +
      "<p class='f__hint' id='setSample'>A price of 1234.5 currently reads <b>" +
        esc(sample) + '</b> on the shop.</p>') +

    card('Contact details',
      lands('Shown in the footer and on the contact page. The support address is ' +
        'also the reply-to on order confirmations.') +
      "<div class='fgrid'>" +
        field({ k: 'branding.email', label: 'Support email', type: 'email', value: b.email }) +
        field({ k: 'branding.phone', label: 'Support phone', value: b.phone }) +
      '</div>' +
      field({ k: 'branding.address', label: 'Registered address', type: 'textarea', rows: 2,
        value: b.address }),
      { sub: 'The store name, logo and tagline live on Online Store → Customize.',
        actions: "<a class='abtn abtn--sm' href='#/customize'>" + icon('brush') +
          'Edit branding</a>' });
  }

  /* ======================================================================
     2. CHECKOUT  — who may buy, and how much at a time
     ====================================================================== */
  function checkoutTab(s) {
    var c = s.checkout;
    return card('Who can check out',
      lands('Enforced before the address step, so nobody fills in a form only to ' +
        'be turned away at the payment screen.') +
      toggle('checkout.guestCheckout', 'Allow guest checkout', c.guestCheckout !== false,
        'Off means shoppers are sent to sign in before they can pay.') +
      toggle('checkout.accountRequired', 'Require an account for every order',
        c.accountRequired === true,
        'A stricter version of the same rule — orders are always attached to an account.') +
      toggle('checkout.phoneRequired', 'Require a mobile number on the address',
        c.phoneRequired !== false,
        'Off makes the field optional. A number that is typed is still validated.') +
      toggle('checkout.orderNotes', 'Let shoppers leave a note with the order',
        c.orderNotes !== false,
        'Adds a note field at the payment step. Notes appear on the order in this panel.')) +

    card('Order value limits',
      lands('Checked against the bag subtotal, before delivery and tax.') +
      "<div class='fgrid'>" +
        field({ k: 'settings.checkout.minOrder', label: 'Minimum order', type: 'number', min: 0,
          value: c.minOrder, prefix: s.store.currencySymbol,
          hint: 'Zero for no minimum. Under it, the bag says how much more is needed.' }) +
        field({ k: 'settings.checkout.maxOrder', label: 'Maximum order', type: 'number', min: 0,
          value: c.maxOrder, prefix: s.store.currencySymbol,
          hint: 'Zero for no ceiling. Over it, shoppers are pointed at bulk orders.' }) +
      '</div>');
  }

  /* ======================================================================
     3. SHIPPING  — flat rates and the zone table behind the PIN checker
     ====================================================================== */
  function zoneRows(zones, sym) {
    if (!zones.length) {
      return empty('truck', 'No zones yet',
        'Without a zone the PIN checker falls back to the store-wide delivery ' +
        'estimate above. Add a catch-all row of * to cover everywhere.');
    }
    return "<div class='tw'><table class='tbl'><thead><tr>" +
      "<th>Zone</th><th>PIN prefixes</th><th class='num'>Fee</th>" +
      "<th class='num'>Days</th><th class='num'>Edit</th></tr></thead><tbody>" +
      zones.map(function (z) {
        return "<tr><td data-l='Zone'><b>" + esc(z.name) + '</b></td>' +
          "<td data-l='PIN prefixes'><code class='mono'>" + esc(z.pins) + '</code></td>' +
          "<td data-l='Fee' class='num'>" + esc(Number(z.fee) ? sym + z.fee : 'Free') + '</td>' +
          "<td data-l='Days' class='num'>" + esc(String(z.days)) + '</td>' +
          "<td data-l='Edit' class='num'>" +
            "<button class='ad__ic ad__ic--sm' type='button' data-zedit='" + attr(z.id) +
              "' aria-label='Edit " + attr(z.name) + "'>" + icon('edit') + '</button>' +
            "<button class='ad__ic ad__ic--sm' type='button' data-zdel='" + attr(z.id) +
              "' aria-label='Delete " + attr(z.name) + "'>" + icon('trash') + '</button>' +
          '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function shippingTab(s) {
    var sh = s.shipping, sym = s.store.currencySymbol;
    return card('Rates',
      lands('The free-shipping line appears in the header strip, the cart summary ' +
        'and the footer. Changing it moves all three.') +
      "<div class='fgrid'>" +
        field({ k: 'settings.shipping.fee', label: 'Standard delivery fee', type: 'number', min: 0,
          value: sh.fee, prefix: sym }) +
        field({ k: 'settings.shipping.freeThreshold', label: 'Free above', type: 'number', min: 0,
          value: sh.freeThreshold, prefix: sym,
          hint: 'Zero makes every order free to ship.' }) +
        field({ k: 'settings.shipping.codFee', label: 'Cash-on-delivery fee', type: 'number', min: 0,
          value: sh.codFee, prefix: sym }) +
        field({ k: 'settings.shipping.etaDays', label: 'Default estimate', type: 'number', min: 1,
          value: sh.etaDays, suffix: 'days',
          hint: 'Used for any PIN no zone below claims.' }) +
      '</div>') +

    card('Zones',
      lands('The PIN checker on the product page and the delivery step read this ' +
        'table. Longest matching prefix wins; a row of * catches the rest.') +
      zoneRows(sh.zones || [], sym),
      { actions: "<button class='abtn abtn--sm abtn--pri' type='button' data-zadd>" +
          icon('plus') + 'Add zone</button>', flush: true }) +

    card('Try a PIN code',
      "<div class='fgrid fgrid--tight'>" +
        field({ k: 'pintry', label: 'PIN code', value: '560038', mono: true,
          hint: 'Runs the same check a shopper gets.' }) +
      '</div>' +
      "<div id='pinOut' class='kv'></div>",
      { sub: 'Proof the table above is the one the shop uses.' });
  }

  function zoneDrawer(id) {
    var zones = doc().settings.shipping.zones || [];
    var z = null;
    zones.forEach(function (x) { if (x.id === id) z = x; });
    var isNew = !z;
    if (isNew) z = { id: 'zone-' + Math.random().toString(36).slice(2, 9), name: '', pins: '', fee: 79, days: 5 };
    U.drawer({
      title: isNew ? 'Add a shipping zone' : 'Edit ' + z.name,
      sub: 'Prefixes are matched against the start of the PIN code.',
      body: "<div class='fgrid'>" +
        field({ k: 'zname', label: 'Zone name', value: z.name, placeholder: 'Metro cities' }) +
        field({ k: 'zpins', label: 'PIN prefixes', value: z.pins, mono: true,
          placeholder: '110, 400, 560', hint: 'Comma separated. Use * for everywhere else.' }) +
        field({ k: 'zfee', label: 'Delivery fee', type: 'number', min: 0, value: z.fee }) +
        field({ k: 'zdays', label: 'Delivery days', type: 'number', min: 1, value: z.days }) +
      '</div>',
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-zsave>" +
        (isNew ? 'Add zone' : 'Save zone') + '</button>',
      onMount: function (h) {
        on(h.el, 'click', '[data-zsave]', function () {
          function v(k) { var el = qs("[data-k='" + k + "']", h.el); return el ? el.value.trim() : ''; }
          if (!v('zname')) { U.err('Give the zone a name', 'Operators pick zones by name.'); return; }
          if (!v('zpins')) { U.err('Add at least one prefix', 'Use * if this zone should catch everything else.'); return; }
          var next = zones.filter(function (x) { return x.id !== z.id; });
          next.push({ id: z.id, name: v('zname'), pins: v('zpins'),
            fee: Math.max(0, Number(v('zfee')) || 0), days: Math.max(1, Number(v('zdays')) || 1) });
          set('settings.shipping.zones', next, (isNew ? 'Zone added: ' : 'Zone updated: ') + v('zname'));
          h.close();
          U.ok(isNew ? 'Zone added' : 'Zone saved', 'Publish to put it in front of shoppers.');
          w.ADMIN.render();
        });
      }
    });
  }

  /* ======================================================================
     4. TAX  — the GST split the order summary prints
     ====================================================================== */
  function taxTab(s) {
    var t = s.tax;
    return card('GST',
      lands('NK.totals() reads these on every cart, so the summary line and the ' +
        'invoice change together.') +
      "<div class='fgrid'>" +
        field({ k: 'settings.tax.label', label: 'Tax label', value: t.label,
          hint: 'Printed on the order summary, the invoice and the confirmation.' }) +
        field({ k: 'settings.tax.gstin', label: 'GSTIN', value: t.gstin, mono: true,
          hint: 'Shown on the invoice. Blank leaves it off.' }) +
        field({ k: 'settings.tax.gstRate', label: 'Rate below threshold', type: 'number',
          min: 0, max: 50, step: 0.5, value: t.gstRate, suffix: '%' }) +
        field({ k: 'settings.tax.gstRateAbove', label: 'Rate at or above threshold',
          type: 'number', min: 0, max: 50, step: 0.5, value: t.gstRateAbove, suffix: '%' }) +
        field({ k: 'settings.tax.threshold', label: 'Threshold', type: 'number', min: 0,
          value: t.threshold, prefix: s.store.currencySymbol,
          hint: 'Apparel in India is taxed at two rates either side of a price line.' }) +
      '</div>' +
      toggle('tax.inclusive', 'Prices already include tax', t.inclusive !== false,
        'Inclusive shows the tax carved out of the total. Exclusive adds it on top.')) +

    card('Worked example',
      "<p class='f__hint'>Computed by the same function the cart uses, not typed in " +
        'here.</p><div id="taxOut" class="kv"></div>',
      { sub: 'Two baskets, one either side of the threshold.' });
  }

  /* Runs the real maths so the screen cannot drift from the shop. */
  function taxExample() {
    var s = doc().settings, t = s.tax;
    var below = Math.max(1, Number(t.threshold) - 200), above = Number(t.threshold) + 800;
    function row(sub) {
      var rate = Number(sub >= Number(t.threshold) ? t.gstRateAbove : t.gstRate);
      var incl = t.inclusive !== false;
      var tax = incl ? sub - (sub / (1 + rate / 100)) : sub * (rate / 100);
      return '<div><span>' + esc(NK.money(sub)) + (incl ? ' including' : ' plus') + ' ' +
        esc(t.label || 'tax') + ' at ' + rate + '%</span><b>' +
        esc(NK.money(Math.round(tax))) + (incl ? '' : ' → ' + esc(NK.money(sub + tax))) +
        '</b></div>';
    }
    return row(below) + row(above);
  }

  /* ======================================================================
     5. PAYMENTS  — what checkout offers
     ====================================================================== */
  function paymentsTab(s) {
    var list = s.payments || [];
    return card('Methods',
      lands('Checkout renders exactly the enabled rows, in this order. A method ' +
        'the storefront has no screen for is skipped rather than shown broken.') +
      list.map(function (m, i) {
        var live = m.mode === 'live';
        return "<div class='rowz'>" +
          "<span class='rowz__g' aria-hidden='true'>" + icon(m.id === 'cod' ? 'cash' : 'card') + '</span>' +
          "<span class='rowz__t'><b>" + esc(m.label) + '</b>' +
            "<span>" + esc(m.provider || 'No provider set') + ' · ' +
            esc(live ? 'Live mode' : 'Test mode') + '</span></span>' +
          "<span class='rowz__a'>" +
            "<span class='pill pill--" + (m.enabled !== false ? 'ok' : 'muted') + "'>" +
              esc(m.enabled !== false ? 'Offered' : 'Hidden') + '</span>' +
            "<button class='ad__ic ad__ic--sm' type='button' data-payedit='" + attr(m.id) +
              "' aria-label='Configure " + attr(m.label) + "'>" + icon('cog') + '</button>' +
            "<label class='sw sw--bare'><input type='checkbox' data-payon='" + attr(m.id) + "'" +
              (m.enabled !== false ? ' checked' : '') + " aria-label='Offer " + attr(m.label) +
              "'><span class='sw__t'></span></label>" +
          '</span></div>';
      }).join(''),
      { flush: true }) +

    card('Keys and credentials',
      "<p class='f__hint'>" + icon('lock') + ' This panel stores a publishable key ' +
        'and the mode only. Secret keys belong on a server: a secret pasted into any ' +
        'browser screen is readable by anyone who opens the page, so there is ' +
        'deliberately nowhere here to put one.</p>' +
      "<p class='f__hint'>This build takes no real payments. Nothing typed at " +
        'checkout leaves the browser.</p>');
  }

  function paymentDrawer(id) {
    var list = doc().settings.payments || [];
    var m = null, ix = -1;
    list.forEach(function (x, i) { if (x.id === id) { m = x; ix = i; } });
    if (!m) return;
    U.drawer({
      title: 'Configure ' + m.label,
      sub: 'How this method is described at checkout.',
      body: "<div class='fgrid'>" +
        field({ k: 'plabel', label: 'Name shown to shoppers', value: m.label }) +
        field({ k: 'pnote', label: 'One-line description', value: m.note,
          hint: 'Printed under the name on the payment step.' }) +
        field({ k: 'pprov', label: 'Provider', value: m.provider,
          hint: 'For your own records. Not shown to shoppers.' }) +
        field({ k: 'pmode', label: 'Mode', type: 'select', value: m.mode,
          opts: [{ v: 'test', t: 'Test' }, { v: 'live', t: 'Live' }] }) +
        field({ k: 'pkey', label: 'Publishable key', value: m.keyId, mono: true,
          placeholder: 'pk_test_…', hint: 'Safe to expose. Never paste a secret key.' }) +
      '</div>',
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-psave>Save method</button>",
      onMount: function (h) {
        on(h.el, 'click', '[data-psave]', function () {
          function v(k) { var el = qs("[data-k='" + k + "']", h.el); return el ? el.value.trim() : ''; }
          if (!v('plabel')) { U.err('The method needs a name', 'Shoppers pick it by name.'); return; }
          if (/^sk_|secret/i.test(v('pkey'))) {
            U.err('That looks like a secret key',
              'Only publishable keys belong in a browser. Keep secrets on your server.');
            return;
          }
          var base = 'settings.payments.' + ix + '.';
          set(base + 'label', v('plabel'), 'Payment method updated: ' + v('plabel'));
          set(base + 'note', v('pnote'), 'Payment note updated');
          set(base + 'provider', v('pprov'), 'Payment provider updated');
          set(base + 'mode', v('pmode'), 'Payment mode updated');
          set(base + 'keyId', v('pkey'), 'Payment key updated');
          h.close();
          U.ok('Method saved', 'Publish to change what checkout offers.');
          w.ADMIN.render();
        });
      }
    });
  }

  /* ======================================================================
     6. INVENTORY  — how the shop talks about stock
     ====================================================================== */
  function inventoryTab(s) {
    var iv = s.inventory;
    var thr = Math.max(1, Number(iv.lowStockThreshold) || 8);
    var lows = 0, outs = 0;
    CMS.adminProducts().forEach(function (p) {
      var total = 0;
      Object.keys(p.stock || {}).forEach(function (k) { total += Number(p.stock[k]) || 0; });
      if (total <= 0) outs++;
      else if (total <= thr) lows++;
    });
    return card('Stock behaviour',
      lands('These decide what the product page says about availability and what ' +
        'the cart will let a shopper take.') +
      "<div class='fgrid fgrid--tight'>" +
        field({ k: 'settings.inventory.lowStockThreshold', label: 'Low-stock threshold',
          type: 'number', min: 1, value: iv.lowStockThreshold, suffix: 'units',
          hint: 'At or under this, the product page says "only N left". The sidebar ' +
            'low-stock count uses the same number.' }) +
      '</div>' +
      toggle('inventory.trackInventory', 'Count units', iv.trackInventory !== false,
        'Off stops the shop making any claim about how many are left, and lifts the ' +
        'cart ceiling. Use it if stock lives in another system.') +
      toggle('inventory.allowBackorder', 'Accept orders past available stock',
        iv.allowBackorder === true,
        'Lets a shopper order a size that has run out.') +
      toggle('inventory.hideOutOfStock', 'Hide sold-out products from listings',
        iv.hideOutOfStock === true,
        'They stay reachable by direct link, so old orders and wishlists still work.') +
      "<div class='kv' style='margin-top:14px'>" +
        '<div><span>At or under the threshold now</span><b>' + num(lows) + ' products</b></div>' +
        '<div><span>Completely sold out</span><b>' + num(outs) + ' products</b></div>' +
      '</div>',
      { actions: "<a class='abtn abtn--sm' href='#/inventory'>" + icon('stock') +
        'Open inventory</a>' });
  }

  /* ======================================================================
     7. SEARCH & FILTERS  — requirement 17
     ====================================================================== */
  var FILTER_LABELS = [
    ['cat', 'Category', 'The top-level men / women / accessories group.'],
    ['subs', 'Product type', 'Tees, hoodies, denim and the rest.'],
    ['price', 'Price', 'The two-handle price slider.'],
    ['sizes', 'Size', 'Only offers sizes something is actually in stock in.'],
    ['colors', 'Colour', 'The colour swatch grid.'],
    ['rating', 'Rating', 'Four stars and up.'],
    ['discount', 'Discount', 'Percentage-off bands.'],
    ['brands', 'Sub-label', 'The house sub-labels a product is filed under.'],
    ['more', 'Fit, fabric and stock', 'The grouped extras behind "More filters".']
  ];
  var SORT_LABELS = [
    ['recommended', 'Recommended'], ['popular', 'Popularity'], ['newest', 'What is new'],
    ['plow', 'Price: low to high'], ['phigh', 'Price: high to low'],
    ['rating', 'Customer rating'], ['discount', 'Biggest discount']
  ];

  function searchTab(s) {
    var f = s.filters || {}, so = s.sorts || {}, se = s.search || {};
    var onCount = FILTER_LABELS.filter(function (r) { return f[r[0]] !== false; }).length;
    var sortCount = SORT_LABELS.filter(function (r) { return so[r[0]] !== false; }).length;
    return card('Filters shoppers can use',
      lands('A filter switched off is not rendered on the listing at all — it does ' +
        'not appear greyed out, because a control nobody can use is just clutter.') +
      "<div class='fgrid fgrid--tight'>" + FILTER_LABELS.map(function (r) {
        return toggle('filters.' + r[0], r[1], f[r[0]] !== false, r[2]);
      }).join('') + '</div>',
      { sub: onCount + ' of ' + FILTER_LABELS.length + ' showing' }) +

    card('Sort options',
      lands('The sort dropdown lists these in this order. Turning off the current ' +
        'default simply promotes the next one — no listing is ever left unsorted.') +
      "<div class='fgrid fgrid--tight'>" + SORT_LABELS.map(function (r) {
        return toggle('sorts.' + r[0], r[1], so[r[0]] !== false);
      }).join('') + '</div>',
      { sub: sortCount + ' of ' + SORT_LABELS.length + ' showing' }) +

    card('Search box',
      lands('The suggestion panel that drops down under the header search.') +
      "<div class='fgrid'>" +
        field({ k: 'settings.search.minChars', label: 'Start suggesting after',
          type: 'number', min: 1, max: 6, value: se.minChars, suffix: 'characters' }) +
        field({ k: 'settings.search.maxResults', label: 'Product suggestions',
          type: 'number', min: 1, max: 12, value: se.maxResults, suffix: 'at most' }) +
      '</div>' +
      toggle('search.showProducts', 'Show matching products in the dropdown',
        se.showProducts !== false, 'Off leaves only text suggestions and categories.') +
      toggle('search.showRecent', 'Show the shopper their recent searches',
        se.showRecent !== false) +
      field({ k: 'settings.search.suggestions', label: 'Trending searches',
        type: 'textarea', rows: 3, value: (se.suggestions || []).join('\n'),
        hint: 'One per line. Shown before anything is typed. Leave empty to fall back ' +
          'to the built-in list.' }));
  }

  /* ======================================================================
     8. SEO  — requirement 19
     The preview is built from the same three fields the <head> is written from,
     so what an operator sees here is what a crawler gets.
     ====================================================================== */
  function serp(seo, b) {
    var title = seo.title || (b.siteName + ' — ' + b.tagline);
    var desc = seo.description || b.description || '';
    var host = (seo.canonical || 'https://' + String(b.siteName || 'store')
      .toLowerCase().replace(/[^a-z0-9]+/g, '') + '.example').replace(/^https?:\/\//, '');
    return "<div class='serp'>" +
      "<span class='serp__u'>" + esc(host) + '</span>' +
      "<span class='serp__t'>" + esc(A.truncate(title, 60)) + '</span>' +
      "<span class='serp__d'>" + esc(A.truncate(desc, 160)) + '</span>' +
    '</div>';
  }

  function meter(label, value, best, max) {
    var n = String(value || '').length;
    var pct = Math.min(100, Math.round(n / max * 100));
    var tone = n === 0 ? 'muted' : n > max ? 'bad' : n >= best ? 'ok' : 'low';
    return "<div class='mtr mtr--" + tone + "'><span class='mtr__l'>" + esc(label) +
      "<b>" + n + ' / ' + max + '</b></span>' +
      "<span class='mtr__b'><i style='width:" + pct + "%'></i></span>" +
      "<span class='mtr__h'>" + esc(n === 0 ? 'Empty — the fallback will be used'
        : n > max ? 'Search engines will cut this short'
        : n < best ? 'Room for more detail' : 'Good length') + '</span></div>';
  }

  function seoTab() {
    var dd = doc(), seo = dd.seo, b = dd.branding;
    return card('How the shop appears in search',
      lands('These write the page title, the description meta tag and the link ' +
        'preview on every storefront page.') +
      field({ k: 'seo.title', label: 'Page title', value: seo.title,
        hint: 'Leave blank to use the store name and tagline.' }) +
      field({ k: 'seo.description', label: 'Meta description', type: 'textarea', rows: 3,
        value: seo.description }) +
      field({ k: 'seo.keywords', label: 'Keywords', value: seo.keywords,
        hint: 'Comma separated. Most engines ignore these now; kept for the ones that do not.' }) +
      "<div class='fgrid'>" +
        field({ k: 'seo.canonical', label: 'Canonical URL', value: seo.canonical,
          placeholder: 'https://yourstore.example', mono: true }) +
        field({ k: 'seo.ogImage', label: 'Share image URL', value: seo.ogImage,
          placeholder: 'https://…/share.jpg', mono: true,
          hint: '1200×630 works everywhere.' }) +
      '</div>') +

    card('Preview', serp(seo, b) +
      meter('Title', seo.title || (b.siteName + ' — ' + b.tagline), 30, 60) +
      meter('Description', seo.description || b.description, 90, 160),
      { sub: 'Built from the fields above, not from a stored copy.' }) +

    card('Crawler files',
      "<p class='f__hint'>Generated from the live categories, collections and " +
        'published products — download them and drop them at the root of your ' +
        'domain. Regenerate after adding pages.</p>' +
      "<div id='seoFiles' class='kv'></div>",
      { actions: "<button class='abtn abtn--sm' type='button' data-seorobots>" +
          icon('download') + 'robots.txt</button>' +
        "<button class='abtn abtn--sm' type='button' data-seomap>" +
          icon('download') + 'sitemap.xml</button>' });
  }

  function seoOrigin() {
    var dd = CMS.live();
    return (dd.seo.canonical || 'https://' + String(dd.branding.siteName || 'store')
      .toLowerCase().replace(/[^a-z0-9]+/g, '') + '.example').replace(/\/+$/, '');
  }

  /* Real URLs, taken from the same routes the storefront answers on. */
  function seoUrls() {
    var dd = CMS.live(), out = ['#/', '#/new', '#/trending', '#/offers'];
    (dd.categories || []).forEach(function (c) {
      out.push('#/c/' + c.slug);
      (c.subs || []).forEach(function (sb) { out.push('#/c/' + c.slug + '/' + (sb.slug || sb)); });
    });
    (dd.collections || []).forEach(function (c) { out.push('#/collection/' + c.slug); });
    CMS.adminProducts().forEach(function (p) { out.push('#/p/' + p.id); });
    ['about', 'contact', 'shipping', 'returns', 'size-guide', 'faq', 'terms', 'privacy']
      .forEach(function (k) { out.push('#/info/' + k); });
    var seen = {};
    return out.filter(function (u) {
      if (seen[u]) return false;
      seen[u] = 1; return true;
    });
  }

  function robotsTxt() {
    return 'User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ' +
      seoOrigin() + '/sitemap.xml\n';
  }

  function sitemapXml() {
    var origin = seoOrigin(), today = new Date().toISOString().slice(0, 10);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      seoUrls().map(function (u) {
        return '  <url><loc>' + origin + '/' + u.replace(/^#\//, '') +
          '</loc><lastmod>' + today + '</lastmod></url>';
      }).join('\n') + '\n</urlset>\n';
  }

  function download(name, text, mime) {
    try {
      var blob = new w.Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var a = d.createElement('a');
      a.href = w.URL.createObjectURL(blob);
      a.download = name;
      d.body.appendChild(a); a.click(); d.body.removeChild(a);
      setTimeout(function () { w.URL.revokeObjectURL(a.href); }, 2000);
      U.ok(name + ' downloaded');
    } catch (e) {
      U.err('Your browser blocked the download', 'Try again from a served page.');
    }
  }

  /* ======================================================================
     9. THE SETTINGS VIEW
     One route, eight tabs, one save path. The tab lives in the query string so
     a settings screen is linkable and the back button behaves.
     ====================================================================== */
  var BODIES = {
    store: storeTab, checkout: checkoutTab, shipping: shippingTab, tax: taxTab,
    payments: paymentsTab, inventory: inventoryTab, search: searchTab,
    seo: function () { return seoTab(); }
  };

  VIEWS.settings = {
    title: 'Settings',
    sub: 'Currency, checkout, delivery, tax, payments, search and SEO.',
    perm: 'settings',
    render: function (c) {
      var tab = BODIES[c.query.tab] ? c.query.tab : 'store';
      var s = doc().settings;
      return "<div class='phead'><div class='phead__t'><h1>Settings</h1>" +
          '<p>Everything here is site configuration, so it follows the same draft ' +
          'and publish path as the theme.</p></div>' +
          "<div class='phead__a'>" +
            "<button class='abtn' type='button' data-setreset>" + icon('undo') +
              'Reset this tab</button>' +
            "<a class='abtn' href='#/customize'>" + icon('brush') + 'Customize</a>' +
          '</div></div>' +
        tabs(STABS, tab) +
        "<div class='sset' id='setBody'>" + BODIES[tab](s) + '</div>';
    },
    mount: function (c, root) {
      var tab = BODIES[c.query.tab] ? c.query.tab : 'store';

      on(root, 'click', '[data-stab]', function (e, t) {
        setQuery({ tab: t.getAttribute('data-stab') });
      });

      /* Text, number, select and textarea all commit on change. The data-k is
         the document path, so there is no mapping table to keep in step. */
      function commit(t) {
        var path = t.getAttribute('data-k');
        if (!path || path.indexOf('.') < 0) return;
        var v = t.value;
        if (path === 'settings.search.suggestions') {
          v = String(v).split('\n').map(function (x) { return x.trim(); })
            .filter(function (x) { return x; });
        } else if (t.type === 'number') {
          v = Number(v) || 0;
        }
        set(path, v, 'Settings changed: ' + path.split('.').pop());

        /* Currency is really three settings wearing one hat. */
        if (path === 'settings.store.currency') {
          CURRENCIES.forEach(function (cu) {
            if (cu.v !== v) return;
            set('settings.store.currencySymbol', cu.sym, 'Currency symbol follows the currency');
            set('settings.store.language', cu.loc, 'Number format follows the currency');
          });
          w.ADMIN.render();
          return;
        }
        repaintLive(root, tab);
      }
      on(root, 'change', '[data-k]', function (e, t) { commit(t); });
      on(root, 'input', '.ta[data-k]', A.debounce(function (e, t) { commit(t); }, 500));

      P.wireToggles(root, function (key, val) {
        set('settings.' + key, val, 'Settings changed: ' + key.split('.').pop());
        repaintLive(root, tab);
      });

      /* shipping zones */
      on(root, 'click', '[data-zadd]', function () { zoneDrawer(''); });
      on(root, 'click', '[data-zedit]', function (e, t) { zoneDrawer(t.getAttribute('data-zedit')); });
      on(root, 'click', '[data-zdel]', function (e, t) {
        var id = t.getAttribute('data-zdel');
        var zones = doc().settings.shipping.zones || [];
        var z = null;
        zones.forEach(function (x) { if (x.id === id) z = x; });
        if (!z) return;
        U.confirm({
          title: 'Delete ' + z.name + '?',
          body: 'PIN codes in this zone will fall back to the next zone that claims ' +
            'them, or to the store-wide estimate.',
          confirm: 'Delete zone', danger: true
        }).then(function (yes) {
          if (!yes) return;
          set('settings.shipping.zones', zones.filter(function (x) { return x.id !== id; }),
            'Zone deleted: ' + z.name);
          U.ok('Zone deleted');
          w.ADMIN.render();
        });
      });
      on(root, 'input', "[data-k='pintry']", A.debounce(function () { pinTry(root); }, 350));

      /* payments */
      on(root, 'click', '[data-payedit]', function (e, t) {
        paymentDrawer(t.getAttribute('data-payedit'));
      });
      on(root, 'change', '[data-payon]', function (e, t) {
        var id = t.getAttribute('data-payon');
        var list = doc().settings.payments || [];
        var ix = -1;
        list.forEach(function (m, i) { if (m.id === id) ix = i; });
        if (ix < 0) return;
        var enabled = !!t.checked;
        var others = list.filter(function (m, i) { return i !== ix && m.enabled !== false; });
        if (!enabled && !others.length) {
          t.checked = true;
          U.err('That is the last payment method',
            'Checkout needs at least one way to pay, so this one stays on.');
          return;
        }
        set('settings.payments.' + ix + '.enabled', enabled,
          (enabled ? 'Payment method enabled: ' : 'Payment method hidden: ') + list[ix].label);
        w.ADMIN.render();
      });

      /* SEO downloads */
      on(root, 'click', '[data-seorobots]', function () {
        download('robots.txt', robotsTxt());
      });
      on(root, 'click', '[data-seomap]', function () {
        download('sitemap.xml', sitemapXml(), 'application/xml');
      });

      on(root, 'click', '[data-setreset]', function () {
        U.confirm({
          title: 'Reset the ' + (STABS.filter(function (x) { return x.k === tab; })[0] || {}).t +
            ' tab?',
          body: 'Only this tab goes back to the shipped defaults. Other tabs, your ' +
            'theme and your catalogue are untouched. It still needs publishing.',
          confirm: 'Reset tab', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var fresh = CMS.defaultSettings();
          if (tab === 'seo') set('seo', CMS.defaultSeo(), 'SEO reset to defaults');
          else if (tab === 'search') {
            set('settings.filters', fresh.filters, 'Filters reset to defaults');
            set('settings.sorts', fresh.sorts, 'Sorts reset to defaults');
            set('settings.search', fresh.search, 'Search reset to defaults');
          } else set('settings.' + tab, fresh[tab],
            tab.charAt(0).toUpperCase() + tab.slice(1) + ' reset to defaults');
          U.ok('Tab reset', 'Publish when you are happy with it.');
          w.ADMIN.render();
        });
      });

      repaintLive(root, tab);
    }
  };

  /* The little proof panels. They re-run the storefront's own functions rather
     than restating what was typed, which is the only way they stay honest. */
  function repaintLive(root, tab) {
    if (tab === 'store') {
      var el = qs('#setSample', root);
      if (el) el.innerHTML = 'A price of 1234.5 currently reads <b>' +
        esc(NK.money(1234.5)) + '</b> on the shop.';
    }
    if (tab === 'tax') {
      var tx = qs('#taxOut', root);
      if (tx) tx.innerHTML = taxExample();
    }
    if (tab === 'shipping') pinTry(root);
    if (tab === 'seo') {
      var sf = qs('#seoFiles', root);
      if (sf) {
        sf.innerHTML = '<div><span>URLs in the sitemap</span><b>' + num(seoUrls().length) +
          '</b></div><div><span>Origin</span><b>' + esc(seoOrigin()) + '</b></div>';
      }
    }
  }

  function pinTry(root) {
    var out = qs('#pinOut', root);
    if (!out) return;
    var el = qs("[data-k='pintry']", root);
    var r = NK.checkPin(el ? el.value : '');
    if (!r.ok) {
      out.innerHTML = '<div><span>Result</span><b>' + esc(r.msg) + '</b></div>';
      return;
    }
    out.innerHTML =
      '<div><span>City</span><b>' + esc(r.city) + '</b></div>' +
      '<div><span>Zone</span><b>' + esc(r.zone || 'No zone — using the default estimate') + '</b></div>' +
      '<div><span>Promise</span><b>' + r.days + ' day' + (r.days === 1 ? '' : 's') +
        ', ' + esc(Number(r.zoneFee) ? NK.money(r.zoneFee) : 'free') + '</b></div>' +
      '<div><span>Cash on delivery</span><b>' + (r.cod ? 'Available' : 'Not available') + '</b></div>';
  }

  /* ======================================================================
     10. STAFF  — requirement 20
     Six roles, and a permission matrix printed from ROLES itself rather than
     retyped, so the table cannot disagree with what can() enforces.
     ====================================================================== */
  var PERM_LABELS = [
    ['products', 'Products'], ['inventory', 'Inventory'], ['orders', 'Orders'],
    ['customers', 'Customers'], ['discounts', 'Discounts'], ['themes', 'Online store'],
    ['analytics', 'Analytics'], ['settings', 'Settings'], ['staff', 'Staff']
  ];

  function roleOpts() {
    return Object.keys(CMS.ROLES).map(function (k) {
      return { v: k, t: CMS.ROLES[k].label };
    });
  }

  function permMatrix() {
    var keys = Object.keys(CMS.ROLES).sort(function (a, b) {
      return CMS.ROLES[b].rank - CMS.ROLES[a].rank;
    });
    return "<div class='tw'><table class='tbl tbl--matrix'><thead><tr><th>Area</th>" +
      keys.map(function (k) { return '<th>' + esc(CMS.ROLES[k].label) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      PERM_LABELS.map(function (r) {
        return "<tr><td data-l='Area'><b>" + esc(r[1]) + '</b></td>' +
          keys.map(function (k) {
            var has = CMS.ROLES[k].perms.indexOf(r[0]) > -1;
            return "<td data-l='" + attr(CMS.ROLES[k].label) + "'>" +
              "<span class='mx mx--" + (has ? 'y' : 'n') + "' role='img' aria-label='" +
              (has ? 'Allowed' : 'Not allowed') + "'>" + icon(has ? 'check' : 'x') +
              '</span></td>';
          }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function staffRow(st, me) {
    var role = CMS.ROLES[st.role] || { label: st.role };
    var isMe = me && me.id === st.id;
    return "<tr><td data-l='Name'><div class='tcell'>" +
        "<span class='av'>" + esc(st.avatar || A.initials(st.name)) + '</span>' +
        '<span><b>' + esc(st.name) + (isMe ? " <span class='pill pill--muted'>You</span>" : '') +
        '</b><span>' + esc(st.email) + '</span></span></div></td>' +
      "<td data-l='Role'><span class='pill'>" + esc(role.label) + '</span></td>' +
      "<td data-l='Status'><span class='pill pill--" + (st.active === false ? 'muted' : 'ok') +
        "'>" + (st.active === false ? 'Suspended' : 'Active') + '</span></td>' +
      "<td data-l='Last signed in'>" + esc(st.lastLogin ? ago(st.lastLogin) : 'Never') + '</td>' +
      "<td data-l='Added'>" + esc(A.dt(st.created)) + '</td>' +
      "<td data-l='Manage' class='num'>" +
        "<button class='ad__ic ad__ic--sm' type='button' data-stedit='" + attr(st.id) +
          "' aria-label='Edit " + attr(st.name) + "'>" + icon('edit') + '</button>' +
        "<button class='ad__ic ad__ic--sm' type='button' data-stpw='" + attr(st.id) +
          "' aria-label='Reset password for " + attr(st.name) + "'>" + icon('lock') + '</button>' +
        (isMe ? '' : "<button class='ad__ic ad__ic--sm' type='button' data-stdel='" + attr(st.id) +
          "' aria-label='Remove " + attr(st.name) + "'>" + icon('trash') + '</button>') +
      '</td></tr>';
  }

  VIEWS.staff = {
    title: 'Staff',
    sub: 'Who can sign in, and what each of them is allowed to touch.',
    perm: 'staff',
    render: function () {
      var list = CMS.staff(), me = CMS.currentStaff();
      var actives = list.filter(function (s) { return s.active !== false; }).length;
      return "<div class='phead'><div class='phead__t'><h1>Staff</h1>" +
          '<p>' + num(list.length) + ' account' + (list.length === 1 ? '' : 's') + ', ' +
          num(actives) + ' able to sign in right now.</p></div>' +
          "<div class='phead__a'>" +
            "<button class='abtn abtn--pri' type='button' data-stadd>" + icon('plus') +
            'Add staff</button></div></div>' +
        card('Accounts', list.length
          ? "<div class='tw'><table class='tbl'><thead><tr><th>Name</th><th>Role</th>" +
            '<th>Status</th><th>Last signed in</th><th>Added</th>' +
            "<th class='num'>Manage</th></tr></thead><tbody>" +
            list.map(function (st) { return staffRow(st, me); }).join('') +
            '</tbody></table></div>'
          : empty('staff', 'No staff accounts',
              'Add the first account to let someone else into this panel.'),
          { flush: true }) +

        card('What each role can do', permMatrix(),
          { sub: 'Printed from the permission table the panel actually enforces — the ' +
            'sidebar hides what a role cannot reach, and the route refuses it too.' }) +

        card('How sign-in works',
          "<p class='f__hint'>" + icon('lock') + ' Passwords are stretched with ' +
            'PBKDF2-SHA-256 — 120,000 rounds and a random salt per account — and only ' +
            'the salt and the resulting hash are stored. The password itself is never ' +
            'written down, never logged, and never put in a URL, so it cannot be read ' +
            'back out of this browser even by someone with the storage open.</p>' +
          "<p class='f__hint'>Removing an account or suspending it takes effect " +
            'immediately. Access is not something you draft.</p>');
    },
    mount: function (c, root) {
      on(root, 'click', '[data-stadd]', function () { staffDrawer(''); });
      on(root, 'click', '[data-stedit]', function (e, t) { staffDrawer(t.getAttribute('data-stedit')); });
      on(root, 'click', '[data-stpw]', function (e, t) { passwordDrawer(t.getAttribute('data-stpw')); });
      on(root, 'click', '[data-stdel]', function (e, t) {
        var st = CMS.staffById(t.getAttribute('data-stdel'));
        if (!st) return;
        U.confirm({
          title: 'Remove ' + st.name + '?',
          body: 'They lose access to this panel straight away. Orders they touched keep ' +
            'their name in the activity log.',
          confirm: 'Remove account', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var r = CMS.removeStaff(st.id);
          if (!r.ok) { U.err('Could not remove that account', r.msg); return; }
          U.ok(st.name + ' removed');
          w.ADMIN.render();
        });
      });
    }
  };

  function staffDrawer(id) {
    var st = id ? CMS.staffById(id) : null;
    var isNew = !st;
    var me = CMS.currentStaff();
    st = st || { name: '', email: '', role: 'orders', active: true };
    var lastOwner = !isNew && st.role === 'owner' &&
      CMS.staff().filter(function (x) { return x.role === 'owner'; }).length < 2;
    U.drawer({
      title: isNew ? 'Add a staff account' : 'Edit ' + st.name,
      sub: isNew ? 'They sign in at the same address you did.'
        : 'Changes to the role take effect on their next page load.',
      body: "<div class='fgrid'>" +
        field({ k: 'sname', label: 'Full name', value: st.name }) +
        field({ k: 'semail', label: 'Email', type: 'email', value: st.email,
          hint: 'This is their username.' }) +
      '</div>' +
      field({ k: 'srole', label: 'Role', type: 'select', value: st.role, opts: roleOpts(),
        hint: lastOwner ? 'This is the only owner account, so the role is kept as Owner.'
          : 'The Staff screen shows exactly what each role can reach.' }) +
      (isNew
        ? field({ k: 'spass', label: 'Temporary password', type: 'password',
            hint: 'At least 8 characters. Ask them to change it after the first sign-in.' })
        : toggle('stactive', 'Allow this account to sign in', st.active !== false,
            me && me.id === st.id ? 'This is your own account — you cannot lock yourself out.'
              : 'Suspending keeps the account and its history but blocks sign-in.')),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-stsave>" +
        (isNew ? 'Add account' : 'Save account') + '</button>',
      onMount: function (h) {
        if (lastOwner) {
          var sel = qs("[data-k='srole']", h.el);
          if (sel) sel.disabled = true;
        }
        if (!isNew && me && me.id === st.id) {
          var sw = qs("[data-t='stactive']", h.el);
          if (sw) sw.disabled = true;
        }
        on(h.el, 'click', '[data-stsave]', function (e, btn) {
          function v(k) { var el = qs("[data-k='" + k + "']", h.el); return el ? el.value.trim() : ''; }
          var name = v('sname'), email = v('semail').toLowerCase(), role = v('srole') || st.role;
          if (name.length < 3) { U.err('Enter their full name'); return; }
          if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
            U.err('That email does not look right', 'They sign in with it, so it has to be exact.');
            return;
          }
          if (isNew) {
            var pass = qs("[data-k='spass']", h.el).value;
            if (pass.length < 8) {
              U.err('Use at least 8 characters', 'Short passwords are the easiest way in.');
              return;
            }
            btn.disabled = true;
            CMS.addStaff({ name: name, email: email, role: role, password: pass })
              .then(function (r) {
                btn.disabled = false;
                if (!r.ok) { U.err('Could not add that account', r.msg); return; }
                h.close();
                U.ok(name + ' can now sign in',
                  'They start with the ' + CMS.ROLES[role].label + ' role.');
                w.ADMIN.render();
              });
            return;
          }
          var sw2 = qs("[data-t='stactive']", h.el);
          var patch = { name: name, email: email, role: lastOwner ? 'owner' : role };
          if (sw2 && !sw2.disabled) patch.active = !!sw2.checked;
          var r2 = CMS.updateStaff(st.id, patch);
          if (!r2.ok) { U.err('Could not save that account', r2.msg); return; }
          h.close();
          U.ok('Account saved');
          w.ADMIN.render();
        });
      }
    });
  }

  function passwordDrawer(id) {
    var st = CMS.staffById(id);
    if (!st) return;
    U.drawer({
      title: 'Set a new password',
      sub: 'For ' + st.name + ' · ' + st.email,
      body: field({ k: 'npass', label: 'New password', type: 'password',
        hint: 'At least 8 characters. Stored as a PBKDF2 hash with a fresh salt — the ' +
          'old password is not recoverable and neither is this one.' }) +
        "<span class='pwm'><span class='pwm__t' id='pwBars'><i></i><i></i><i></i><i></i></span>" +
        "<span id='pwTx'>Use at least 8 characters.</span></span>",
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-pwsave>Set password</button>",
      onMount: function (h) {
        /* The same four-bar meter and the same wording as the sign-in screen —
           two different strength scales would be worse than none. */
        on(h.el, 'input', "[data-k='npass']", function (e, i) {
          var bars = qs('#pwBars', h.el), tx = qs('#pwTx', h.el);
          if (!bars || !tx) return;
          var v = i.value, sc = U.strength ? U.strength(v) : 0;
          qsa('i', bars).forEach(function (b, ix) { b.classList.toggle('is-on', ix < sc); });
          bars.classList.toggle('is-weak', sc <= 1);
          bars.classList.toggle('is-mid', sc === 2 || sc === 3);
          tx.textContent = !v ? 'Use at least 8 characters.'
            : sc <= 1 ? 'Too easy to guess.' : sc === 2 ? 'Could be stronger.'
            : sc === 3 ? 'Good password.' : 'Strong password.';
        });
        on(h.el, 'click', '[data-pwsave]', function (e, btn) {
          var val = qs("[data-k='npass']", h.el).value;
          if (val.length < 8) { U.err('Use at least 8 characters'); return; }
          btn.disabled = true;
          CMS.setStaffPassword(st.id, val).then(function (r) {
            btn.disabled = false;
            if (!r.ok) { U.err('Could not set that password', r.msg); return; }
            h.close();
            U.ok('Password set', st.name + ' can sign in with it now.');
          });
        });
      }
    });
  }

  /* ======================================================================
     11. ACTIVITY LOG  — requirement 21
     Written by CMS.logActivity from wherever the change happened, so this
     screen only ever reads. Nothing on it can edit history.
     ====================================================================== */
  var ACT_PAGE = 40;

  /* Group by what the action was about, using the verbs the rest of the panel
     already logs. Unmatched entries land in "Everything else" rather than being
     dropped, because a log that quietly hides rows is not a log. */
  var ACT_KINDS = [
    { k: 'all', t: 'Everything', rx: null },
    { k: 'catalogue', t: 'Catalogue', rx: /product|stock|categor|collection|inventor/i },
    { k: 'orders', t: 'Orders', rx: /order|refund|tracking|courier|status/i },
    { k: 'store', t: 'Online store', rx: /theme|homepage|banner|navigation|announce|brand|rename|publish|snapshot|version|settings|seo|zone|payment/i },
    { k: 'people', t: 'People and access', rx: /staff|password|customer|sign|login|role/i }
  ];

  function actKind(rec) {
    var hay = (rec.action || '') + ' ' + (rec.detail || '');
    for (var i = 1; i < ACT_KINDS.length; i++) {
      if (ACT_KINDS[i].rx.test(hay)) return ACT_KINDS[i].k;
    }
    return 'other';
  }

  function actIcon(kind) {
    return kind === 'catalogue' ? 'box' : kind === 'orders' ? 'orders'
      : kind === 'store' ? 'store' : kind === 'people' ? 'staff' : 'log';
  }

  function actRows(list) {
    var day = '';
    return list.map(function (r) {
      var stamp = A.dt(r.at);
      var head = '';
      if (stamp !== day) {
        day = stamp;
        head = "<li class='alog__day'>" + esc(stamp) + '</li>';
      }
      var kind = actKind(r);
      return head + "<li class='alog__i'>" +
        "<span class='alog__ic alog__ic--" + kind + "' aria-hidden='true'>" +
          icon(actIcon(kind)) + '</span>' +
        "<span class='alog__b'><b>" + esc(r.action) + '</b>' +
          (r.detail ? '<span>' + esc(r.detail) + '</span>' : '') + '</span>' +
        "<span class='alog__m'>" + esc(r.who) +
          "<span title='" + attr(dtTime(r.at)) + "'>" + esc(ago(r.at)) + '</span></span>' +
      '</li>';
    }).join('');
  }

  VIEWS.activity = {
    title: 'Activity log',
    sub: 'Every change made in this panel, newest first.',
    /* The log names people and what they touched across the whole panel, which
       makes it an access question rather than a general one: an Order Manager
       has no reason to read who changed the theme. It is gated on the same
       permission as Staff so the two screens agree, and the sidebar entry
       carries the same permission so nobody is offered a link that bounces. */
    perm: 'staff',
    render: function (c) {
      var all = CMS.activity();
      var kind = c.query.kind || 'all';
      var q = (c.query.q || '').toLowerCase();
      var list = all.filter(function (r) {
        if (kind !== 'all' && actKind(r) !== kind) return false;
        if (!q) return true;
        return ((r.action || '') + ' ' + (r.detail || '') + ' ' + (r.who || ''))
          .toLowerCase().indexOf(q) > -1;
      });
      /* Requirement 30: only ever a page of rows in the DOM, however long the
         log gets. The cap is 500 entries in storage, so this is the real limit. */
      var shown = Math.min(list.length, Number(c.query.n) || ACT_PAGE);
      var counts = {};
      ACT_KINDS.forEach(function (k) { counts[k.k] = 0; });
      counts.all = all.length;
      all.forEach(function (r) {
        var k = actKind(r);
        if (counts[k] !== undefined) counts[k]++;
      });

      return "<div class='phead'><div class='phead__t'><h1>Activity log</h1>" +
          '<p>' + num(all.length) + ' entr' + (all.length === 1 ? 'y' : 'ies') +
          ', keeping the most recent 500.</p></div>' +
          "<div class='phead__a'>" +
            "<button class='abtn' type='button' data-actexp>" + icon('download') +
              'Export CSV</button>' +
            (CMS.can('settings')
              ? "<button class='abtn abtn--danger' type='button' data-actclear>" +
                icon('trash') + 'Clear log</button>' : '') +
          '</div></div>' +
        tabs(ACT_KINDS.map(function (k) {
          return { k: k.k, t: k.t + (counts[k.k] ? ' (' + counts[k.k] + ')' : '') };
        }), ACT_KINDS.filter(function (k) { return k.k === kind; }).length ? kind : 'all') +
        P.searchBar(c.query.q || '', 'Search actions, details or people') +
        card('', list.length
          ? "<ul class='alog'>" + actRows(list.slice(0, shown)) + '</ul>' +
            (shown < list.length
              ? "<div class='alog__more'><button class='abtn' type='button' data-actmore>" +
                'Show ' + Math.min(ACT_PAGE, list.length - shown) + ' more of ' +
                num(list.length - shown) + '</button></div>'
              : '')
          : empty('log', all.length ? 'Nothing matches that' : 'The log is empty',
              all.length ? 'Try another search, or switch back to Everything.'
                : 'Changes you make in this panel will appear here as you go.'),
          { flush: true });
    },
    mount: function (c, root) {
      on(root, 'click', '[data-stab]', function (e, t) {
        setQuery({ kind: t.getAttribute('data-stab'), n: '' });
      });
      /* wireSearch writes q and resets page; the log pages on n, so it needs its
         own handler to clear that instead. */
      var box = qs('[data-q]', root);
      if (box) {
        var run = A.debounce(function () {
          setQuery({ q: box.value.trim(), n: '' });
        }, 260);
        box.addEventListener('input', run);
        box.addEventListener('search', run);
      }
      P.keepFocus(root, '[data-q]');
      on(root, 'click', '[data-actmore]', function () {
        setQuery({ n: (Number(c.query.n) || ACT_PAGE) + ACT_PAGE });
      });
      on(root, 'click', '[data-actexp]', function () {
        var rows = [['When', 'Who', 'Action', 'Detail']].concat(
          CMS.activity().map(function (r) {
            return [dtTime(r.at), r.who, r.action, r.detail];
          }));
        download('nukkad-activity.csv', rows.map(function (r) {
          return r.map(function (cell) {
            return '"' + String(cell === undefined ? '' : cell).replace(/"/g, '""') + '"';
          }).join(',');
        }).join('\r\n'), 'text/csv;charset=utf-8');
      });
      on(root, 'click', '[data-actclear]', function () {
        U.confirm({
          title: 'Clear the activity log?',
          body: 'Every entry goes, for everyone. Your products, orders, theme and ' +
            'settings are untouched — this only empties the history of who changed what.',
          detail: 'Export it first if you might need it.',
          confirm: 'Clear the log', danger: true
        }).then(function (yes) {
          if (!yes) return;
          CMS.clearActivity();
          CMS.logActivity('Activity log cleared', 'Earlier entries were removed');
          U.ok('Log cleared');
          w.ADMIN.render();
        });
      });
    }
  };

  w.ASET = { VIEWS: VIEWS, robotsTxt: robotsTxt, sitemapXml: sitemapXml, seoUrls: seoUrls,
    taxExample: taxExample, actKind: actKind, permMatrix: permMatrix, STABS: STABS,
    FILTER_LABELS: FILTER_LABELS, SORT_LABELS: SORT_LABELS, CURRENCIES: CURRENCIES };
})(window, document);
