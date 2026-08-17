/* ==========================================================================
   NUKKAD ADMIN — catalogue

   Products, the product editor, categories, collections and inventory.

   Everything here reads and writes through NK_CMS, which keeps the draft and
   the published document apart. An edit made on these screens lands in the
   draft: the storefront keeps serving the published copy until someone hits
   Publish, and Preview is what shows the draft in between. That is the whole
   Edit → Save draft → Preview → Publish loop, and it is why saving a price
   here does not immediately change the price a shopper sees.

   The list screens page their data. The catalogue is a few hundred products
   today and could be thousands tomorrow, so nothing here renders the whole
   set — the table takes a slice, and the search box is debounced.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var A = w.AUI, CMS = w.NK_CMS, NK = w.NK, D = w.NK_DATA;
  var esc = A.esc, attr = A.attr, icon = A.icon, on = A.on, money = A.money, num = A.num;
  /* The router reads w.AVIEWS. Each admin-*.js file adds its screens to that one
     registry rather than keeping a private one, which is why every file uses this
     same line and why the order they load in does not matter. */
  var VIEWS = w.AVIEWS = w.AVIEWS || {};

  var PAGE = 25;

  /* ---------- shared helpers ----------------------------------------------- */

  var S = w.ASHELL;
  function toast(msg, kind) { S.toast(msg, kind); }
  function go(to) { w.ADMIN.go(to); }
  function setQuery(patch) { w.ADMIN.setQuery(patch); }

  /* Statuses a product can hold. Draft and archived both leave the storefront;
     the difference is intent, so they are shown apart. */
  var P_STATUS = {
    active: { label: 'Active', tone: 'ok' },
    draft: { label: 'Draft', tone: 'warn' },
    archived: { label: 'Archived', tone: 'none' }
  };
  function statusPill(s) {
    var m = P_STATUS[s] || P_STATUS.draft;
    return "<span class='pill pill--" + m.tone + "'>" + esc(m.label) + '</span>';
  }

  /* Stock tone is the same judgement the inventory screen makes, kept in one
     place so a product reading "Low" in one table cannot read "OK" in another. */
  function stockState(p) {
    var total = totalStock(p);
    var thr = Number(p.lowStockThreshold) || 8;
    if (total <= 0) return { key: 'out', label: 'Out of stock', tone: 'err', total: total };
    if (total <= thr) return { key: 'low', label: 'Low stock', tone: 'warn', total: total };
    return { key: 'ok', label: 'In stock', tone: 'ok', total: total };
  }
  function totalStock(p) {
    var s = p.stock || {}, t = 0;
    Object.keys(s).forEach(function (k) { t += Number(s[k]) || 0; });
    return t;
  }

  /* admin.css sizes .tcell img itself, so the thumbnail carries no class — the
     placeholder has to borrow those dimensions explicitly to keep rows level. */
  function thumb(p) {
    var src = (p.images && p.images.length && p.images[0]) ||
      (w.NK_IMG && NK_IMG.product ? NK_IMG.product(p, 1) : '');
    if (!src) {
      return "<span style='width:38px;height:47px;flex:none;border-radius:6px;display:grid;" +
        "place-items:center;background:var(--ad-sunk);color:var(--ad-mute)'>" + icon('image') + '</span>';
    }
    return "<img loading='lazy' width='38' height='47' src='" + attr(src) + "' alt=''>";
  }

  /* A product row's name cell: thumbnail, name, and the line of detail that
     tells one black tee from another. */
  function nameCell(p, href) {
    var sub = [p.brand, p.subName || p.sub].filter(Boolean).join(' · ');
    return "<div class='tcell'>" + thumb(p) +
      "<div class='tcell__t'><b><a href='" + attr(href) + "'>" + esc(p.name) + '</a></b>' +
      (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div></div>';
  }

  function pager(total, page, pages) {
    if (total <= PAGE) return '';
    var from = (page - 1) * PAGE + 1, to = Math.min(total, page * PAGE);
    var out = "<div class='pgr'><span class='pgr__i'>" + num(from) + '–' + num(to) +
      ' of ' + num(total) + '</span>';
    out += "<button class='pgr__n' type='button' data-pg='" + (page - 1) + "'" +
      (page <= 1 ? ' disabled' : '') + " aria-label='Previous page'>" + icon('chevl') + '</button>';
    /* A window around the current page — a hundred numbered buttons helps nobody. */
    var start = Math.max(1, Math.min(page - 2, pages - 4)), end = Math.min(pages, start + 4);
    for (var i = start; i <= end; i++) {
      out += "<button class='pgr__n" + (i === page ? ' is-on' : '') + "' type='button' data-pg='" +
        i + "'" + (i === page ? " aria-current='page'" : '') + '>' + i + '</button>';
    }
    out += "<button class='pgr__n' type='button' data-pg='" + (page + 1) + "'" +
      (page >= pages ? ' disabled' : '') + " aria-label='Next page'>" + icon('chev') + '</button>';
    return out + '</div>';
  }

  /* Pagination, search and filters all live in the URL, so a filtered list can
     be linked to and the back button steps through it. */
  function wirePager(root) {
    on(root, 'click', '[data-pg]', function (e, t) {
      if (t.disabled) return;
      setQuery({ page: t.getAttribute('data-pg') });
    });
  }

  function searchBar(q, placeholder, extra) {
    return "<div class='tbar'><div class='tbar__s'>" + icon('search') +
      "<input class='inp' type='search' data-q value='" + attr(q || '') +
      "' placeholder='" + attr(placeholder) + "' aria-label='" + attr(placeholder) + "'>" +
      '</div>' + (extra || '') + '</div>';
  }

  /* The search box repaints the list as you type, but only once you pause —
     338 products re-filtered on every keystroke is work nobody asked for. */
  function wireSearch(root) {
    var box = root.querySelector('[data-q]');
    if (!box) return;
    var run = A.debounce(function () { setQuery({ q: box.value.trim(), page: 1 }); }, 260);
    box.addEventListener('input', run);
    box.addEventListener('search', run);
  }

  /* Restore focus and caret after a query-driven repaint, so typing into the
     search box is not interrupted by the list redrawing underneath it. */
  function keepFocus(root, sel) {
    var el = root.querySelector(sel);
    if (!el) return;
    var v = el.value;
    el.focus();
    try { el.setSelectionRange(v.length, v.length); } catch (e) {}
  }

  function selectOf(name, opts, value, attrs) {
    var out = "<select class='sel' " + (attrs || '') + " data-f='" + attr(name) + "'>";
    opts.forEach(function (o) {
      var val = o.v === undefined ? o : o.v, lab = o.t === undefined ? o : o.t;
      out += "<option value='" + attr(val) + "'" + (String(val) === String(value) ? ' selected' : '') +
        '>' + esc(lab) + '</option>';
    });
    return out + '</select>';
  }

  function field(o) {
    var id = 'f' + Math.random().toString(36).slice(2, 8);
    var input;
    if (o.type === 'textarea') {
      input = "<textarea class='ta' id='" + id + "' data-k='" + attr(o.k) + "'" +
        (o.rows ? " rows='" + o.rows + "'" : '') +
        (o.placeholder ? " placeholder='" + attr(o.placeholder) + "'" : '') + '>' +
        esc(o.value || '') + '</textarea>';
    } else if (o.type === 'select') {
      input = "<select class='sel' id='" + id + "' data-k='" + attr(o.k) + "'>";
      (o.opts || []).forEach(function (op) {
        var val = op.v === undefined ? op : op.v, lab = op.t === undefined ? op : op.t;
        input += "<option value='" + attr(val) + "'" +
          (String(val) === String(o.value) ? ' selected' : '') + '>' + esc(lab) + '</option>';
      });
      input += '</select>';
    } else {
      var pre = o.prefix ? "<span class='fpair__pre'>" + esc(o.prefix) + '</span>' : '';
      var suf = o.suffix ? "<span class='fpair__suf'>" + esc(o.suffix) + '</span>' : '';
      var inp = "<input class='inp" + (o.mono ? ' inp--mono' : '') + "' id='" + id +
        "' type='" + attr(o.type || 'text') + "' data-k='" + attr(o.k) + "' value='" +
        attr(o.value === undefined || o.value === null ? '' : o.value) + "'" +
        (o.placeholder ? " placeholder='" + attr(o.placeholder) + "'" : '') +
        (o.min !== undefined ? " min='" + o.min + "'" : '') +
        (o.max !== undefined ? " max='" + o.max + "'" : '') +
        (o.step !== undefined ? " step='" + o.step + "'" : '') +
        (o.readonly ? ' readonly' : '') + '>';
      input = (pre || suf) ? "<div class='fpair'>" + pre + inp + suf + '</div>' : inp;
    }
    return "<label class='f'><span class='f__lab' " + (o.type === 'textarea' || o.type === 'select' ?
      "for='" + id + "'" : "for='" + id + "'") + '>' + esc(o.label) + '</span>' + input +
      (o.hint ? "<span class='f__hint'>" + esc(o.hint) + '</span>' : '') + '</label>';
  }

  /* The switch in admin.css is a real checkbox: the input must sit immediately
     before .sw__t for :checked to reach the track, and .sw__x is the text beside
     it. Using a button with aria-checked would style nothing. */
  function toggle(k, label, checked, hint) {
    return "<label class='sw'><input type='checkbox' data-t='" + attr(k) + "'" +
      (checked ? ' checked' : '') + '>' +
      "<span class='sw__t'></span>" +
      "<span class='sw__x'><b>" + esc(label) + '</b>' +
      (hint ? '<span>' + esc(hint) + '</span>' : '') + '</span></label>';
  }
  function wireToggles(root, onChange) {
    on(root, 'change', '[data-t]', function (e, t) {
      onChange(t.getAttribute('data-t'), !!t.checked, t);
    });
  }

  function card(title, body, opts) {
    opts = opts || {};
    return "<section class='card2" + (opts.cls ? ' ' + opts.cls : '') + "'>" +
      (title ? "<div class='card2__h'><h2>" + esc(title) + '</h2>' +
        (opts.sub ? '<p>' + esc(opts.sub) + '</p>' : '') +
        (opts.actions ? '<div>' + opts.actions + '</div>' : '') + '</div>' : '') +
      "<div class='card2__b" + (opts.flush ? ' card2__b--flush' : '') + "'>" + body + '</div>' +
      (opts.foot ? "<div class='card2__f'>" + opts.foot + '</div>' : '') + '</section>';
  }

  function empty(iconName, title, body, action) {
    return "<div class='empty'>" + icon(iconName) + '<b>' + esc(title) + '</b><p>' +
      esc(body) + '</p>' + (action || '') + '</div>';
  }

  w.APROD = { VIEWS: VIEWS, statusPill: statusPill, stockState: stockState, totalStock: totalStock,
    thumb: thumb, nameCell: nameCell, pager: pager, wirePager: wirePager, searchBar: searchBar,
    wireSearch: wireSearch, keepFocus: keepFocus, field: field, toggle: toggle,
    wireToggles: wireToggles, card: card, empty: empty, selectOf: selectOf, PAGE: PAGE };
  /* Filled in below, once the catalogue and collection helpers exist. The
     theme editor and the homepage builder resolve collections through these
     rather than re-deriving the rules, so a collection means one thing in the
     admin, in the preview and in the shop. */
  /* ==========================================================================
     PRODUCTS — list

     Filter, sort, page, select, act. The query string holds every bit of that
     state so the screen is linkable and the back button behaves.
     ========================================================================== */

  var SORTS = [
    { v: 'new', t: 'Newest first' },
    { v: 'name', t: 'Name A–Z' },
    { v: 'price-hi', t: 'Price, high to low' },
    { v: 'price-lo', t: 'Price, low to high' },
    { v: 'stock-lo', t: 'Stock, low to high' },
    { v: 'best', t: 'Best selling' }
  ];

  function catOptions() {
    var out = [{ v: '', t: 'All categories' }];
    (D.TAXONOMY || []).forEach(function (c) {
      out.push({ v: c.slug, t: c.name });
      (c.subs || []).forEach(function (s) { out.push({ v: c.slug + '/' + s.slug, t: '   ' + s.name }); });
    });
    return out;
  }

  /* One pass over the draft catalogue: filter, then sort. Called on every
     repaint, which is affordable at this size and always correct — there is no
     cached index to fall out of step with an edit. */
  function filterProducts(q) {
    var list = CMS.adminProducts();
    var term = String(q.q || '').trim().toLowerCase();
    var cat = String(q.cat || '');
    var status = String(q.status || '');
    var stock = String(q.stock || '');

    var out = list.filter(function (p) {
      if (status && (p.status || 'active') !== status) return false;
      if (cat) {
        var parts = cat.split('/');
        if (p.cat !== parts[0]) return false;
        if (parts[1] && p.sub !== parts[1]) return false;
      }
      if (stock) {
        var st = stockState(p).key;
        if (stock === 'low' && st !== 'low') return false;
        if (stock === 'out' && st !== 'out') return false;
        if (stock === 'ok' && st !== 'ok') return false;
      }
      if (term) {
        var hay = (p.name + ' ' + (p.brand || '') + ' ' + (p.sku || '') + ' ' +
          (p.subName || '') + ' ' + (p.tags || []).join(' ')).toLowerCase();
        if (hay.indexOf(term) < 0) return false;
      }
      return true;
    });

    var sort = String(q.sort || 'new');
    out.sort(function (a, b) {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'price-hi') return b.price - a.price;
      if (sort === 'price-lo') return a.price - b.price;
      if (sort === 'stock-lo') return totalStock(a) - totalStock(b);
      if (sort === 'best') return (b.popularity || 0) - (a.popularity || 0);
      return (b.added || 0) - (a.added || 0);
    });
    return out;
  }

  function productsBody(c) {
    var q = c.query || {};
    var all = filterProducts(q);
    var page = Math.max(1, parseInt(q.page, 10) || 1);
    var pages = Math.max(1, Math.ceil(all.length / PAGE));
    if (page > pages) page = pages;
    var slice = all.slice((page - 1) * PAGE, page * PAGE);

    var filters =
      selectOf('cat', catOptions(), q.cat || '', "aria-label='Filter by category'") +
      selectOf('status', [
        { v: '', t: 'Any status' }, { v: 'active', t: 'Active' },
        { v: 'draft', t: 'Draft' }, { v: 'archived', t: 'Archived' }
      ], q.status || '', "aria-label='Filter by status'") +
      selectOf('stock', [
        { v: '', t: 'Any stock level' }, { v: 'ok', t: 'In stock' },
        { v: 'low', t: 'Low stock' }, { v: 'out', t: 'Out of stock' }
      ], q.stock || '', "aria-label='Filter by stock'") +
      selectOf('sort', SORTS, q.sort || 'new', "aria-label='Sort products'");

    var head =
      "<div class='phead'><div class='phead__t'><h1>Products</h1>" +
      '<p>' + num(all.length) + ' of ' + num(CMS.adminProducts().length) +
      ' products' + (q.q ? ' matching “' + esc(q.q) + '”' : '') + '</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn' type='button' data-export>" + icon('download') + 'Export CSV</button>' +
      "<button class='abtn abtn--pri' type='button' data-new>" + icon('plus') + 'Add product</button>' +
      '</div></div>';

    var body;
    if (!slice.length) {
      body = empty('box', 'No products match',
        'Try a different search or clear the filters to see the whole catalogue.',
        "<button class='abtn' type='button' data-clear>Clear filters</button>");
    } else {
      var rows = slice.map(function (p) {
        var st = stockState(p);
        var href = '#/products/' + encodeURIComponent(p.id);
        return "<tr data-id='" + attr(p.id) + "'>" +
          "<td><label class='cbx'><input type='checkbox' data-sel='" + attr(p.id) +
            "' aria-label='Select " + attr(p.name) + "'><span class='cbx__b'></span></label></td>" +
          "<td data-l='Product'>" + nameCell(p, href) + '</td>' +
          "<td data-l='Status'>" + statusPill(p.status || 'active') + '</td>' +
          "<td data-l='Price' class='num'>" + money(p.price) +
            (p.mrp > p.price ? "<small style='display:block;color:var(--ad-mute)'>MRP " +
              money(p.mrp) + '</small>' : '') + '</td>' +
          "<td data-l='Stock' class='num'><span class='pill pill--" + st.tone + "'>" +
            num(st.total) + '</span></td>' +
          "<td data-l='Category'>" + esc(p.subName || p.sub || '—') + '</td>' +
          "<td data-l='SKU' class='num'>" + esc(p.sku || '—') + '</td>' +
          "<td class='tbl__x'><div class='rowacts'>" +
            "<a class='abtn abtn--sm' href='" + attr(href) + "'>Edit</a>" +
            "<button class='abtn abtn--sm abtn--icon' type='button' data-dup='" + attr(p.id) +
              "' aria-label='Duplicate " + attr(p.name) + "'>" + icon('copy') + '</button>' +
            "<button class='abtn abtn--sm abtn--icon abtn--danger' type='button' data-del='" + attr(p.id) +
              "' aria-label='Delete " + attr(p.name) + "'>" + icon('trash') + '</button>' +
          '</div></td></tr>';
      }).join('');

      body =
        "<div class='selbar' data-selbar hidden>" +
          "<b data-selcount>0 selected</b><span class='selbar__sp'></span>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='active'>Publish</button>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='draft'>Unpublish</button>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='archived'>Archive</button>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='price'>Update price</button>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='stock'>Update stock</button>" +
          "<button class='abtn abtn--sm abtn--danger' type='button' data-bulk='delete'>Delete</button>" +
        '</div>' +
        "<div class='tw'><table class='tbl'><thead><tr>" +
          "<th><label class='cbx'><input type='checkbox' data-selall aria-label='Select all on this page'>" +
            "<span class='cbx__b'></span></label></th>" +
          '<th>Product</th><th>Status</th><th>Price</th><th>Stock</th>' +
          '<th>Category</th><th>SKU</th><th></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        pager(all.length, page, pages);
    }

    return head + searchBar(q.q, 'Search products, brands or SKUs', filters) +
      card('', body, { flush: true });
  }

  /* Bulk price and stock both ask for a rule rather than a value, because
     "everything to ₹999" is almost never what an operator means. */
  function bulkPrice(ids) {
    S.modal({
      title: 'Update price',
      sub: ids.length + ' product' + (ids.length === 1 ? '' : 's'),
      body:
        field({ k: 'mode', label: 'How', type: 'select', value: 'pct', opts: [
          { v: 'pct', t: 'Reduce by a percentage' },
          { v: 'pctup', t: 'Increase by a percentage' },
          { v: 'set', t: 'Set every price to' }
        ] }) +
        field({ k: 'amount', label: 'Amount', type: 'number', value: 10, min: 0, step: 1 }) +
        "<p class='f__hint'>MRP is left alone, so the discount shown on the storefront " +
        'moves with the new price.</p>',
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-apply>Update price</button>",
      onMount: function (h) {
        on(h.el, 'click', '[data-apply]', function () {
          var mode = h.el.querySelector("[data-k='mode']").value;
          var amt = Number(h.el.querySelector("[data-k='amount']").value) || 0;
          if (amt <= 0) { toast('Enter an amount above zero.', 'err'); return; }
          var n = 0;
          ids.forEach(function (id) {
            var p = CMS.adminProduct(id);
            if (!p) return;
            var next = mode === 'set' ? amt
              : mode === 'pctup' ? Math.round(p.price * (1 + amt / 100))
              : Math.round(p.price * (1 - amt / 100));
            next = Math.max(1, next);
            CMS.saveProduct({ id: id, price: next, mrp: Math.max(p.mrp || 0, next) });
            n++;
          });
          h.close();
          toast(n + ' price' + (n === 1 ? '' : 's') + ' updated in the draft.', 'ok');
          w.ADMIN.render(true);
        });
      }
    });
  }

  function bulkStock(ids) {
    S.modal({
      title: 'Update stock',
      sub: ids.length + ' product' + (ids.length === 1 ? '' : 's'),
      body:
        field({ k: 'mode', label: 'How', type: 'select', value: 'set', opts: [
          { v: 'set', t: 'Set every size to' },
          { v: 'add', t: 'Add to every size' },
          { v: 'sub', t: 'Subtract from every size' }
        ] }) +
        field({ k: 'amount', label: 'Units', type: 'number', value: 10, min: 0, step: 1 }) +
        field({ k: 'reason', label: 'Reason', value: 'Bulk update',
          hint: 'Recorded against every product in the stock history.' }),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-apply>Update stock</button>",
      onMount: function (h) {
        on(h.el, 'click', '[data-apply]', function () {
          var mode = h.el.querySelector("[data-k='mode']").value;
          var amt = Number(h.el.querySelector("[data-k='amount']").value) || 0;
          var reason = h.el.querySelector("[data-k='reason']").value.trim() || 'Bulk update';
          var n = 0;
          ids.forEach(function (id) {
            var p = CMS.adminProduct(id);
            if (!p) return;
            Object.keys(p.stock || {}).forEach(function (size) {
              var have = Number(p.stock[size]) || 0;
              var next = mode === 'set' ? amt : mode === 'add' ? have + amt : Math.max(0, have - amt);
              if (next !== have) CMS.setStock(id, size, next, reason);
            });
            n++;
          });
          h.close();
          toast('Stock updated on ' + n + ' product' + (n === 1 ? '' : 's') + '.', 'ok');
          w.ADMIN.render(true);
        });
      }
    });
  }

  function exportProducts(list) {
    var head = ['ID', 'Name', 'Brand', 'Category', 'Subcategory', 'Status',
      'Price', 'MRP', 'Discount %', 'Stock', 'SKU'];
    var rows = list.map(function (p) {
      return [p.id, p.name, p.brand || '', p.catName || p.cat || '', p.subName || p.sub || '',
        p.status || 'active', p.price, p.mrp, p.discount, totalStock(p), p.sku || ''];
    });
    var csv = [head].concat(rows).map(function (r) {
      return r.map(function (cell) {
        var s = String(cell === null || cell === undefined ? '' : cell);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    var a = d.createElement('a');
    a.href = url;
    a.download = 'nukkad-products-' + A.dateInput(Date.now()) + '.csv';
    d.body.appendChild(a); a.click(); d.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast(list.length + ' products exported.', 'ok');
  }

  var listView = {
    title: 'Products',
    perm: 'products',
    render: productsBody,
    mount: function (c, root) {
      wireSearch(root);
      wirePager(root);
      keepFocus(root, '[data-q]');

      on(root, 'change', '[data-f]', function (e, t) {
        var patch = { page: 1 };
        patch[t.getAttribute('data-f')] = t.value;
        setQuery(patch);
      });
      on(root, 'click', '[data-clear]', function () {
        setQuery({ q: '', cat: '', status: '', stock: '', page: 1 });
      });
      on(root, 'click', '[data-export]', function () { exportProducts(filterProducts(c.query || {})); });
      on(root, 'click', '[data-new]', function () { newProduct(); });

      /* Selection lives in the DOM rather than a module variable, so it clears
         itself the moment the table repaints — a stale id in a bulk action is
         how you delete the wrong product. */
      function selected() {
        return A.qsa('[data-sel]:checked', root).map(function (b) { return b.getAttribute('data-sel'); });
      }
      function paintSel() {
        var ids = selected(), bar = root.querySelector('[data-selbar]');
        if (!bar) return;
        bar.hidden = !ids.length;
        var lab = bar.querySelector('[data-selcount]');
        if (lab) lab.textContent = ids.length + ' selected';
        var all = root.querySelector('[data-selall]');
        var boxes = A.qsa('[data-sel]', root);
        if (all) {
          all.checked = boxes.length > 0 && ids.length === boxes.length;
          all.indeterminate = ids.length > 0 && ids.length < boxes.length;
        }
      }
      on(root, 'change', '[data-sel]', paintSel);
      on(root, 'change', '[data-selall]', function (e, t) {
        A.qsa('[data-sel]', root).forEach(function (b) { b.checked = t.checked; });
        paintSel();
      });

      on(root, 'click', '[data-bulk]', function (e, t) {
        var ids = selected();
        if (!ids.length) { toast('Select a product first.', 'info'); return; }
        var act = t.getAttribute('data-bulk');
        if (act === 'price') return bulkPrice(ids);
        if (act === 'stock') return bulkStock(ids);
        if (act === 'delete') {
          S.confirm({
            title: 'Delete ' + ids.length + ' product' + (ids.length === 1 ? '' : 's') + '?',
            body: 'They come off the storefront when you next publish.',
            detail: 'Archiving keeps the record and its order history intact. Deleting does not.',
            confirm: 'Delete', danger: true
          }).then(function (yes) {
            if (!yes) return;
            CMS.bulkProduct(ids, 'delete');
            toast(ids.length + ' products deleted.', 'ok');
            w.ADMIN.render(true);
          });
          return;
        }
        CMS.bulkProduct(ids, act);
        toast(ids.length + ' products set to ' + (P_STATUS[act] || {}).label + '.', 'ok');
        w.ADMIN.render(true);
      });

      on(root, 'click', '[data-dup]', function (e, t) {
        var p = CMS.duplicateProduct(t.getAttribute('data-dup'));
        if (!p) { toast('That product could not be duplicated.', 'err'); return; }
        toast('Copy created as a draft.', 'ok');
        go('products/' + encodeURIComponent(p.id));
      });

      on(root, 'click', '[data-del]', function (e, t) {
        var id = t.getAttribute('data-del');
        var p = CMS.adminProduct(id);
        if (!p) return;
        S.confirm({
          title: 'Delete ' + p.name + '?',
          body: 'It comes off the storefront when you next publish.',
          detail: 'Archiving instead keeps it out of the shop but leaves the record in place.',
          confirm: 'Delete', danger: true
        }).then(function (yes) {
          if (!yes) return;
          CMS.deleteProduct(id);
          toast('Product deleted.', 'ok');
          w.ADMIN.render(true);
        });
      });
    }
  };

  /* A new product opens the editor on a real record rather than an empty
     form — so every control below has something to write to, and an abandoned
     draft is visible and deletable rather than lost. */
  function newProduct() {
    S.prompt({
      title: 'Add product',
      sub: 'You can change everything else in the editor.',
      label: 'Product name',
      placeholder: 'Oversized cotton tee',
      confirm: 'Create',
      validate: function (v) {
        if (!v) return 'Give the product a name.';
        if (v.length < 3) return 'That name is too short.';
        return '';
      }
    }).then(function (name) {
      if (!name) return;
      var p = CMS.createProduct({ name: name });
      toast('Draft created. It stays off the storefront until you publish it.', 'ok');
      go('products/' + encodeURIComponent(p.id));
    });
  }

  /* ==========================================================================
     PRODUCT EDITOR

     Tabs over one record. Every field writes to a working copy held in the
     closure; Save commits it through CMS.saveProduct in a single write, so a
     half-finished edit never reaches the draft document and the storefront
     never sees a product mid-rename.
     ========================================================================== */

  var EDIT_TABS = [
    { k: 'basic', t: 'Details' },
    { k: 'price', t: 'Pricing' },
    { k: 'stock', t: 'Inventory' },
    { k: 'variants', t: 'Variants' },
    { k: 'media', t: 'Media' },
    { k: 'seo', t: 'SEO' }
  ];

  function subsFor(catSlug) {
    var cat = (D.TAXONOMY || []).filter(function (c) { return c.slug === catSlug; })[0];
    return (cat && cat.subs) || [];
  }

  function basicPane(p) {
    var cats = (D.TAXONOMY || []).map(function (c) { return { v: c.slug, t: c.name }; });
    var subs = subsFor(p.cat).map(function (s) { return { v: s.slug, t: s.name }; });
    return card('Basic information',
      field({ k: 'name', label: 'Product name', value: p.name }) +
      "<div class='frow frow--2'>" +
        field({ k: 'brand', label: 'Brand', value: p.brand }) +
        field({ k: 'gender', label: 'Gender', type: 'select', value: p.gender || p.cat, opts: [
          { v: 'men', t: 'Men' }, { v: 'women', t: 'Women' },
          { v: 'unisex', t: 'Unisex' }, { v: 'accessories', t: 'Accessories' }
        ] }) +
      '</div>' +
      field({ k: 'shortDesc', label: 'Short description', type: 'textarea', rows: 2,
        value: p.shortDesc || p.slogan || '',
        hint: 'One line, shown on the product card and in search results.' }) +
      field({ k: 'description', label: 'Description', type: 'textarea', rows: 6,
        value: p.description || '' }) +
      "<div class='frow frow--2'>" +
        field({ k: 'cat', label: 'Category', type: 'select', value: p.cat, opts: cats }) +
        field({ k: 'sub', label: 'Subcategory', type: 'select', value: p.sub,
          opts: subs.length ? subs : [{ v: p.sub || '', t: p.subName || 'None' }] }) +
      '</div>' +
      field({ k: 'tags', label: 'Tags', value: (p.tags || []).join(', '),
        hint: 'Comma separated. Used by search and by collection rules.' }) +
      "<div class='frow frow--2'>" +
        field({ k: 'fabric', label: 'Fabric', value: p.fabric || '' }) +
        field({ k: 'fit', label: 'Fit', value: p.fit || '' }) +
      '</div>'
    ) +
    card('Publishing',
      field({ k: 'status', label: 'Status', type: 'select', value: p.status || 'active', opts: [
        { v: 'active', t: 'Active — visible in the shop' },
        { v: 'draft', t: 'Draft — hidden from the shop' },
        { v: 'archived', t: 'Archived — hidden, kept on file' }
      ] }) +
      "<div class='frow frow--2'>" +
        field({ k: 'sku', label: 'SKU', value: p.sku || '', mono: true }) +
        field({ k: 'id', label: 'Product ID', value: p.id, mono: true, readonly: true }) +
      '</div>' +
      toggle('isNew', 'New arrival', !!p.isNew, 'Shows the New badge and lists under New arrivals.') +
      toggle('isBest', 'Best seller', !!p.isBest, 'Eligible for the Best sellers collection.')
    );
  }

  function pricePane(p) {
    var disc = p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0;
    var margin = p.costPrice ? Math.round((1 - p.costPrice / p.price) * 100) : null;
    return card('Pricing',
      "<div class='frow frow--2'>" +
        field({ k: 'price', label: 'Selling price', type: 'number', value: p.price,
          prefix: A.currency(), min: 0, step: 1 }) +
        field({ k: 'mrp', label: 'MRP / compare-at price', type: 'number', value: p.mrp,
          prefix: A.currency(), min: 0, step: 1,
          hint: 'Shown struck through when it is above the selling price.' }) +
      '</div>' +
      "<div class='kv'>" +
        "<div class='kv__r'><span>Discount</span><b data-calc-disc>" + disc + '% off</b></div>' +
        "<div class='kv__r'><span>Customer saves</span><b data-calc-save>" +
          money(Math.max(0, p.mrp - p.price)) + '</b></div>' +
      '</div>',
      { sub: 'The storefront works out the discount from these two numbers.' }
    ) +
    card('Cost and tax',
      "<div class='frow frow--2'>" +
        field({ k: 'costPrice', label: 'Cost price', type: 'number', value: p.costPrice || '',
          prefix: A.currency(), min: 0, step: 1, hint: 'Never shown to customers.' }) +
        field({ k: 'taxRate', label: 'Tax rate', type: 'number', value: p.taxRate === undefined ? 5 : p.taxRate,
          suffix: '%', min: 0, max: 50, step: 0.5 }) +
      '</div>' +
      "<div class='kv'><div class='kv__r'><span>Margin</span><b data-calc-margin>" +
        (margin === null ? 'Add a cost price' : margin + '%') + '</b></div></div>'
    );
  }

  function stockPane(p) {
    var st = stockState(p);
    var sizes = p.sizes || [];
    var rows = sizes.map(function (size) {
      var qty = Number((p.stock || {})[size]) || 0;
      return "<tr><td data-l='Size'><b>" + esc(size) + '</b></td>' +
        "<td data-l='In stock' class='num'><input class='inp num' type='number' min='0' step='1' data-stock='" +
          attr(size) + "' value='" + qty + "' aria-label='Stock for size " + attr(size) + "'></td>" +
        "<td data-l='State'>" + (qty <= 0 ? "<span class='pill pill--err'>Out</span>"
          : qty <= (Number(p.lowStockThreshold) || 8) ? "<span class='pill pill--warn'>Low</span>"
          : "<span class='pill pill--ok'>OK</span>") + '</td></tr>';
    }).join('');

    return card('Stock by size',
      (sizes.length
        ? "<div class='tw'><table class='tbl'><thead><tr><th>Size</th><th>In stock</th><th>State</th>" +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
          "<div class='inv__tot'><span>Total across all sizes</span><b data-stock-total>" +
            num(st.total) + ' units</b></div>'
        : empty('stock', 'No sizes yet', 'Add sizes on the Variants tab and they will appear here.')),
      { flush: true, sub: 'Editing a number here is recorded in the stock history.' }
    ) +
    card('Inventory settings',
      "<div class='frow frow--2'>" +
        field({ k: 'lowStockThreshold', label: 'Low stock threshold', type: 'number',
          value: p.lowStockThreshold === undefined ? 8 : p.lowStockThreshold, min: 0, step: 1,
          hint: 'Below this the product is flagged on the inventory screen.' }) +
        field({ k: 'barcode', label: 'Barcode', value: p.barcode || '', mono: true }) +
      '</div>' +
      toggle('trackInventory', 'Track inventory', p.trackInventory !== false,
        'When off, the product can always be added to a bag.') +
      field({ k: 'outOfStockBehaviour', label: 'When out of stock', type: 'select',
        value: p.outOfStockBehaviour || 'hide-size', opts: [
          { v: 'hide-size', t: 'Show the size, marked unavailable' },
          { v: 'hide-product', t: 'Hide the product from listings' },
          { v: 'backorder', t: 'Keep selling — accept back orders' }
        ] })
    );
  }

  /* ---------- variants -----------------------------------------------------
     A variant is a combination of options — Size / Colour / Fit — carrying its
     own price, stock, SKU, barcode and image. The product keeps its own sizes
     and colours as the option lists, and the matrix below is generated from
     them, so adding a size to the list offers the new combinations without
     losing what is already set on the existing ones. */

  function variantKey(parts) { return parts.join(' / '); }

  function variantRows(p) {
    var sizes = (p.sizes || []).slice();
    var colors = (p.colors || []).slice();
    if (!sizes.length) sizes = ['One size'];
    if (!colors.length) colors = [{ key: 'default', name: 'Default', hex: '#888' }];
    var existing = {};
    (p.variants || []).forEach(function (v) { existing[v.key] = v; });

    var out = [];
    colors.forEach(function (col) {
      sizes.forEach(function (size) {
        var key = variantKey([col.name, size]);
        var have = existing[key] || {};
        out.push({
          key: key, size: size, colorKey: col.key, colorName: col.name, colorHex: col.hex,
          price: have.price === undefined || have.price === '' ? p.price : have.price,
          stock: have.stock === undefined ? (Number((p.stock || {})[size]) || 0) : have.stock,
          sku: have.sku || (p.sku ? p.sku + '-' + String(col.key).slice(0, 3).toUpperCase() + '-' + size : ''),
          barcode: have.barcode || '',
          image: have.image || ''
        });
      });
    });
    return out;
  }

  function variantsPane(p) {
    var rows = variantRows(p);
    var sizeChips = (p.sizes || []).map(function (s) {
      return "<span class='chip2'>" + esc(s) +
        "<button type='button' data-rmsize='" + attr(s) + "' aria-label='Remove size " +
        attr(s) + "'>&times;</button></span>";
    }).join('');
    var colorChips = (p.colors || []).map(function (c) {
      return "<span class='chip2'><i class='chip2__sw' style='background:" + attr(c.hex) + "'></i>" +
        esc(c.name) + "<button type='button' data-rmcolor='" + attr(c.key) +
        "' aria-label='Remove colour " + attr(c.name) + "'>&times;</button></span>";
    }).join('');

    var body =
      "<div class='vopt'><div class='vopt__h'><b>Sizes</b>" +
        "<button class='vadd' type='button' data-addsize>" + icon('plus') + 'Add size</button></div>' +
        "<div class='chips'>" + (sizeChips || "<span class='f__hint'>No sizes yet.</span>") + '</div></div>' +
      "<div class='vopt'><div class='vopt__h'><b>Colours</b>" +
        "<button class='vadd' type='button' data-addcolor>" + icon('plus') + 'Add colour</button></div>' +
        "<div class='chips'>" + (colorChips || "<span class='f__hint'>No colours yet.</span>") + '</div></div>';

    var matrix = rows.length
      ? "<div class='tw'><table class='tbl vmat'><thead><tr>" +
        '<th>Variant</th><th>Price</th><th>Stock</th><th>SKU</th><th>Barcode</th>' +
        '</tr></thead><tbody>' + rows.map(function (v) {
          return "<tr data-vk='" + attr(v.key) + "'>" +
            "<td data-l='Variant'><div class='tcell'><i class='chip2__sw' style='background:" +
              attr(v.colorHex) + "'></i><div><b>" + esc(v.colorName) + '</b><small>' +
              esc(v.size) + '</small></div></div></td>' +
            "<td data-l='Price' class='num'><input class='inp' type='number' min='0' step='1' data-v='price' value='" +
              attr(v.price) + "' aria-label='Price for " + attr(v.key) + "'></td>" +
            "<td data-l='Stock' class='num'><input class='inp' type='number' min='0' step='1' data-v='stock' value='" +
              attr(v.stock) + "' aria-label='Stock for " + attr(v.key) + "'></td>" +
            "<td data-l='SKU'><input class='inp inp--mono' type='text' data-v='sku' value='" +
              attr(v.sku) + "' aria-label='SKU for " + attr(v.key) + "'></td>" +
            "<td data-l='Barcode'><input class='inp inp--mono' type='text' data-v='barcode' value='" +
              attr(v.barcode) + "' aria-label='Barcode for " + attr(v.key) + "'></td>" +
          '</tr>';
        }).join('') + '</tbody></table></div>'
      : empty('layers', 'No variants yet', 'Add at least one size or colour to build the matrix.');

    return card('Options', body, { sub: 'Sizes and colours combine into the variants below.' }) +
      card('Variants', matrix, { flush: true,
        sub: rows.length + ' combination' + (rows.length === 1 ? '' : 's') +
          '. Stock set here is written back to the size it belongs to.' });
  }

  /* ---------- media --------------------------------------------------------
     Images are stored as URLs or as data URLs from an upload. Reordering is
     drag and drop with keyboard equivalents, because a drag-only control is
     unusable for anyone not using a mouse. */

  function mediaPane(p) {
    var imgs = (p.images || []).slice();
    var tiles = imgs.map(function (src, i) {
      return "<figure class='mtile" + (i === 0 ? ' mtile--pri' : '') + "' draggable='true' data-mi='" + i + "'>" +
        "<img src='" + attr(src) + "' alt='' loading='lazy'>" +
        (i === 0 ? "<span class='mtile__pri'>Primary</span>" : '') +
        "<div class='mtile__a'>" +
          (i === 0 ? '' : "<button type='button' data-mpri='" + i + "' aria-label='Make primary'>" +
            icon('star') + '</button>') +
          "<button type='button' data-mup='" + i + "' aria-label='Move earlier'" +
            (i === 0 ? ' disabled' : '') + '>' + icon('chevl') + '</button>' +
          "<button type='button' data-mdn='" + i + "' aria-label='Move later'" +
            (i === imgs.length - 1 ? ' disabled' : '') + '>' + icon('chev') + '</button>' +
          "<button type='button' data-mrep='" + i + "' aria-label='Replace image'>" + icon('refresh') + '</button>' +
          "<button type='button' data-mdel='" + i + "' aria-label='Delete image'>" + icon('trash') + '</button>' +
        '</div></figure>';
    }).join('');

    var vids = (p.videos || []).map(function (src, i) {
      return "<div class='secrow'><div class='secrow__t'><b>" + esc(A.truncate(src, 52)) + '</b>' +
        '<span>Video</span></div>' +
        "<div class='secrow__a'><button class='abtn abtn--sm abtn--danger' type='button' data-vdel='" +
        i + "'>Remove</button></div></div>";
    }).join('');

    return card('Images',
      (imgs.length
        ? "<div class='mgrid' data-mgrid>" + tiles + '</div>'
        : empty('image', 'No images yet', 'Upload a file or paste an image URL.')) +
      "<div class='mdrop' data-mdrop tabindex='0' role='button' " +
        "aria-label='Add images — drop files here, or activate to choose files'>" +
        icon('upload') + '<b>Drop images here</b><span>or choose files · paste a URL below</span></div>' +
      "<input type='file' accept='image/*' multiple hidden data-mfile>" +
      "<div class='frow frow--2' style='margin-top:12px'>" +
        "<label class='f'><span class='f__lab'>Add by URL</span>" +
          "<input class='inp' type='url' data-murl placeholder='https://…'></label>" +
        "<div style='display:flex;align-items:flex-end'>" +
          "<button class='abtn' type='button' data-maddurl>Add image</button></div>" +
      '</div>',
      { sub: 'The first image is the one shown on product cards. Drag to reorder.' }
    ) +
    card('Videos',
      (vids || empty('play', 'No videos', 'Add a video URL to show it on the product page.')) +
      "<div class='frow frow--2' style='margin-top:12px'>" +
        "<label class='f'><span class='f__lab'>Video URL</span>" +
          "<input class='inp' type='url' data-vurl placeholder='https://…'></label>" +
        "<div style='display:flex;align-items:flex-end'>" +
          "<button class='abtn' type='button' data-vadd>Add video</button></div>" +
      '</div>', { flush: !vids });
  }

  function seoPane(p) {
    var seo = p.seo || {};
    var title = seo.title || p.name;
    var desc = seo.description || p.shortDesc || '';
    return card('Search engine listing',
      "<div class='card2' style='margin-bottom:14px;background:var(--ad-bg-2)'><div class='card2__b'>" +
        "<div style='color:#1a0dab;font-size:15px' data-seo-t>" + esc(A.truncate(title, 60)) + '</div>' +
        "<div style='color:#006621;font-size:12.5px' data-seo-u>nukkad.example/p/" +
          esc(seo.slug || A.slugify(p.name)) + '</div>' +
        "<div style='color:var(--ad-ink-2);font-size:13px' data-seo-d>" +
          esc(A.truncate(desc, 155) || 'Add a meta description to control this line.') + '</div>' +
      '</div></div>' +
      field({ k: 'seo.title', label: 'SEO title', value: seo.title || '',
        placeholder: p.name, hint: 'Around 60 characters. Falls back to the product name.' }) +
      field({ k: 'seo.description', label: 'Meta description', type: 'textarea', rows: 3,
        value: seo.description || '', placeholder: p.shortDesc || '',
        hint: 'Around 155 characters.' }) +
      "<div class='frow frow--2'>" +
        field({ k: 'seo.slug', label: 'URL slug', value: seo.slug || A.slugify(p.name), mono: true }) +
        field({ k: 'seo.canonical', label: 'Canonical URL', value: seo.canonical || '',
          placeholder: 'Leave empty for the default' }) +
      '</div>' +
      field({ k: 'seo.keywords', label: 'Keywords', value: seo.keywords || '',
        hint: 'Comma separated.' }) +
      field({ k: 'seo.ogImage', label: 'Social share image', value: seo.ogImage || '',
        placeholder: 'Defaults to the primary product image' })
    );
  }

  /* ---------- the editor screen -------------------------------------------- */

  /* The working copy. Edits accumulate here and are written in one call on
     Save, so an abandoned edit changes nothing and a save is atomic. */
  var edit = null;

  function setNested(obj, path, value) {
    var parts = path.split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
  }

  function editorBody(c) {
    var id = decodeURIComponent(c.parts[0] || '');
    var p = CMS.adminProduct(id);
    if (!p) {
      edit = null;
      return "<div class='phead'><div class='phead__t'><h1>Product not found</h1>" +
        '<p>Nothing on file with the id <code>' + esc(id) + '</code>.</p></div></div>' +
        card('', empty('box', 'That product is gone',
          'It may have been deleted. The list shows everything still on file.',
          "<a class='abtn abtn--pri' href='#/products'>Back to products</a>"), { flush: true });
    }

    /* A fresh working copy whenever the editor opens on a different product,
       or after a save — never carried across records. */
    if (!edit || edit.id !== p.id) edit = CMS.clone(p);

    var tab = String((c.query || {}).tab || 'basic');
    if (!EDIT_TABS.filter(function (t) { return t.k === tab; }).length) tab = 'basic';

    /* admin.css paints the active tab from .is-on; aria-selected carries the
       same fact to assistive tech. Both are needed — neither implies the other. */
    var tabs = "<div class='tabs' role='tablist'>" + EDIT_TABS.map(function (t) {
      return "<button role='tab' type='button' data-tab='" + t.k + "'" +
        (t.k === tab ? " class='is-on'" : '') + " aria-selected='" +
        (t.k === tab ? 'true' : 'false') + "'>" + esc(t.t) + '</button>';
    }).join('') + '</div>';

    var pane = tab === 'price' ? pricePane(edit)
      : tab === 'stock' ? stockPane(edit)
      : tab === 'variants' ? variantsPane(edit)
      : tab === 'media' ? mediaPane(edit)
      : tab === 'seo' ? seoPane(edit)
      : basicPane(edit);

    var st = stockState(edit);
    var head =
      "<div class='phead'><div class='phead__t'>" +
        '<h1>' + esc(edit.name) + '</h1>' +
        '<p>' + statusPill(edit.status || 'active') + ' · ' +
          "<span class='pill pill--" + st.tone + "'>" + esc(st.label) + '</span> · ' +
          esc(edit.subName || edit.sub || '') + ' · ' + money(edit.price) + '</p>' +
      '</div>' +
      "<div class='phead__a'>" +
        "<a class='abtn' href='#/products'>" + icon('arrowl') + 'All products</a>' +
        "<button class='abtn' type='button' data-view>" + icon('external') + 'View in shop</button>' +
        "<button class='abtn' type='button' data-dup2>" + icon('copy') + 'Duplicate</button>' +
        "<button class='abtn abtn--pri' type='button' data-save>" + icon('save') + 'Save product</button>' +
      '</div></div>';

    return head + tabs + "<div class='dgrid'>" + pane + '</div>';
  }

  /* Read every field on the current pane into the working copy. Called before
     a tab switch and before a save, so moving between tabs never loses input. */
  function harvest(root) {
    if (!edit) return;
    A.qsa('[data-k]', root).forEach(function (el) {
      var k = el.getAttribute('data-k');
      if (k === 'id') return;
      var v = el.value;
      if (el.type === 'number') v = v === '' ? '' : Number(v);
      if (k === 'tags') v = String(v).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      setNested(edit, k, v);
    });

    /* Stock inputs on the Inventory tab. */
    A.qsa('[data-stock]', root).forEach(function (el) {
      edit.stock = edit.stock || {};
      edit.stock[el.getAttribute('data-stock')] = Math.max(0, Number(el.value) || 0);
    });

    /* The variant matrix. Stock set on a variant is also written back to the
       size total, so the two views of the same number cannot disagree. */
    var vrows = A.qsa('[data-vk]', root);
    if (vrows.length) {
      var vs = [], bySize = {};
      vrows.forEach(function (tr) {
        var key = tr.getAttribute('data-vk');
        var get = function (n) {
          var el = tr.querySelector("[data-v='" + n + "']");
          return el ? el.value : '';
        };
        var stock = Math.max(0, Number(get('stock')) || 0);
        var parts = key.split(' / ');
        var size = parts[parts.length - 1];
        bySize[size] = (bySize[size] || 0) + stock;
        vs.push({
          key: key, size: size, colorName: parts[0],
          price: Number(get('price')) || 0, stock: stock,
          sku: get('sku'), barcode: get('barcode')
        });
      });
      edit.variants = vs;
      edit.stock = edit.stock || {};
      Object.keys(bySize).forEach(function (size) {
        if (edit.stock[size] !== undefined || (edit.sizes || []).indexOf(size) >= 0) {
          edit.stock[size] = bySize[size];
        }
      });
    }
  }

  /* Stock is the one field that cannot be written by a plain save: it carries
     a history, so each changed size goes through adjustStock and the reason
     lands in the log the inventory screen reads. */
  function saveEdit(root, quiet) {
    harvest(root);
    var before = CMS.adminProduct(edit.id) || {};
    var stock = edit.stock || {};
    var payload = CMS.clone(edit);
    delete payload.stock;

    if (payload.mrp && payload.price && payload.mrp < payload.price) {
      toast('MRP is below the selling price — the discount would be negative.', 'err');
      return false;
    }
    if (!String(payload.name || '').trim()) {
      toast('A product needs a name.', 'err');
      return false;
    }

    CMS.saveProduct(payload);
    Object.keys(stock).forEach(function (size) {
      var had = Number((before.stock || {})[size]) || 0;
      var now = Number(stock[size]) || 0;
      if (had !== now) CMS.setStock(edit.id, size, now, 'Edited on the product screen');
    });

    edit = null;
    if (!quiet) toast('Saved to the draft. Publish when you are ready for shoppers to see it.', 'ok');
    return true;
  }

  var editView = {
    title: 'Product',
    perm: 'products',
    render: editorBody,
    mount: function (c, root) {
      if (edit) w.ADMIN.setTrail(edit.name);

      on(root, 'click', '[data-tab]', function (e, t) {
        harvest(root);
        setQuery({ tab: t.getAttribute('data-tab') });
      });

      /* Live arithmetic on the pricing tab: the discount a shopper will see,
         recalculated as the numbers are typed rather than after a save. */
      function recalc() {
        var priceEl = root.querySelector("[data-k='price']");
        var mrpEl = root.querySelector("[data-k='mrp']");
        var costEl = root.querySelector("[data-k='costPrice']");
        if (!priceEl || !mrpEl) return;
        var price = Number(priceEl.value) || 0, mrp = Number(mrpEl.value) || 0;
        var disc = mrp > price && mrp > 0 ? Math.round((1 - price / mrp) * 100) : 0;
        var dEl = root.querySelector('[data-calc-disc]');
        var sEl = root.querySelector('[data-calc-save]');
        var mEl = root.querySelector('[data-calc-margin]');
        if (dEl) dEl.textContent = disc + '% off';
        if (sEl) sEl.textContent = money(Math.max(0, mrp - price));
        if (mEl) {
          var cost = costEl ? Number(costEl.value) || 0 : 0;
          mEl.textContent = cost > 0 && price > 0 ? Math.round((1 - cost / price) * 100) + '%'
            : 'Add a cost price';
        }
      }
      on(root, 'input', "[data-k='price'],[data-k='mrp'],[data-k='costPrice']", recalc);

      /* Running stock total on the inventory tab. */
      on(root, 'input', '[data-stock]', function () {
        var t = 0;
        A.qsa('[data-stock]', root).forEach(function (el) { t += Number(el.value) || 0; });
        var el = root.querySelector('[data-stock-total]');
        if (el) el.textContent = num(t) + ' units';
      });

      /* The SEO preview mirrors what a search result would show. */
      on(root, 'input', "[data-k^='seo.']", function () {
        var g = function (k) { var el = root.querySelector("[data-k='seo." + k + "']"); return el ? el.value : ''; };
        var t = root.querySelector('[data-seo-t]'), u = root.querySelector('[data-seo-u]');
        var dd = root.querySelector('[data-seo-d]');
        if (t) t.textContent = A.truncate(g('title') || edit.name, 60);
        if (u) u.textContent = 'nukkad.example/p/' + (g('slug') || A.slugify(edit.name));
        if (dd) dd.textContent = A.truncate(g('description') || edit.shortDesc || '', 155) ||
          'Add a meta description to control this line.';
      });

      /* Changing category refills the subcategory list, so the pair can never
         name a subcategory that does not belong to the chosen category. */
      on(root, 'change', "[data-k='cat']", function (e, t) {
        harvest(root);
        var subs = subsFor(t.value);
        edit.cat = t.value;
        if (subs.length) { edit.sub = subs[0].slug; edit.subName = subs[0].name; }
        w.ADMIN.render(true);
      });
      on(root, 'change', "[data-k='sub']", function (e, t) {
        var s = subsFor(edit.cat).filter(function (x) { return x.slug === t.value; })[0];
        if (s) { edit.sub = s.slug; edit.subName = s.name; edit.sizes = s.sizes || edit.sizes; }
      });
      on(root, 'change', "[data-k='status']", function (e, t) { edit.status = t.value; });

      wireToggles(root, function (k, v) { edit[k] = v; });

      on(root, 'click', '[data-save]', function () {
        var name = edit.name;
        if (saveEdit(root)) {
          w.ADMIN.paintBell();
          w.ADMIN.render(true);
          w.ADMIN.setTrail(name);
        }
      });

      on(root, 'click', '[data-dup2]', function () {
        harvest(root);
        var copy = CMS.duplicateProduct(edit.id);
        if (!copy) { toast('That product could not be duplicated.', 'err'); return; }
        edit = null;
        toast('Copy created as a draft.', 'ok');
        go('products/' + encodeURIComponent(copy.id));
      });

      /* "View in shop" opens the storefront in preview, so a draft product is
         actually visible — the published site would not show it. */
      on(root, 'click', '[data-view]', function () {
        CMS.setPreview(true);
        w.open('../index.html#/product/' + encodeURIComponent(edit.id), '_blank');
      });

      wireVariants(root);
      wireMedia(root);
    },
    unmount: function () { edit = null; }
  };

  /* One route, two screens. parseHash() turns #/products/nk-1001 into route
     'products' with parts ['nk-1001'], so the editor cannot be registered under
     a key of its own — the router would never look for it. This picks the screen
     from the path and forwards the rest of the view contract to it, remembering
     which one is live so unmount() reaches the right one. */
  var activeSub = null;
  VIEWS.products = {
    title: 'Products',
    perm: 'products',
    render: function (c) {
      activeSub = (c.parts && c.parts.length) ? editView : listView;
      return activeSub.render(c);
    },
    mount: function (c, root) {
      if (activeSub && activeSub.mount) activeSub.mount(c, root);
    },
    unmount: function () {
      if (activeSub && activeSub.unmount) activeSub.unmount();
      activeSub = null;
    }
  };

  /* ---------- variant wiring ----------------------------------------------- */

  function wireVariants(root) {
    on(root, 'click', '[data-addsize]', function () {
      S.prompt({
        title: 'Add size',
        label: 'Size',
        placeholder: 'XL',
        confirm: 'Add',
        validate: function (v) {
          if (!v) return 'Give the size a name.';
          if ((edit.sizes || []).indexOf(v) >= 0) return 'That size is already on the list.';
          return '';
        }
      }).then(function (v) {
        if (!v) return;
        harvest(root);
        edit.sizes = (edit.sizes || []).concat([v]);
        edit.stock = edit.stock || {};
        if (edit.stock[v] === undefined) edit.stock[v] = 0;
        w.ADMIN.render(true);
      });
    });

    on(root, 'click', '[data-rmsize]', function (e, t) {
      var size = t.getAttribute('data-rmsize');
      harvest(root);
      edit.sizes = (edit.sizes || []).filter(function (s) { return s !== size; });
      if (edit.stock) delete edit.stock[size];
      edit.variants = (edit.variants || []).filter(function (v) { return v.size !== size; });
      w.ADMIN.render(true);
    });

    /* Colours come from the palette the storefront already knows how to draw,
       so a colour chosen here has a real swatch on the product page. */
    on(root, 'click', '[data-addcolor]', function () {
      var taken = {};
      (edit.colors || []).forEach(function (c) { taken[c.key] = 1; });
      var opts = Object.keys(D.COLORS || {}).filter(function (k) { return !taken[k]; });
      if (!opts.length) { toast('Every colour in the palette is already on this product.', 'info'); return; }
      S.modal({
        title: 'Add colour',
        size: 'sm',
        body: "<div class='chips'>" + opts.map(function (k) {
          var c = D.COLORS[k];
          return "<button class='chip2' type='button' data-pick='" + attr(k) + "'>" +
            "<i class='chip2__sw' style='background:" + attr(c.hex) + "'></i>" + esc(c.name) + '</button>';
        }).join('') + '</div>',
        foot: "<button class='abtn' type='button' data-mx>Cancel</button>",
        onMount: function (h) {
          on(h.el, 'click', '[data-pick]', function (e, t) {
            var k = t.getAttribute('data-pick'), c = D.COLORS[k];
            harvest(root);
            edit.colors = (edit.colors || []).concat([{ key: k, name: c.name, hex: c.hex, fam: c.fam }]);
            h.close();
            w.ADMIN.render(true);
          });
        }
      });
    });

    on(root, 'click', '[data-rmcolor]', function (e, t) {
      var key = t.getAttribute('data-rmcolor');
      harvest(root);
      edit.colors = (edit.colors || []).filter(function (c) { return c.key !== key; });
      w.ADMIN.render(true);
    });
  }

  /* ---------- media wiring -------------------------------------------------
     Uploads are read as data URLs. That keeps the whole thing working from
     file:// with no server to post to, and it is the same storage the rest of
     the CMS uses; when a backend arrives, this is the one function that
     changes — read the file, hand it to an upload endpoint, store the URL. */

  function readFiles(files, done) {
    var out = [], left = files.length;
    if (!left) return done(out);
    Array.prototype.forEach.call(files, function (f, i) {
      if (!/^image\//.test(f.type)) { if (!--left) done(out); return; }
      if (f.size > 3 * 1024 * 1024) {
        toast(f.name + ' is over 3MB — pick a smaller file.', 'err');
        if (!--left) done(out);
        return;
      }
      var r = new FileReader();
      r.onload = function () { out[i] = r.result; if (!--left) done(out.filter(Boolean)); };
      r.onerror = function () { if (!--left) done(out.filter(Boolean)); };
      r.readAsDataURL(f);
    });
  }

  function addImages(srcs, root) {
    if (!srcs.length) return;
    edit.images = (edit.images || []).concat(srcs);
    toast(srcs.length + ' image' + (srcs.length === 1 ? '' : 's') + ' added.', 'ok');
    w.ADMIN.render(true);
  }

  function wireMedia(root) {
    var file = root.querySelector('[data-mfile]');
    var drop = root.querySelector('[data-mdrop]');

    if (drop && file) {
      var openPicker = function () { file.click(); };
      drop.addEventListener('click', openPicker);
      drop.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); }
      });
      file.addEventListener('change', function () {
        harvest(root);
        readFiles(file.files, function (srcs) { addImages(srcs, root); });
        file.value = '';
      });
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-on'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function () { drop.classList.remove('is-on'); });
      });
      drop.addEventListener('drop', function (e) {
        e.preventDefault();
        harvest(root);
        readFiles((e.dataTransfer && e.dataTransfer.files) || [], function (srcs) { addImages(srcs, root); });
      });
    }

    on(root, 'click', '[data-maddurl]', function () {
      var el = root.querySelector('[data-murl]');
      var v = el && el.value.trim();
      if (!v) { toast('Paste an image URL first.', 'info'); return; }
      harvest(root);
      addImages([v], root);
    });

    on(root, 'click', '[data-vadd]', function () {
      var el = root.querySelector('[data-vurl]');
      var v = el && el.value.trim();
      if (!v) { toast('Paste a video URL first.', 'info'); return; }
      harvest(root);
      edit.videos = (edit.videos || []).concat([v]);
      w.ADMIN.render(true);
    });
    on(root, 'click', '[data-vdel]', function (e, t) {
      harvest(root);
      edit.videos = (edit.videos || []).filter(function (x, i) { return i !== Number(t.getAttribute('data-vdel')); });
      w.ADMIN.render(true);
    });

    function reorder(from, to) {
      var imgs = (edit.images || []).slice();
      if (from < 0 || from >= imgs.length || to < 0 || to >= imgs.length) return;
      imgs.splice(to, 0, imgs.splice(from, 1)[0]);
      edit.images = imgs;
      w.ADMIN.render(true);
    }

    on(root, 'click', '[data-mpri]', function (e, t) {
      harvest(root);
      reorder(Number(t.getAttribute('data-mpri')), 0);
      toast('Primary image set.', 'ok');
    });
    on(root, 'click', '[data-mup]', function (e, t) {
      var i = Number(t.getAttribute('data-mup'));
      harvest(root); reorder(i, i - 1);
    });
    on(root, 'click', '[data-mdn]', function (e, t) {
      var i = Number(t.getAttribute('data-mdn'));
      harvest(root); reorder(i, i + 1);
    });
    on(root, 'click', '[data-mdel]', function (e, t) {
      var i = Number(t.getAttribute('data-mdel'));
      harvest(root);
      edit.images = (edit.images || []).filter(function (x, n) { return n !== i; });
      w.ADMIN.render(true);
    });
    on(root, 'click', '[data-mrep]', function (e, t) {
      var i = Number(t.getAttribute('data-mrep'));
      S.prompt({
        title: 'Replace image', label: 'Image URL', type: 'url',
        value: (edit.images || [])[i] || '', confirm: 'Replace'
      }).then(function (v) {
        if (!v) return;
        harvest(root);
        edit.images[i] = v;
        w.ADMIN.render(true);
      });
    });

    /* Drag to reorder, with the keyboard arrows above as the equal-footing
       alternative rather than an afterthought. */
    var grid = root.querySelector('[data-mgrid]');
    if (grid) {
      var dragging = -1;
      on(grid, 'dragstart', '[data-mi]', function (e, t) {
        dragging = Number(t.getAttribute('data-mi'));
        t.classList.add('is-drag');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragging)); }
      });
      on(grid, 'dragend', '[data-mi]', function (e, t) { t.classList.remove('is-drag'); dragging = -1; });
      on(grid, 'dragover', '[data-mi]', function (e) { e.preventDefault(); });
      on(grid, 'drop', '[data-mi]', function (e, t) {
        e.preventDefault();
        var to = Number(t.getAttribute('data-mi'));
        var from = dragging >= 0 ? dragging : Number((e.dataTransfer && e.dataTransfer.getData('text/plain')) || -1);
        if (from < 0 || from === to) return;
        harvest(root);
        reorder(from, to);
      });
    }
  }

  /* ==========================================================================
     CATEGORIES

     The taxonomy in data.js is the shape of the shop. The admin does not
     rewrite that file — it keeps an overlay of edits (label, description,
     image, enabled, order) in the draft document, and the storefront reads
     the two together. So a category can be renamed or hidden without losing
     the products filed under it.
     ========================================================================== */

  /* cms.js already seeds a categories array into the draft — one entry per
     category, each carrying its subs, mirrored from the taxonomy. These screens
     edit that array in place rather than inventing a second shape beside it,
     because it is the same array the storefront and the homepage builder read.
     setDoc() writes it back, marks the draft dirty and logs the change. */
  function cats() {
    return (CMS.getDoc('categories', []) || []).slice()
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function saveCats(list, label) {
    CMS.setDoc('categories', list, label || 'Category updated');
  }

  /* One path shape addresses both levels: 'men' is a category, 'men/shirts' a
     subcategory of it. Returns the array as well as the node so a caller can
     mutate and save without looking either up twice. */
  function findCat(path) {
    var parts = String(path).split('/');
    var list = CMS.getDoc('categories', []) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].slug !== parts[0]) continue;
      if (!parts[1]) return { list: list, node: list[i], parent: null };
      var subs = list[i].subs || [];
      for (var j = 0; j < subs.length; j++) {
        if (subs[j].slug === parts[1]) return { list: list, node: subs[j], parent: list[i] };
      }
      return null;
    }
    return null;
  }
  function saveCatMeta(path, patch) {
    var hit = findCat(path);
    if (!hit) return false;
    Object.keys(patch).forEach(function (k) { hit.node[k] = patch[k]; });
    saveCats(hit.list, 'Category updated');
    return true;
  }

  function countsByCat() {
    var by = {};
    CMS.adminProducts().forEach(function (p) {
      by[p.cat] = (by[p.cat] || 0) + 1;
      by[p.cat + '/' + p.sub] = (by[p.cat + '/' + p.sub] || 0) + 1;
    });
    return by;
  }

  function categoriesBody() {
    var counts = countsByCat();
    var list = cats();

    var body = list.map(function (c, ci) {
      var subs = (c.subs || []).slice()
        .sort(function (a, b) { return (a.order || 0) - (b.order || 0); })
        .map(function (s) {
        var key = c.slug + '/' + s.slug;
        return "<div class='secrow' data-sub='" + attr(key) + "'>" +
          "<span class='secrow__g'>" + icon('grip') + '</span>' +
          "<div class='secrow__t'><b>" + esc(s.name) + '</b>' +
          '<span>' + num(counts[key] || 0) + ' products · ' +
            esc(s.description || 'No description') + '</span></div>' +
          "<div class='secrow__a'>" +
            (s.enabled === false ? "<span class='pill pill--none'>Hidden</span>" : '') +
            "<a class='abtn abtn--sm' href='#/products?cat=" + attr(key) + "'>Products</a>" +
            "<button class='abtn abtn--sm' type='button' data-editcat='" + attr(key) + "'>Edit</button>" +
          '</div></div>';
      }).join('');

      return card(c.name,
        "<div class='secs'>" + (subs || empty('tag', 'No subcategories',
          'This category has no subcategories yet.')) + '</div>',
        {
          flush: true,
          sub: num(counts[c.slug] || 0) + ' products' +
            (c.enabled === false ? ' · hidden from the shop' : ''),
          actions:
            "<button class='abtn abtn--sm' type='button' data-mvcat='up' data-i='" + ci + "'" +
              (ci === 0 ? ' disabled' : '') + " aria-label='Move up'>" + icon('up') + '</button>' +
            "<button class='abtn abtn--sm' type='button' data-mvcat='down' data-i='" + ci + "'" +
              (ci === list.length - 1 ? ' disabled' : '') + " aria-label='Move down'>" + icon('down') + '</button>' +
            "<button class='abtn abtn--sm' type='button' data-editcat='" + attr(c.slug) + "'>Edit</button>" +
            "<button class='abtn abtn--sm' type='button' data-newsub='" + attr(c.slug) + "'>Add subcategory</button>"
        });
    }).join('');

    return "<div class='phead'><div class='phead__t'><h1>Categories</h1>" +
      '<p>The shape of the shop. Rename, describe, hide or reorder — products stay where they are.</p>' +
      "</div></div><div class='dgrid'>" +
      (body || card('', empty('tag', 'No categories yet',
        'The catalogue has no taxonomy to edit.'), { flush: true })) + '</div>';
  }

  function editCatModal(path) {
    var hit = findCat(path);
    if (!hit) { toast('That category is no longer on file.', 'err'); return; }
    var c = hit.node, seo = c.seo || {};

    S.modal({
      title: 'Edit ' + c.name,
      sub: hit.parent ? 'Subcategory of ' + hit.parent.name : 'Top-level category',
      size: 'lg',
      body:
        field({ k: 'name', label: 'Display name', value: c.name,
          hint: 'What shoppers see. The internal slug does not change.' }) +
        field({ k: 'description', label: 'Description', type: 'textarea', rows: 3,
          value: c.description || '' }) +
        "<div class='frow frow--2'>" +
          field({ k: 'image', label: 'Category image URL', value: c.image || '' }) +
          (hit.parent ? '' : field({ k: 'banner', label: 'Banner image URL', value: c.banner || '' })) +
        '</div>' +
        field({ k: 'seo.title', label: 'SEO title', value: seo.title || '' }) +
        field({ k: 'seo.description', label: 'Meta description', type: 'textarea', rows: 2,
          value: seo.description || '' }) +
        toggle('enabled', 'Show in the shop', c.enabled !== false,
          'Hiding a category removes it from menus and listings.'),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-savecat>Save category</button>",
      onMount: function (h) {
        var enabled = c.enabled !== false;
        wireToggles(h.el, function (k, v) { enabled = v; });
        on(h.el, 'click', '[data-savecat]', function () {
          var patch = { enabled: enabled, seo: CMS.clone(seo) };
          A.qsa('[data-k]', h.el).forEach(function (el) {
            var k = el.getAttribute('data-k');
            if (k.indexOf('seo.') === 0) patch.seo[k.slice(4)] = el.value;
            else patch[k] = el.value;
          });
          if (!String(patch.name || '').trim()) { toast('A category needs a name.', 'err'); return; }
          saveCatMeta(path, patch);
          h.close();
          toast('Category saved to the draft.', 'ok');
          w.ADMIN.render(true);
        });
      }
    });
  }

  VIEWS.categories = {
    title: 'Categories',
    perm: 'products',
    render: categoriesBody,
    mount: function (c, root) {
      on(root, 'click', '[data-editcat]', function (e, t) { editCatModal(t.getAttribute('data-editcat')); });

      /* Reordering writes an order number onto every category, not just the two
         that swapped, so the list can never end up with ties or gaps. */
      on(root, 'click', '[data-mvcat]', function (e, t) {
        if (t.disabled) return;
        var i = Number(t.getAttribute('data-i'));
        var dir = t.getAttribute('data-mvcat') === 'up' ? -1 : 1;
        var list = cats();
        if (i + dir < 0 || i + dir >= list.length) return;
        list.splice(i + dir, 0, list.splice(i, 1)[0]);
        list.forEach(function (cat, n) { cat.order = n; });
        saveCats(list, 'Categories reordered');
        toast('Order saved.', 'ok');
        w.ADMIN.render(true);
      });

      /* A new subcategory is a real entry in the draft's category array — the
         same array the storefront navigation reads — not a row that vanishes
         on reload. Products can be filed under it from the product editor. */
      on(root, 'click', '[data-newsub]', function (e, t) {
        var parent = t.getAttribute('data-newsub');
        S.prompt({
          title: 'Add subcategory',
          sub: 'Under ' + parent,
          label: 'Name',
          placeholder: 'Linen shirts',
          confirm: 'Add',
          validate: function (v) { return v ? '' : 'Give the subcategory a name.'; }
        }).then(function (name) {
          if (!name) return;
          var hit = findCat(parent);
          if (!hit) { toast('That category is no longer on file.', 'err'); return; }
          var slug = A.slugify(name);
          hit.node.subs = hit.node.subs || [];
          if (hit.node.subs.filter(function (s) { return s.slug === slug; }).length) {
            toast('There is already a subcategory with that name.', 'err');
            return;
          }
          hit.node.subs.push({
            slug: slug, name: name, enabled: true, order: hit.node.subs.length,
            image: '', description: '', custom: true,
            seo: { title: '', description: '', keywords: '' }
          });
          saveCats(hit.list, 'Subcategory added');
          toast('Subcategory added to the draft.', 'ok');
          w.ADMIN.render(true);
        });
      });
    }
  };

  /* ==========================================================================
     COLLECTIONS

     A collection is either automatic — a rule evaluated against the catalogue,
     which is how New arrivals and Best sellers stay current without anyone
     curating them — or manual, a hand-picked list of product ids.
     ========================================================================== */

  /* Rule keys match what cms.js seeds into the draft — the storefront reads the
     same strings, so renaming one here would orphan every seeded collection. */
  var RULES = {
    'auto-new': { label: 'Automatic — newest 30 products', fn: function (list) {
      return list.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 30);
    } },
    'auto-best': { label: 'Automatic — best sellers', fn: function (list) {
      return list.filter(function (p) { return p.isBest; });
    } },
    'auto-trending': { label: 'Automatic — most popular', fn: function (list) {
      return list.slice().sort(function (a, b) { return (b.popularity || 0) - (a.popularity || 0); }).slice(0, 30);
    } },
    'auto-sale': { label: 'Automatic — discounted 30% or more', fn: function (list) {
      return list.filter(function (p) { return (p.discount || 0) >= 30; });
    } },
    'auto-premium': { label: 'Automatic — priced above ₹2,499', fn: function (list) {
      return list.filter(function (p) { return p.price >= 2499; });
    } },
    'manual': { label: 'Hand-picked', fn: function (list, coll) {
      var ids = {};
      (coll.productIds || []).forEach(function (id) { ids[id] = 1; });
      return list.filter(function (p) { return ids[p.id]; });
    } }
  };
  function ruleMeta(key) { return RULES[key] || RULES.manual; }

  function collections() {
    return (CMS.getDoc('collections', []) || []).slice()
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function saveCollections(list, label) {
    list.forEach(function (c, i) { c.order = i; });
    CMS.setDoc('collections', list, label || 'Collection updated');
  }
  function collById(id) {
    return collections().filter(function (c) { return c.id === id; })[0] || null;
  }
  /* Archived and draft products are excluded: a collection describes what is
     actually buyable, so the count here matches what a shopper would land on. */
  function membersOf(coll) {
    var active = CMS.adminProducts().filter(function (p) { return (p.status || 'active') === 'active'; });
    return ruleMeta(coll.rule).fn(active, coll);
  }

  function collectionsBody() {
    var list = collections();
    var rows = list.map(function (coll, i) {
      var n = membersOf(coll).length;
      return "<div class='secrow' data-coll='" + attr(coll.id) + "'>" +
        "<span class='secrow__g'>" + icon('grip') + '</span>' +
        "<div class='secrow__t'><b>" + esc(coll.name) + '</b><span>' +
          esc(ruleMeta(coll.rule).label) + ' · ' + num(n) + ' products</span></div>' +
        "<div class='secrow__a'>" +
          (coll.featured ? "<span class='pill pill--ok'>Featured</span>" : '') +
          (coll.enabled === false ? "<span class='pill pill--none'>Hidden</span>" : '') +
          "<button class='abtn abtn--sm' type='button' data-mvcoll='up' data-i='" + i + "'" +
            (i === 0 ? ' disabled' : '') + " aria-label='Move up'>" + icon('up') + '</button>' +
          "<button class='abtn abtn--sm' type='button' data-mvcoll='down' data-i='" + i + "'" +
            (i === list.length - 1 ? ' disabled' : '') + " aria-label='Move down'>" + icon('down') + '</button>' +
          "<button class='abtn abtn--sm' type='button' data-editcoll='" + attr(coll.id) + "'>Edit</button>" +
          "<button class='abtn abtn--sm abtn--danger' type='button' data-delcoll='" + attr(coll.id) +
            "' aria-label='Delete " + attr(coll.name) + "'>" + icon('trash') + '</button>' +
        '</div></div>';
    }).join('');

    return "<div class='phead'><div class='phead__t'><h1>Collections</h1>" +
      '<p>Groupings the storefront can show as a row or a page. Automatic collections keep themselves current.</p>' +
      "</div><div class='phead__a'>" +
      "<button class='abtn abtn--pri' type='button' data-newcoll>" + icon('plus') + 'New collection</button>' +
      '</div></div>' +
      card('', "<div class='secs'>" + (rows ||
        empty('layers', 'No collections yet', 'Create one to group products on the homepage.')) + '</div>',
        { flush: true });
  }

  function editCollModal(id) {
    var list = collections();
    var coll = list.filter(function (c) { return c.id === id; })[0];
    if (!coll) { toast('That collection is no longer on file.', 'err'); return; }
    var picked = (coll.productIds || []).slice();

    S.modal({
      title: 'Edit ' + coll.name,
      size: 'lg',
      body:
        field({ k: 'name', label: 'Collection name', value: coll.name }) +
        field({ k: 'rule', label: 'Which products', type: 'select', value: coll.rule || 'manual',
          opts: Object.keys(RULES).map(function (k) { return { v: k, t: RULES[k].label }; }),
          hint: 'Automatic collections re-evaluate themselves as the catalogue changes.' }) +
        field({ k: 'description', label: 'Description', type: 'textarea', rows: 2,
          value: coll.description || '' }) +
        field({ k: 'image', label: 'Collection image URL', value: coll.image || '' }) +
        "<div data-manual" + ((coll.rule || 'manual') === 'manual' ? '' : ' hidden') + '>' +
          "<label class='f'><span class='f__lab'>Find products</span>" +
          "<input class='inp' type='search' data-pick-q placeholder='Search by name or brand'></label>" +
          "<div data-pick-res class='secs' style='max-height:240px;overflow:auto'></div>" +
          "<p class='f__hint' data-pick-n>" + picked.length + ' selected</p>' +
        '</div>' +
        toggle('featured', 'Feature on the homepage', coll.featured === true,
          'Featured collections appear in the homepage collections row.') +
        toggle('enabled', 'Show in the shop', coll.enabled !== false),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-savecoll>Save collection</button>",
      onMount: function (h) {
        var flags = { enabled: coll.enabled !== false, featured: coll.featured === true };
        wireToggles(h.el, function (k, v) { flags[k] = v; });

        var ruleSel = h.el.querySelector("[data-k='rule']");
        var manual = h.el.querySelector('[data-manual]');
        ruleSel.addEventListener('change', function () { manual.hidden = ruleSel.value !== 'manual'; });

        /* With no search term the picker lists what is already chosen, so
           opening a hand-picked collection shows its contents rather than an
           empty box. Results are capped at 40 — this runs over 338 products. */
        var res = h.el.querySelector('[data-pick-res]');
        var nEl = h.el.querySelector('[data-pick-n]');
        function paintPicks(term) {
          var all = CMS.adminProducts();
          var t = String(term || '').toLowerCase();
          var show = (t ? all.filter(function (p) {
            return (p.name + ' ' + (p.brand || '')).toLowerCase().indexOf(t) >= 0;
          }) : all.filter(function (p) { return picked.indexOf(p.id) >= 0; })).slice(0, 40);
          res.innerHTML = show.length ? show.map(function (p) {
            var chosen = picked.indexOf(p.id) >= 0;
            return "<div class='secrow'><div class='secrow__t'><b>" + esc(p.name) +
              '</b><span>' + esc(p.brand || '') + ' · ' + money(p.price) + '</span></div>' +
              "<div class='secrow__a'><button class='abtn abtn--sm" + (chosen ? ' abtn--pri' : '') +
              "' type='button' data-pick='" + attr(p.id) + "'>" + (chosen ? 'Added' : 'Add') +
              '</button></div></div>';
          }).join('') : "<p class='f__hint'>" + (t ? 'Nothing matches that search.'
            : 'Search above to add products.') + '</p>';
          nEl.textContent = picked.length + ' selected';
        }
        paintPicks('');
        var q = h.el.querySelector('[data-pick-q]');
        q.addEventListener('input', A.debounce(function () { paintPicks(q.value.trim()); }, 220));
        on(h.el, 'click', '[data-pick]', function (e, t) {
          var pid = t.getAttribute('data-pick');
          var at = picked.indexOf(pid);
          if (at >= 0) picked.splice(at, 1); else picked.push(pid);
          paintPicks(q.value.trim());
        });

        on(h.el, 'click', '[data-savecoll]', function () {
          var name = h.el.querySelector("[data-k='name']").value.trim();
          if (!name) { toast('A collection needs a name.', 'err'); return; }
          coll.name = name;
          coll.slug = coll.slug || A.slugify(name);
          coll.rule = ruleSel.value;
          coll.description = h.el.querySelector("[data-k='description']").value;
          coll.image = h.el.querySelector("[data-k='image']").value;
          coll.enabled = flags.enabled;
          coll.featured = flags.featured;
          coll.productIds = picked;
          saveCollections(list, 'Collection updated');
          h.close();
          toast('Collection saved to the draft.', 'ok');
          w.ADMIN.render(true);
        });
      }
    });
  }

  VIEWS.collections = {
    title: 'Collections',
    perm: 'products',
    render: collectionsBody,
    mount: function (c, root) {
      on(root, 'click', '[data-editcoll]', function (e, t) { editCollModal(t.getAttribute('data-editcoll')); });

      on(root, 'click', '[data-newcoll]', function () {
        S.prompt({
          title: 'New collection', label: 'Name', placeholder: 'Summer Collection',
          confirm: 'Create',
          validate: function (v) { return v ? '' : 'Give the collection a name.'; }
        }).then(function (name) {
          if (!name) return;
          var list = collections();
          var slug = A.slugify(name);
          if (list.filter(function (x) { return x.slug === slug; }).length) {
            toast('There is already a collection with that name.', 'err');
            return;
          }
          var made = {
            id: CMS.uid('col'), slug: slug, name: name, description: '',
            rule: 'manual', productIds: [], enabled: true, featured: false, image: '',
            order: list.length, seo: { title: '', description: '', keywords: '' }
          };
          list.push(made);
          saveCollections(list, 'Collection created');
          toast('Collection created. Add products to it below.', 'ok');
          w.ADMIN.render(true);
          editCollModal(made.id);
        });
      });

      on(root, 'click', '[data-delcoll]', function (e, t) {
        var id = t.getAttribute('data-delcoll');
        var coll = collById(id);
        if (!coll) return;
        S.confirm({
          title: 'Delete ' + coll.name + '?',
          body: 'It stops appearing on the storefront when you publish.',
          detail: 'The products themselves are untouched.',
          confirm: 'Delete', danger: true
        }).then(function (yes) {
          if (!yes) return;
          saveCollections(collections().filter(function (x) { return x.id !== id; }),
            'Collection deleted');
          toast('Collection deleted.', 'ok');
          w.ADMIN.render(true);
        });
      });

      on(root, 'click', '[data-mvcoll]', function (e, t) {
        if (t.disabled) return;
        var i = Number(t.getAttribute('data-i'));
        var dir = t.getAttribute('data-mvcoll') === 'up' ? -1 : 1;
        var list = collections();
        if (i + dir < 0 || i + dir >= list.length) return;
        list.splice(i + dir, 0, list.splice(i, 1)[0]);
        saveCollections(list, 'Collections reordered');
        w.ADMIN.render(true);
      });
    }
  };

  /* ==========================================================================
     INVENTORY

     Stock here is a catalogue attribute an operator maintains, not a ledger the
     till writes to — placing an order does not debit it. So this screen is a
     working surface: see what is thin, adjust it, and read back what was
     changed. Every write goes through CMS.adjustStock, which is what puts the
     movement in the history below.
     ========================================================================== */

  var INV_TABS = [
    { k: 'all', t: 'All stock' },
    { k: 'low', t: 'Low stock' },
    { k: 'out', t: 'Out of stock' },
    { k: 'size', t: 'By size' },
    { k: 'color', t: 'By colour' },
    { k: 'history', t: 'History' }
  ];

  /* The dashboard's low-stock and out-of-stock tiles already link here with
     ?filter=low and ?filter=out, so that is the key this screen reads. */
  function invView(q) {
    var v = String((q || {}).filter || 'all');
    return INV_TABS.filter(function (t) { return t.k === v; }).length ? v : 'all';
  }

  function invProducts(q) {
    var term = String(q.q || '').trim().toLowerCase();
    var view = invView(q);
    return CMS.adminProducts().filter(function (p) {
      if ((p.status || 'active') === 'archived') return false;
      if (term && (p.name + ' ' + (p.brand || '') + ' ' + (p.sku || '')).toLowerCase().indexOf(term) < 0) return false;
      var st = stockState(p);
      if (view === 'low' && st.key !== 'low') return false;
      if (view === 'out' && st.key !== 'out') return false;
      return true;
    }).sort(function (a, b) { return totalStock(a) - totalStock(b); });
  }

  /* The four numbers that decide whether anyone needs to act today. */
  function invSummary() {
    var list = CMS.adminProducts().filter(function (p) { return (p.status || 'active') !== 'archived'; });
    var units = 0, low = 0, out = 0, value = 0;
    list.forEach(function (p) {
      var t = totalStock(p);
      units += t;
      value += t * (Number(p.costPrice) || Number(p.price) || 0);
      var st = stockState(p);
      if (st.key === 'low') low++;
      if (st.key === 'out') out++;
    });
    return { skus: list.length, units: units, low: low, out: out, value: value };
  }

  /* Reuses the dashboard's tile shape — .kgrid/.kpi are already defined and
     already responsive, and an operator should not meet two different-looking
     stat tiles in one panel. */
  function invStat(label, iconName, value, hint) {
    return "<div class='kpi'><span class='kpi__h'>" + icon(iconName) + esc(label) + '</span>' +
      "<span class='kpi__v'>" + esc(value) + '</span>' +
      (hint ? "<span class='kpi__sub'>" + esc(hint) + '</span>' : '') + '</div>';
  }

  /* By size and by colour both answer the same buying question — where is the
     depth gone — so they share one aggregate and differ only in the key. */
  function invBreakdown(key) {
    var rows = {};
    CMS.adminProducts().forEach(function (p) {
      if ((p.status || 'active') === 'archived') return;
      if (key === 'size') {
        var s = p.stock || {};
        Object.keys(s).forEach(function (size) {
          var r = rows[size] || (rows[size] = { label: size, units: 0, skus: 0, out: 0 });
          r.units += Number(s[size]) || 0;
          r.skus++;
          if (!(Number(s[size]) || 0)) r.out++;
        });
      } else {
        /* Colour has no per-colour count to read: stock is held by size, so a
           product's units are attributed to each colour it is made in. The
           number answers "how much of the catalogue is black" — it is not a
           per-colour count, and the column says so. */
        var cols = (p.colors || []);
        if (!cols.length) return;
        var each = totalStock(p);
        cols.forEach(function (c) {
          var r = rows[c.key] || (rows[c.key] = { label: c.name, hex: c.hex, units: 0, skus: 0, out: 0 });
          r.units += each;
          r.skus++;
          if (!each) r.out++;
        });
      }
    });
    return Object.keys(rows).map(function (k) { return rows[k]; })
      .sort(function (a, b) { return b.units - a.units; });
  }

  function breakdownTable(key) {
    var rows = invBreakdown(key);
    if (!rows.length) return empty('box', 'Nothing to break down', 'Add stock to a product first.');
    var max = rows[0].units || 1;
    var head = key === 'size' ? 'Size' : 'Colour';
    var unitsHead = key === 'size' ? 'Units' : 'Units in that colour';
    return "<div class='tw'><table class='tbl'><thead><tr><th>" + head +
      '</th><th>' + esc(unitsHead) + '</th><th>Products</th><th>Out of stock</th><th>Share</th>' +
      '</tr></thead><tbody>' + rows.map(function (r) {
      var pctv = Math.round(r.units / max * 100);
      return '<tr>' +
        "<td data-l='" + attr(head) + "'>" +
          (r.hex ? "<span class='chip2__sw' style='background:" + attr(r.hex) + "'></span> " : '') +
          '<b>' + esc(r.label) + '</b></td>' +
        "<td data-l='Units'>" + num(r.units) + '</td>' +
        "<td data-l='Products'>" + num(r.skus) + '</td>' +
        "<td data-l='Out of stock'>" + (r.out
          ? "<span class='pill pill--warn'>" + num(r.out) + '</span>' : '—') + '</td>' +
        "<td data-l='Share'><span class='rank__t'><i style='width:" + pctv + "%'></i></span></td>" +
        '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  function historyTable() {
    var log = CMS.stockLog(120);
    if (!log.length) {
      return empty('history', 'No stock movements yet',
        'Every adjustment made here is recorded, with who made it and why.');
    }
    return "<div class='tw'><table class='tbl'><thead><tr><th>When</th><th>Product</th>" +
      '<th>Size</th><th>Change</th><th>Now</th><th>Reason</th><th>By</th></tr></thead><tbody>' +
      log.map(function (m) {
        var up = m.delta >= 0;
        return '<tr>' +
          "<td data-l='When'>" + esc(A.ago(m.at)) + '</td>' +
          "<td data-l='Product'>" + esc(m.productName || m.productId) + '</td>' +
          "<td data-l='Size'>" + esc(m.size) + '</td>' +
          "<td data-l='Change'><span class='pill pill--" + (up ? 'ok' : 'warn') + "'>" +
            (up ? '+' : '') + num(m.delta) + '</span></td>' +
          "<td data-l='Now'>" + num(m.to) + '</td>' +
          "<td data-l='Reason'>" + esc(m.reason || '') + '</td>' +
          "<td data-l='By'>" + esc(m.who || 'System') + '</td>' +
          '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function invTable(q) {
    var all = invProducts(q);
    var page = Math.max(1, parseInt(q.page, 10) || 1);
    var pages = Math.max(1, Math.ceil(all.length / PAGE));
    if (page > pages) page = pages;
    var slice = all.slice((page - 1) * PAGE, page * PAGE);

    if (!slice.length) {
      var v = invView(q);
      return empty('box', v === 'out' ? 'Nothing is out of stock'
        : v === 'low' ? 'Nothing is running low' : 'No products match',
        q.q ? 'Try a different search.' : 'That is the good version of this screen.');
    }

    /* Size boxes sit in a flex row rather than one .vopt each — a product with
       six sizes should read as one line of numbers, not six stacked cards. */
    var rows = slice.map(function (p) {
      var st = stockState(p);
      var sizes = Object.keys(p.stock || {});
      var cells = sizes.map(function (s) {
        var n = Number(p.stock[s]) || 0;
        return "<label class='f' style='width:76px;flex:none'>" +
          "<span class='f__lab' style='font-size:11px'>" + esc(s) + '</span>' +
          "<input class='inp inp--mono' type='number' min='0' step='1' value='" + n +
          "' data-iv='" + attr(p.id) + '|' + attr(s) + "' aria-label='" +
          attr(p.name + ' size ' + s + ' stock') + "'></label>";
      }).join('');
      return "<tr data-irow='" + attr(p.id) + "'>" +
        "<td data-l='Product'>" + nameCell(p, '#/products/' + encodeURIComponent(p.id)) + '</td>' +
        "<td data-l='Status'><span class='pill pill--" + st.tone + "'>" + esc(st.label) + '</span></td>' +
        "<td data-l='Total'><b data-itot='" + attr(p.id) + "'>" + num(st.total) + '</b></td>' +
        "<td data-l='By size'><div style='display:flex;gap:8px;flex-wrap:wrap'>" +
          (cells || "<span class='f__hint'>No sizes on this product</span>") + '</div></td>' +
        "<td data-l='Actions' class='rowacts'>" +
          "<button class='abtn abtn--sm' type='button' data-isave='" + attr(p.id) + "'>Save</button>" +
          "<button class='abtn abtn--sm' type='button' data-iadd='" + attr(p.id) +
            "' aria-label='Restock " + attr(p.name) + "'>Restock</button>" +
        '</td></tr>';
    }).join('');

    return "<div class='tw'><table class='tbl'><thead><tr><th>Product</th><th>Status</th>" +
      '<th>Total</th><th>Stock by size</th><th>Actions</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' + pager(all.length, page, pages);
  }

  function inventoryBody(c) {
    var q = c.query || {};
    var view = invView(q);
    var s = invSummary();

    var head = "<div class='phead'><div class='phead__t'><h1>Inventory</h1>" +
      '<p>Stock levels across the catalogue. Adjustments are recorded with a reason ' +
      'and a name, and reach the shop when you publish.</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn' type='button' data-iexport>" + icon('download') + 'Export CSV</button>' +
      "<button class='abtn abtn--pri' type='button' data-ibulk>" + icon('plus') + 'Bulk restock</button>' +
      '</div></div>';

    var stats = "<div class='kgrid'>" +
      invStat('Products tracked', 'box', num(s.skus),
        s.skus ? 'Active and draft, not archived' : 'Nothing to track yet') +
      invStat('Units on hand', 'layers', num(s.units), money(s.value) + ' at cost') +
      invStat('Low stock', 'warn', num(s.low), s.low ? 'Needs a reorder decision' : 'All healthy') +
      invStat('Out of stock', 'alert', num(s.out), s.out ? 'Not buyable right now' : 'Nothing missing') +
      '</div>';

    var tabs = "<div class='tabs' role='tablist'>" + INV_TABS.map(function (t) {
      return "<button role='tab' type='button' data-iv-tab='" + t.k + "'" +
        (t.k === view ? " class='is-on'" : '') + " aria-selected='" +
        (t.k === view ? 'true' : 'false') + "'>" + esc(t.t) + '</button>';
    }).join('') + '</div>';

    var body = view === 'size' ? breakdownTable('size')
      : view === 'color' ? breakdownTable('color')
      : view === 'history' ? historyTable()
      : searchBar(q.q, 'Search stock by name, brand or SKU') + invTable(q);

    return head + stats + tabs + card('', body, { flush: true });
  }

  VIEWS.inventory = {
    title: 'Inventory',
    perm: 'inventory',
    render: inventoryBody,
    mount: function (c, root) {
      wireSearch(root);
      wirePager(root);
      keepFocus(root, '[data-q]');

      on(root, 'click', '[data-iv-tab]', function (e, t) {
        setQuery({ filter: t.getAttribute('data-iv-tab'), page: 1 });
      });

      /* Typing in a size box updates the row total immediately, so the number
         being committed is visible before Save is pressed. */
      on(root, 'input', '[data-iv]', function (e, t) {
        var id = t.getAttribute('data-iv').split('|')[0];
        var row = root.querySelector("[data-irow='" + id.replace(/'/g, "\\'") + "']");
        if (!row) return;
        var tot = 0;
        A.qsa('[data-iv]', row).forEach(function (el) { tot += Number(el.value) || 0; });
        var out = row.querySelector('[data-itot]');
        if (out) out.textContent = num(tot);
      });

      function saveRow(id) {
        var row = root.querySelector("[data-irow='" + id.replace(/'/g, "\\'") + "']");
        if (!row) return;
        var p = CMS.adminProduct(id);
        if (!p) { toast('That product is no longer on file.', 'err'); return; }
        var changed = 0;
        A.qsa('[data-iv]', row).forEach(function (el) {
          var size = el.getAttribute('data-iv').split('|')[1];
          var was = Number((p.stock || {})[size]) || 0;
          var next = Math.max(0, Number(el.value) || 0);
          if (was !== next) { CMS.setStock(id, size, next, 'Counted on the inventory screen'); changed++; }
        });
        if (!changed) { toast('Nothing changed on that row.', 'info'); return; }
        toast(changed + (changed === 1 ? ' size updated.' : ' sizes updated.'), 'ok');
        w.ADMIN.render(true);
      }
      on(root, 'click', '[data-isave]', function (e, t) { saveRow(t.getAttribute('data-isave')); });

      /* Restock adds the same number to every size, which is how a delivery
         against a size run actually arrives. */
      on(root, 'click', '[data-iadd]', function (e, t) {
        var id = t.getAttribute('data-iadd');
        var p = CMS.adminProduct(id);
        if (!p) return;
        var sizes = Object.keys(p.stock || {});
        if (!sizes.length) { toast('Add sizes to this product before restocking.', 'err'); return; }
        S.prompt({
          title: 'Restock ' + p.name,
          sub: 'Adds the same number of units to each of the ' + sizes.length + ' sizes.',
          label: 'Units per size', type: 'number', value: '10', confirm: 'Add stock',
          validate: function (v) {
            return Number(v) > 0 ? '' : 'Enter how many units arrived, per size.';
          }
        }).then(function (v) {
          if (v === null) return;
          var n = Math.max(0, Math.round(Number(v) || 0));
          if (!n) return;
          sizes.forEach(function (size) { CMS.adjustStock(id, size, n, 'Restocked'); });
          toast('Added ' + num(n * sizes.length) + ' units to ' + p.name + '.', 'ok');
          w.ADMIN.render(true);
        });
      });

      /* Bulk restock works on what is on screen, which after the Low stock tab
         is exactly the set worth reordering. */
      on(root, 'click', '[data-ibulk]', function () {
        var list = invProducts(c.query || {});
        if (!list.length) { toast('No products in this view to restock.', 'info'); return; }
        S.prompt({
          title: 'Restock ' + list.length + (list.length === 1 ? ' product' : ' products'),
          sub: 'Every size of every product currently listed gets the same number of units.',
          label: 'Units per size', type: 'number', value: '10', confirm: 'Add stock',
          validate: function (v) { return Number(v) > 0 ? '' : 'Enter a number above zero.'; }
        }).then(function (v) {
          if (v === null) return;
          var n = Math.max(0, Math.round(Number(v) || 0));
          if (!n) return;
          var units = 0;
          list.forEach(function (p) {
            Object.keys(p.stock || {}).forEach(function (size) {
              CMS.adjustStock(p.id, size, n, 'Bulk restock');
              units += n;
            });
          });
          toast('Added ' + num(units) + ' units across ' + list.length + ' products.', 'ok');
          w.ADMIN.render(true);
        });
      });

      on(root, 'click', '[data-iexport]', function () {
        var list = invProducts(c.query || {});
        if (!list.length) { toast('Nothing in this view to export.', 'info'); return; }
        var head = ['Product', 'SKU', 'Brand', 'Category', 'Size', 'Stock', 'Status'];
        var lines = [head.join(',')];
        list.forEach(function (p) {
          var st = stockState(p);
          var stock = p.stock || {};
          var sizes = Object.keys(stock);
          if (!sizes.length) sizes = [''];
          sizes.forEach(function (size) {
            lines.push([p.name, p.sku || '', p.brand || '', p.subName || p.sub || '',
              size, size ? (Number(stock[size]) || 0) : 0, st.label]
              .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
          });
        });
        var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
        var a = d.createElement('a');
        a.href = url;
        a.download = 'nukkad-inventory.csv';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        toast('Inventory exported.', 'ok');
      });
    }
  };

  /* The deferred half of the export surface. The theme editor, the homepage
     builder and the tests all need to answer "what is in this collection?" and
     "which products match this filter?" — they resolve those through these
     functions rather than re-deriving the rules, so a collection means the same
     thing in the admin, in the preview and in the shop. */
  w.APROD.RULES = RULES;
  w.APROD.ruleMeta = ruleMeta;
  w.APROD.collections = collections;
  w.APROD.saveCollections = saveCollections;
  w.APROD.collById = collById;
  w.APROD.membersOf = membersOf;
  w.APROD.cats = cats;
  w.APROD.saveCats = saveCats;
  w.APROD.findCat = findCat;
  w.APROD.saveCatMeta = saveCatMeta;
  w.APROD.countsByCat = countsByCat;
  w.APROD.catOptions = catOptions;
  w.APROD.filterProducts = filterProducts;
  w.APROD.invProducts = invProducts;
  w.APROD.invSummary = invSummary;
  w.APROD.SORTS = SORTS;
  w.APROD.P_STATUS = P_STATUS;

})(window, document);
