/* ==========================================================================
   NUKKAD ADMIN — trading

   Orders, customers and discounts: the three screens an operator actually
   lives in during a working day.

   Orders are the one part of the panel that does NOT go through the draft.
   A shopper's order is a record of something that already happened, not a
   piece of the site's design, so changing a status writes straight through
   to NK's order store and reaches the storefront's own tracker immediately.
   Discounts are the opposite — a coupon is site configuration, so it lands
   in the draft and needs a publish before a shopper can redeem it. That
   split is deliberate; the headers on each screen say which is which.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var A = w.AUI, CMS = w.NK_CMS, NK = w.NK, D = w.NK_DATA, S = w.ASHELL;
  var esc = A.esc, attr = A.attr, icon = A.icon, on = A.on;
  var money = A.money, num = A.num, dt = A.dt, dtTime = A.dtTime, ago = A.ago;
  var VIEWS = w.AVIEWS = w.AVIEWS || {};

  /* Every shared control comes from the catalogue file rather than being
     rebuilt here, so a table, a pager and a switch look and behave the same
     on every screen in the panel. */
  var P = w.APROD;
  var field = P.field, toggle = P.toggle, wireToggles = P.wireToggles;
  var card = P.card, empty = P.empty, selectOf = P.selectOf;
  var pager = P.pager, wirePager = P.wirePager;
  var searchBar = P.searchBar, wireSearch = P.wireSearch, keepFocus = P.keepFocus;
  var thumb = P.thumb, PAGE = P.PAGE;

  function toast(m, k) { S.toast(m, k); }
  function setQuery(patch) { w.ADMIN.setQuery(patch); }
  function repaint() { w.ADMIN.render(true); }

  /* ---------- orders: shared reads ----------------------------------------- */

  function allOrders() {
    var list = [];
    try { list = (NK.orders() || []).slice(); } catch (e) {}
    return list.sort(function (a, b) { return b.created - a.created; });
  }
  function orderById(id) {
    try { return NK.orderById(id); } catch (e) { return null; }
  }
  function statusPill(k) {
    var m = CMS.adminStatusMeta(k);
    return "<span class='pill pill--" + m.tone + "'>" + esc(m.label) + '</span>';
  }
  function statusOptions(withAny) {
    var out = withAny ? [{ v: '', t: 'Any status' }] : [];
    CMS.ADMIN_STATUS.forEach(function (s) { out.push({ v: s.key, t: s.label }); });
    return out;
  }

  /* A status is a position in a fulfilment line, and the line only runs one
     way. Offering "Pending" on a delivered order invites a mistake that the
     shopper's tracker would then have to explain, so the editor offers the
     steps ahead plus the three exits. */
  var FLOW = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'out', 'delivered'];
  var EXITS = ['cancelled', 'returned', 'refunded'];
  function nextStatuses(current) {
    var i = FLOW.indexOf(current);
    var out = i > -1 ? FLOW.slice(i + 1) : [];
    if (current === 'delivered') out = ['returned', 'refunded'];
    else if (EXITS.indexOf(current) > -1) out = current === 'returned' ? ['refunded'] : [];
    else out = out.concat(EXITS);
    return out;
  }

  function orderCount(o) {
    return (o.items || []).reduce(function (n, it) { return n + (Number(it.qty) || 0); }, 0);
  }
  function buyerOf(o) {
    var a = o.address || {};
    return { name: a.name || 'Guest', email: a.email || '', phone: a.phone || '' };
  }

  /* Filtering happens over the whole set and the screen renders a slice of the
     result, so a 400-order history costs one pass rather than 400 rows. */
  function filterOrders(q) {
    var list = allOrders();
    var term = String(q.q || '').trim().toLowerCase();

    if (q.status) list = list.filter(function (o) { return o.status === q.status; });
    if (q.payment) list = list.filter(function (o) { return o.payment === q.payment; });
    if (q.range) {
      var from = rangeStart(q.range);
      if (from) list = list.filter(function (o) { return o.created >= from; });
    }
    if (q.from) {
      var f = A.fromDateInput(q.from);
      if (f) list = list.filter(function (o) { return o.created >= f; });
    }
    if (q.to) {
      var t2 = A.fromDateInput(q.to, true);
      if (t2) list = list.filter(function (o) { return o.created <= t2; });
    }
    if (q.customer) {
      var mail = String(q.customer).toLowerCase();
      list = list.filter(function (o) { return buyerOf(o).email.toLowerCase() === mail; });
    }
    if (term) {
      list = list.filter(function (o) {
        var b = buyerOf(o);
        if (String(o.id).toLowerCase().indexOf(term) > -1) return true;
        if (b.name.toLowerCase().indexOf(term) > -1) return true;
        if (b.email.toLowerCase().indexOf(term) > -1) return true;
        if (b.phone.indexOf(term) > -1) return true;
        var meta = CMS.orderMeta(o.id);
        if (meta.tracking && meta.tracking.toLowerCase().indexOf(term) > -1) return true;
        return (o.items || []).some(function (it) {
          return String(it.name).toLowerCase().indexOf(term) > -1;
        });
      });
    }
    var sort = q.sort || 'new';
    if (sort === 'old') list.sort(function (a, b) { return a.created - b.created; });
    else if (sort === 'total-hi') list.sort(function (a, b) { return b.total - a.total; });
    else if (sort === 'total-lo') list.sort(function (a, b) { return a.total - b.total; });
    return list;
  }

  function rangeStart(key) {
    var mid = new Date(); mid.setHours(0, 0, 0, 0);
    var t = mid.getTime(), DAY = 86400000;
    if (key === 'today') return t;
    if (key === 'yesterday') return t - DAY;
    if (key === '7d') return t - 6 * DAY;
    if (key === '30d') return t - 29 * DAY;
    if (key === '90d') return t - 89 * DAY;
    if (key === 'year') return t - 364 * DAY;
    return 0;
  }

  var RANGES = [
    { v: '', t: 'All time' }, { v: 'today', t: 'Today' }, { v: 'yesterday', t: 'Since yesterday' },
    { v: '7d', t: 'Last 7 days' }, { v: '30d', t: 'Last 30 days' },
    { v: '90d', t: 'Last 3 months' }, { v: 'year', t: 'Last 12 months' }
  ];

  /* ==========================================================================
     ORDERS — list
     ========================================================================== */

  function ordersBody(c) {
    var q = c.query || {};
    var all = filterOrders(q);
    var page = Math.max(1, parseInt(q.page, 10) || 1);
    var pages = Math.max(1, Math.ceil(all.length / PAGE));
    if (page > pages) page = pages;
    var slice = all.slice((page - 1) * PAGE, page * PAGE);

    var revenue = all.reduce(function (n, o) {
      return o.status === 'cancelled' ? n : n + (Number(o.total) || 0);
    }, 0);

    /* Status counts across the filtered set, shown as chips that filter
       further — the same numbers the dashboard links in with. */
    var counts = {};
    all.forEach(function (o) { counts[o.status] = (counts[o.status] || 0) + 1; });
    var chips = "<div class='chips chips--scroll'>" +
      "<button class='chip" + (!q.status ? ' is-on' : '') + "' type='button' data-st=''>All " +
        "<b>" + num(all.length) + '</b></button>' +
      CMS.ADMIN_STATUS.filter(function (s) { return counts[s.key]; }).map(function (s) {
        return "<button class='chip" + (q.status === s.key ? ' is-on' : '') +
          "' type='button' data-st='" + attr(s.key) + "'>" + esc(s.label) +
          ' <b>' + num(counts[s.key]) + '</b></button>';
      }).join('') + '</div>';

    var filters =
      selectOf('range', RANGES, q.range || '', "aria-label='Filter by date'") +
      selectOf('payment', [{ v: '', t: 'Any payment' }, { v: 'upi', t: 'UPI' },
        { v: 'card', t: 'Card' }, { v: 'netbanking', t: 'Net banking' },
        { v: 'cod', t: 'Cash on delivery' }], q.payment || '', "aria-label='Filter by payment'") +
      selectOf('sort', [{ v: 'new', t: 'Newest first' }, { v: 'old', t: 'Oldest first' },
        { v: 'total-hi', t: 'Value, high to low' }, { v: 'total-lo', t: 'Value, low to high' }],
        q.sort || 'new', "aria-label='Sort orders'");

    var head =
      "<div class='phead'><div class='phead__t'><h1>Orders</h1><p>" +
      num(all.length) + ' order' + (all.length === 1 ? '' : 's') +
      ' · ' + money(revenue) + ' in revenue' +
      (q.q ? ' matching “' + esc(q.q) + '”' : '') + '</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn' type='button' data-export>" + icon('download') + 'Export CSV</button>' +
      '</div></div>';

    var body;
    if (!slice.length) {
      body = empty('orders', 'No orders match',
        'Clear the filters to see the full order history.',
        "<button class='abtn' type='button' data-clear>Clear filters</button>");
    } else {
      var rows = slice.map(function (o) {
        var b = buyerOf(o), href = '#/orders/' + encodeURIComponent(o.id);
        var meta = CMS.orderMeta(o.id);
        return "<tr data-id='" + attr(o.id) + "'>" +
          "<td><label class='cbx'><input type='checkbox' data-sel='" + attr(o.id) +
            "' aria-label='Select order " + attr(o.id) + "'><span class='cbx__b'></span></label></td>" +
          "<td data-l='Order'><div class='tcell__t'><b><a href='" + attr(href) + "'>" +
            esc(o.id) + '</a></b><span>' + esc(dtTime(o.created)) + '</span></div></td>' +
          "<td data-l='Customer'><div class='tcell__t'><b>" + esc(b.name) + '</b>' +
            (b.email ? '<span>' + esc(b.email) + '</span>' : '') + '</div></td>' +
          "<td data-l='Status'>" + statusPill(o.status) +
            (meta.tracking ? "<small style='display:block;color:var(--ad-mute)'>" +
              esc(meta.courier || 'Tracking') + '</small>' : '') + '</td>' +
          "<td data-l='Payment'>" + esc(o.paymentLabel || o.payment || '—') +
            "<small style='display:block;color:var(--ad-mute)'>" +
            esc(o.paymentStatus || '') + '</small></td>' +
          "<td data-l='Items' class='num'>" + num(orderCount(o)) + '</td>' +
          "<td data-l='Total' class='num'><b>" + money(o.total) + '</b></td>' +
          "<td class='tbl__x'><div class='rowacts'>" +
            "<a class='abtn abtn--sm' href='" + attr(href) + "'>Open</a>" +
            "<button class='abtn abtn--sm abtn--icon' type='button' data-print='" + attr(o.id) +
              "' aria-label='Print invoice for " + attr(o.id) + "'>" + icon('print') + '</button>' +
          '</div></td></tr>';
      }).join('');

      body =
        "<div class='selbar' data-selbar hidden>" +
          "<b data-selcount>0 selected</b><span class='selbar__sp'></span>" +
          selectOf('bulkst', statusOptions(false), 'processing', "data-bulkst aria-label='New status'") +
          "<button class='abtn abtn--sm abtn--pri' type='button' data-bulk='status'>Apply status</button>" +
          "<button class='abtn abtn--sm' type='button' data-bulk='print'>Print invoices</button>" +
        '</div>' +
        "<div class='tw'><table class='tbl'><thead><tr>" +
          "<th><label class='cbx'><input type='checkbox' data-selall aria-label='Select all on this page'>" +
            "<span class='cbx__b'></span></label></th>" +
          '<th>Order</th><th>Customer</th><th>Status</th><th>Payment</th>' +
          '<th>Items</th><th>Total</th><th></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        pager(all.length, page, pages);
    }

    return head + chips + searchBar(q.q, 'Search order id, customer, tracking or product', filters) +
      card('', body, { flush: true });
  }

  /* ---------- invoice -------------------------------------------------------
     Printed from a hidden host in the admin document rather than a popup, so
     it works from file:// where window.open('') has no document to write to.
     admin.css puts everything except .inv behind @media print. */
  function invoiceHtml(o) {
    var b = CMS.getDoc('branding', {}) || {};
    var st = (CMS.getDoc('settings', {}) || {}).tax || {};
    var a = o.address || {};
    var meta = CMS.orderMeta(o.id);
    var rows = (o.items || []).map(function (it) {
      return '<tr><td>' + esc(it.name) +
        "<small style='display:block'>" + esc([it.brand, it.size, it.colorName]
          .filter(Boolean).join(' · ')) + '</small></td>' +
        "<td class='num'>" + num(it.qty) + '</td>' +
        "<td class='num'>" + money(it.price) + '</td>' +
        "<td class='num'>" + money(it.lineTotal || it.price * it.qty) + '</td></tr>';
    }).join('');

    return "<div class='inv'>" +
      "<div class='inv__h'><div><h2>" + esc(b.siteName || 'NUKKAD') + '</h2>' +
        '<p>' + esc(b.storeName || '') + '</p><p>' + esc(b.address || '') + '</p>' +
        '<p>' + esc(b.email || '') + ' · ' + esc(b.phone || '') + '</p>' +
        (st.gstin ? '<p>GSTIN ' + esc(st.gstin) + '</p>' : '') + '</div>' +
        "<div class='inv__no'>Tax invoice<b>" + esc(o.id) + '</b>' +
        '<p>' + esc(dtTime(o.created)) + '</p>' +
        '<p>' + esc(CMS.adminStatusMeta(o.status).label) + '</p></div></div>' +

      "<div class='inv__two'>" +
        '<div><h4>Billed to</h4><p><b>' + esc(a.name || 'Guest') + '</b></p>' +
        '<p>' + esc([a.line1, a.area].filter(Boolean).join(', ')) + '</p>' +
        '<p>' + esc([a.city, a.state, a.pin].filter(Boolean).join(' ')) + '</p>' +
        (a.phone ? '<p>' + esc(a.phone) + '</p>' : '') + '</div>' +
        '<div><h4>Payment</h4><p>' + esc(o.paymentLabel || o.payment || '') + '</p>' +
        '<p>' + esc(o.paymentStatus || '') + '</p>' +
        (o.paymentRef ? '<p>Ref ' + esc(o.paymentRef) + '</p>' : '') +
        (meta.tracking ? '<p>' + esc(meta.courier || 'Tracking') + ' ' + esc(meta.tracking) + '</p>' : '') +
        '</div></div>' +

      "<table class='inv__t'><thead><tr><th>Item</th><th class='num'>Qty</th>" +
        "<th class='num'>Price</th><th class='num'>Amount</th></tr></thead>" +
        '<tbody>' + rows + '</tbody></table>' +

      "<div class='inv__tot'>" +
        '<div><span>Subtotal</span><span>' + money(o.subtotal) + '</span></div>' +
        (o.couponAmount ? '<div><span>Discount ' + esc(o.coupon || '') + '</span><span>−' +
          money(o.couponAmount) + '</span></div>' : '') +
        '<div><span>Shipping</span><span>' + (o.shippingFee ? money(o.shippingFee) : 'Free') + '</span></div>' +
        (o.codFee ? '<div><span>Cash on delivery fee</span><span>' + money(o.codFee) + '</span></div>' : '') +
        '<div><span>Total</span><span>' + money(o.total) + '</span></div></div>' +
      "<p class='inv__note'>" + esc(st.inclusive === false ? 'Taxes added above.' :
        'All prices include ' + (st.label || 'GST') + '.') + '</p>' +
      "<p class='inv__f'>Thank you for shopping with " + esc(b.siteName || 'NUKKAD') +
      '. Questions? Write to ' + esc(b.email || '') + '.</p></div>';
  }

  function printInvoices(ids) {
    var host = d.getElementById('adPrint');
    if (!host) { toast('Nothing to print from here.', 'err'); return; }
    var found = ids.map(orderById).filter(Boolean);
    if (!found.length) { toast('Those orders are no longer in the store.', 'err'); return; }
    host.innerHTML = found.map(invoiceHtml).join("<div class='inv__break'></div>");
    /* The browser paints before it prints; without the frame the host is still
       empty when the dialog opens. */
    A.raf(function () {
      w.print();
      toast('Sent ' + found.length + ' invoice' + (found.length === 1 ? '' : 's') + ' to print.', 'ok');
    });
  }

  function downloadInvoice(o) {
    var head = "<!doctype html><html lang='en'><head><meta charset='utf-8'>" +
      '<title>Invoice ' + esc(o.id) + '</title>' +
      '<style>' + INVOICE_CSS + '</style></head><body>';
    var blob = new Blob([head + invoiceHtml(o) + '</body></html>'], { type: 'text/html' });
    var url = URL.createObjectURL(blob);
    var a = d.createElement('a');
    a.href = url;
    a.download = 'invoice-' + o.id + '.html';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Invoice downloaded.', 'ok');
  }

  /* The downloaded file leaves the app, so it carries its own styling rather
     than a link to admin.css that would resolve to nothing on the desktop. */
  var INVOICE_CSS =
    "body{font:14px/1.6 system-ui,'Segoe UI',sans-serif;color:#101512;margin:0;padding:32px;background:#fff}" +
    '.inv{max-width:760px;margin:0 auto}' +
    '.inv__h{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #101512;padding-bottom:16px}' +
    '.inv__h h2{margin:0 0 4px;font-size:26px;letter-spacing:-.02em}' +
    '.inv__h p{margin:2px 0;font-size:12px;color:#6B7671}' +
    '.inv__no{text-align:right;font-size:12px;color:#6B7671}' +
    '.inv__no b{display:block;margin:4px 0;font-size:15px;color:#101512}' +
    '.inv__two{display:flex;gap:32px;margin:20px 0}.inv__two>div{flex:1}' +
    '.inv__two h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#6B7671}' +
    '.inv__two p{margin:2px 0}' +
    '.inv__t{width:100%;border-collapse:collapse;margin:16px 0}' +
    '.inv__t th,.inv__t td{padding:9px 10px;border-bottom:1px solid #E2E1D9;text-align:left;vertical-align:top}' +
    '.inv__t th{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#6B7671}' +
    '.inv__t small{color:#6B7671}.num{text-align:right}' +
    '.inv__tot{margin-left:auto;max-width:320px}' +
    '.inv__tot div{display:flex;justify-content:space-between;padding:5px 0}' +
    '.inv__tot div:last-child{border-top:2px solid #101512;margin-top:6px;padding-top:10px!important;font-weight:700;font-size:17px}' +
    '.inv__note,.inv__f{color:#6B7671;font-size:12px}' +
    '.inv__f{margin-top:28px;border-top:1px solid #E2E1D9;padding-top:12px}' +
    '.inv__break{page-break-after:always}';

  /* ==========================================================================
     ORDERS — one order
     ========================================================================== */

  function orderBody(id) {
    var o = orderById(id);
    if (!o) {
      return "<div class='phead'><div class='phead__t'><h1>Order not found</h1>" +
        '<p>' + esc(id) + ' is no longer in the store.</p></div></div>' +
        card('', empty('orders', 'Nothing here',
          'This order may have been placed in a different browser — orders live on the device that placed them.',
          "<a class='abtn abtn--pri' href='#/orders'>Back to orders</a>"));
    }
    var b = buyerOf(o), a = o.address || {}, meta = CMS.orderMeta(o.id);
    var nexts = nextStatuses(o.status);

    var head =
      "<div class='phead'><div class='phead__t'>" +
      "<a class='backl' href='#/orders'>" + icon('arrowl') + 'Orders</a>' +
      '<h1>' + esc(o.id) + '</h1><p>' + esc(dtTime(o.created)) + ' · ' + esc(ago(o.created)) +
      ' · ' + num(orderCount(o)) + ' item' + (orderCount(o) === 1 ? '' : 's') + '</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn' type='button' data-print>" + icon('print') + 'Print invoice</button>' +
      "<button class='abtn' type='button' data-dl>" + icon('download') + 'Download</button>' +
      (nexts.length ? "<button class='abtn abtn--pri' type='button' data-status>" +
        icon('truck') + 'Update status</button>' : '') +
      '</div></div>';

    var items = (o.items || []).map(function (it) {
      var p = CMS.adminProduct(it.id);
      var href = p ? '#/products/' + encodeURIComponent(it.id) : '';
      return "<tr><td data-l='Item'><div class='tcell'>" +
        (p ? thumb(p) : "<span style='width:38px;height:47px;flex:none;border-radius:6px;" +
          "display:grid;place-items:center;background:var(--ad-sunk);color:var(--ad-mute)'>" +
          icon('image') + '</span>') +
        "<div class='tcell__t'><b>" + (href ? "<a href='" + attr(href) + "'>" + esc(it.name) + '</a>'
          : esc(it.name)) + '</b><span>' +
        esc([it.brand, it.size, it.colorName].filter(Boolean).join(' · ')) + '</span></div></div></td>' +
        "<td data-l='Qty' class='num'>" + num(it.qty) + '</td>' +
        "<td data-l='Price' class='num'>" + money(it.price) + '</td>' +
        "<td data-l='Amount' class='num'><b>" + money(it.lineTotal || it.price * it.qty) + '</b></td></tr>';
    }).join('');

    var itemsCard = card('Items', "<div class='tw'><table class='tbl'><thead><tr>" +
      "<th>Item</th><th class='num'>Qty</th><th class='num'>Price</th><th class='num'>Amount</th>" +
      '</tr></thead><tbody>' + items + '</tbody></table></div>' +
      "<div class='osum'>" +
        '<div><span>Subtotal</span><span>' + money(o.subtotal) + '</span></div>' +
        (o.couponAmount ? '<div><span>Discount ' + esc(o.coupon || '') + '</span><span>−' +
          money(o.couponAmount) + '</span></div>' : '') +
        '<div><span>Shipping</span><span>' + (o.shippingFee ? money(o.shippingFee) : 'Free') + '</span></div>' +
        (o.codFee ? '<div><span>COD fee</span><span>' + money(o.codFee) + '</span></div>' : '') +
        '<div><span>You saved</span><span>' + money(o.saving || 0) + '</span></div>' +
        "<div class='osum__t'><span>Total</span><span>" + money(o.total) + '</span></div>' +
      '</div>', { flush: true });

    /* The timeline is the order's own history, written by whoever moved it —
       the shopper's tracker renders the same array. */
    var trail = (o.timeline || []).slice().reverse().map(function (s) {
      var m = CMS.adminStatusMeta(s.status);
      return "<li class='tline__i tline__i--" + m.tone + "'><b>" + esc(m.label) + '</b>' +
        '<span>' + esc(dtTime(s.at)) + '</span>' +
        (s.note ? '<p>' + esc(s.note) + '</p>' : '') + '</li>';
    }).join('');

    var notes = (meta.notes || []).map(function (n) {
      return "<li class='note'><div class='note__h'><b>" + esc(n.who) + '</b><span>' +
        esc(dtTime(n.at)) + '</span></div><p>' + esc(n.text) + '</p></li>';
    }).join('') || "<li class='note note--none'>No internal notes yet. Notes are only ever " +
      'visible in this panel.</li>';

    var right =
      card('Status', "<div class='ostat'>" + statusPill(o.status) +
        '<p>' + esc(o.status === 'delivered' ? 'Delivered ' + ago(o.updated || o.created)
          : 'Estimated ' + dt(o.eta || o.created)) + '</p></div>' +
        (nexts.length
          ? "<div class='ostat__b'>" + nexts.map(function (k) {
              var m = CMS.adminStatusMeta(k);
              return "<button class='abtn abtn--sm' type='button' data-set='" + attr(k) + "'>" +
                esc(m.label) + '</button>';
            }).join('') + '</div>'
          : "<p class='f__hint'>This order has reached the end of its journey.</p>")) +

      card('Shipping', "<div class='kv'>" +
        '<div><span>Name</span><b>' + esc(b.name) + '</b></div>' +
        '<div><span>Address</span><b>' + esc([a.line1, a.area, a.city, a.state, a.pin]
          .filter(Boolean).join(', ')) + '</b></div>' +
        (b.phone ? '<div><span>Phone</span><b>' + esc(b.phone) + '</b></div>' : '') +
        (o.note ? "<div><span>Customer note</span><b>" + esc(o.note) + '</b></div>' : '') +
        '<div><span>Courier</span><b>' + esc(meta.courier || 'Not assigned') + '</b></div>' +
        '<div><span>Tracking</span><b>' + esc(meta.tracking || 'Not assigned') + '</b></div>' +
        '</div>', { actions: "<button class='abtn abtn--sm' type='button' data-track>" +
          icon('edit') + 'Edit</button>' }) +

      card('Customer', "<div class='kv'>" +
        '<div><span>Email</span><b>' + esc(b.email || '—') + '</b></div>' +
        '<div><span>Payment</span><b>' + esc(o.paymentLabel || '') + '</b></div>' +
        '<div><span>Status</span><b>' + esc(o.paymentStatus || '') + '</b></div>' +
        (o.paymentRef ? '<div><span>Reference</span><b>' + esc(o.paymentRef) + '</b></div>' : '') +
        '</div>', { actions: b.email ? "<a class='abtn abtn--sm' href='#/customers/" +
          attr(encodeURIComponent(b.email)) + "'>Profile</a>" : '' });

    var left = itemsCard +
      card('Timeline', "<ul class='tline'>" + trail + '</ul>') +
      card('Internal notes', "<ul class='notes'>" + notes + '</ul>' +
        "<div class='noteadd'><input class='inp' data-note placeholder='Add a note for the team'>" +
        "<button class='abtn abtn--pri' type='button' data-addnote>Add note</button></div>");

    return head + "<div class='ogrid'><div>" + left + "</div><div>" + right + '</div></div>';
  }

  function statusModal(o) {
    var nexts = nextStatuses(o.status);
    if (!nexts.length) { toast('This order has already finished its journey.', 'info'); return; }
    var h = S.modal({
      title: 'Update status',
      sub: o.id + ' · currently ' + CMS.adminStatusMeta(o.status).label,
      body:
        field({ k: 'status', label: 'New status', type: 'select', value: nexts[0],
          opts: nexts.map(function (k) { return { v: k, t: CMS.adminStatusMeta(k).label }; }) }) +
        field({ k: 'note', label: 'Note', type: 'textarea', rows: 2,
          placeholder: 'Optional — shown on the customer’s order tracker',
          hint: 'The shopper sees this line against the step in their tracker.' }),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-ok>Update status</button>",
      onMount: function (hh) {
        on(hh.el, 'click', '[data-ok]', function () {
          var k = hh.el.querySelector("[data-k='status']").value;
          var note = hh.el.querySelector("[data-k='note']").value.trim();
          if (CMS.setOrderStatus(o.id, k, note)) {
            toast('Order is now ' + CMS.adminStatusMeta(k).label.toLowerCase() + '.', 'ok');
            hh.close();
            repaint();
          } else {
            toast('That order could not be updated.', 'err');
          }
        });
      }
    });
    return h;
  }

  function trackingModal(o) {
    var meta = CMS.orderMeta(o.id);
    S.modal({
      title: 'Courier and tracking',
      sub: o.id,
      body:
        field({ k: 'courier', label: 'Courier', type: 'select', value: meta.courier || '',
          opts: [{ v: '', t: 'Not assigned' }, 'Delhivery', 'Blue Dart', 'DTDC',
            'Ecom Express', 'India Post', 'Shadowfax', 'XpressBees'] }) +
        field({ k: 'tracking', label: 'Tracking number', value: meta.tracking || '',
          mono: true, placeholder: 'e.g. 8123 4567 8901',
          hint: 'Shown to the shopper on their order page once the parcel ships.' }),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-ok>Save</button>",
      onMount: function (h) {
        on(h.el, 'click', '[data-ok]', function () {
          CMS.setOrderMeta(o.id, {
            courier: h.el.querySelector("[data-k='courier']").value,
            tracking: h.el.querySelector("[data-k='tracking']").value.trim()
          });
          CMS.logActivity('Tracking updated', o.id);
          toast('Tracking saved.', 'ok');
          h.close();
          repaint();
        });
      }
    });
  }

  function exportOrders(list) {
    if (!list.length) { toast('Nothing in this view to export.', 'info'); return; }
    var head = ['Order', 'Date', 'Customer', 'Email', 'Phone', 'City', 'Status',
      'Payment', 'Payment status', 'Items', 'Subtotal', 'Shipping', 'Total'];
    var lines = [head.join(',')];
    list.forEach(function (o) {
      var b = buyerOf(o), a = o.address || {};
      lines.push([o.id, dtTime(o.created), b.name, b.email, b.phone, a.city || '',
        CMS.adminStatusMeta(o.status).label, o.paymentLabel || '', o.paymentStatus || '',
        orderCount(o), o.subtotal, o.shippingFee, o.total]
        .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
    });
    var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    var a2 = d.createElement('a');
    a2.href = url;
    a2.download = 'nukkad-orders.csv';
    a2.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + list.length + ' orders.', 'ok');
  }

  /* Selection lives on the view rather than in the DOM, so a repaint driven by
     a status change does not silently drop what the operator had ticked. */
  var picked = {};
  function pickedIds() { return Object.keys(picked).filter(function (k) { return picked[k]; }); }
  function paintSel(root) {
    var ids = pickedIds();
    var bar = root.querySelector('[data-selbar]');
    if (!bar) return;
    bar.hidden = !ids.length;
    var n = root.querySelector('[data-selcount]');
    if (n) n.textContent = ids.length + ' selected';
  }

  VIEWS.orders = {
    title: 'Orders',
    sub: 'Every order placed in the store, and what happens to it next',
    perm: 'orders',
    render: function (c) {
      return c.parts.length ? orderBody(decodeURIComponent(c.parts[0])) : ordersBody(c);
    },
    mount: function (c, root) {
      if (c.parts.length) { mountOrder(decodeURIComponent(c.parts[0]), root); return; }
      picked = {};
      wireSearch(root);
      wirePager(root);
      keepFocus(root, '[data-q]');

      on(root, 'change', '[data-f]', function (e, t) {
        var patch = { page: 1 };
        patch[t.getAttribute('data-f')] = t.value;
        setQuery(patch);
      });
      on(root, 'click', '[data-st]', function (e, t) {
        setQuery({ status: t.getAttribute('data-st'), page: 1 });
      });
      on(root, 'click', '[data-clear]', function () {
        setQuery({ q: '', status: '', payment: '', range: '', sort: '', customer: '', page: 1 });
      });
      on(root, 'click', '[data-export]', function () { exportOrders(filterOrders(c.query || {})); });
      on(root, 'click', '[data-print]', function (e, t) { printInvoices([t.getAttribute('data-print')]); });

      on(root, 'change', '[data-sel]', function (e, t) {
        picked[t.getAttribute('data-sel')] = !!t.checked;
        paintSel(root);
      });
      on(root, 'change', '[data-selall]', function (e, t) {
        A.qsa('[data-sel]', root).forEach(function (b) {
          b.checked = t.checked;
          picked[b.getAttribute('data-sel')] = !!t.checked;
        });
        paintSel(root);
      });
      on(root, 'click', '[data-bulk]', function (e, t) {
        var ids = pickedIds();
        if (!ids.length) { toast('Select some orders first.', 'info'); return; }
        var kind = t.getAttribute('data-bulk');
        if (kind === 'print') { printInvoices(ids); return; }
        var sel = root.querySelector('[data-bulkst]');
        var status = sel ? sel.value : 'processing';
        S.confirm({
          title: 'Move ' + ids.length + ' order' + (ids.length === 1 ? '' : 's') + '?',
          body: 'They will all be set to ' + CMS.adminStatusMeta(status).label +
            '. The customers see this on their order tracker straight away.',
          confirm: 'Update ' + ids.length
        }).then(function (yes) {
          if (!yes) return;
          var n = 0;
          ids.forEach(function (id) { if (CMS.setOrderStatus(id, status, 'Bulk update')) n++; });
          picked = {};
          toast('Updated ' + n + ' order' + (n === 1 ? '' : 's') + '.', 'ok');
          repaint();
        });
      });
    },
    update: function (c, root) { if (!c.parts.length) keepFocus(root, '[data-q]'); }
  };

  function mountOrder(id, root) {
    var o = orderById(id);
    if (!o) return;
    on(root, 'click', '[data-print]', function () { printInvoices([id]); });
    on(root, 'click', '[data-dl]', function () { downloadInvoice(orderById(id)); });
    on(root, 'click', '[data-status]', function () { statusModal(orderById(id)); });
    on(root, 'click', '[data-track]', function () { trackingModal(orderById(id)); });
    on(root, 'click', '[data-set]', function (e, t) {
      var k = t.getAttribute('data-set');
      var cur = orderById(id);
      S.confirm({
        title: 'Mark as ' + CMS.adminStatusMeta(k).label + '?',
        body: cur.id + ' moves from ' + CMS.adminStatusMeta(cur.status).label + ' to ' +
          CMS.adminStatusMeta(k).label + '. The customer sees the change immediately.',
        confirm: CMS.adminStatusMeta(k).label,
        danger: EXITS.indexOf(k) > -1
      }).then(function (yes) {
        if (!yes) return;
        CMS.setOrderStatus(id, k, '');
        toast('Order is now ' + CMS.adminStatusMeta(k).label.toLowerCase() + '.', 'ok');
        repaint();
      });
    });
    on(root, 'click', '[data-addnote]', function () {
      var box = root.querySelector('[data-note]');
      var text = (box.value || '').trim();
      if (!text) { toast('Write the note first.', 'err'); return; }
      CMS.addOrderNote(id, text);
      box.value = '';
      toast('Note added.', 'ok');
      repaint();
    });
  }

  /* ==========================================================================
     CUSTOMERS

     There is no customer table to read: a customer is derived from the orders
     they placed plus the account they may have registered. CMS.customers()
     does that join, so this screen only filters, sorts and pages the result.
     ========================================================================== */

  function filterCustomers(q) {
    var list = CMS.customers();
    var term = String(q.q || '').trim().toLowerCase();
    if (term) {
      list = list.filter(function (c) {
        return c.name.toLowerCase().indexOf(term) > -1 ||
          c.email.indexOf(term) > -1 ||
          String(c.phone || '').indexOf(term) > -1;
      });
    }
    if (q.group === 'repeat') list = list.filter(function (c) { return c.orderCount > 1; });
    if (q.group === 'new') list = list.filter(function (c) { return c.orderCount === 1; });
    if (q.group === 'account') list = list.filter(function (c) { return c.source === 'account'; });
    if (q.group === 'blocked') list = list.filter(function (c) { return c.status === 'blocked'; });
    var sort = q.sort || 'spent';
    if (sort === 'orders') list.sort(function (a, b) { return b.orderCount - a.orderCount; });
    else if (sort === 'recent') list.sort(function (a, b) { return (b.lastOrder || 0) - (a.lastOrder || 0); });
    else if (sort === 'name') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return list;
  }

  function customersBody(c) {
    var q = c.query || {};
    var all = filterCustomers(q);
    var page = Math.max(1, parseInt(q.page, 10) || 1);
    var pages = Math.max(1, Math.ceil(all.length / PAGE));
    if (page > pages) page = pages;
    var slice = all.slice((page - 1) * PAGE, page * PAGE);

    var spent = all.reduce(function (n, x) { return n + x.spent; }, 0);
    var repeat = all.filter(function (x) { return x.orderCount > 1; }).length;

    var head =
      "<div class='phead'><div class='phead__t'><h1>Customers</h1><p>" +
      num(all.length) + ' customer' + (all.length === 1 ? '' : 's') + ' · ' +
      num(repeat) + ' repeat · ' + money(spent) + ' lifetime value</p></div>' +
      "<div class='phead__a'><button class='abtn' type='button' data-export>" +
      icon('download') + 'Export CSV</button></div></div>';

    var filters =
      selectOf('group', [{ v: '', t: 'Everyone' }, { v: 'repeat', t: 'Repeat buyers' },
        { v: 'new', t: 'First-time buyers' }, { v: 'account', t: 'Registered accounts' },
        { v: 'blocked', t: 'Blocked' }], q.group || '', "aria-label='Filter customers'") +
      selectOf('sort', [{ v: 'spent', t: 'Highest spend' }, { v: 'orders', t: 'Most orders' },
        { v: 'recent', t: 'Most recent order' }, { v: 'name', t: 'Name A–Z' }],
        q.sort || 'spent', "aria-label='Sort customers'");

    var body;
    if (!slice.length) {
      body = empty('users', 'No customers match',
        'Customers appear here as soon as they place an order.',
        "<button class='abtn' type='button' data-clear>Clear filters</button>");
    } else {
      var rows = slice.map(function (x) {
        var href = '#/customers/' + encodeURIComponent(x.email);
        return '<tr>' +
          "<td data-l='Customer'><div class='tcell'>" +
            "<span class='av'>" + esc(A.initials(x.name)) + '</span>' +
            "<div class='tcell__t'><b><a href='" + attr(href) + "'>" + esc(x.name) + '</a></b>' +
            '<span>' + esc(x.email) + '</span></div></div></td>' +
          "<td data-l='Orders' class='num'>" + num(x.orderCount) + '</td>' +
          "<td data-l='Spent' class='num'><b>" + money(x.spent) + '</b></td>' +
          "<td data-l='Average' class='num'>" + money(x.aov) + '</td>' +
          "<td data-l='Last order'>" + (x.lastOrder ? esc(ago(x.lastOrder)) : '—') + '</td>' +
          "<td data-l='Type'>" + (x.source === 'account'
            ? "<span class='pill pill--info'>Account</span>"
            : "<span class='pill pill--none'>Guest</span>") +
            (x.status === 'blocked' ? " <span class='pill pill--err'>Blocked</span>" : '') + '</td>' +
          "<td class='tbl__x'><div class='rowacts'>" +
            "<a class='abtn abtn--sm' href='" + attr(href) + "'>Profile</a>" +
            "<a class='abtn abtn--sm' href='#/orders?customer=" +
              attr(encodeURIComponent(x.email)) + "'>Orders</a>" +
          '</div></td></tr>';
      }).join('');
      body = "<div class='tw'><table class='tbl'><thead><tr><th>Customer</th>" +
        "<th class='num'>Orders</th><th class='num'>Spent</th><th class='num'>Average</th>" +
        '<th>Last order</th><th>Type</th><th></th></tr></thead><tbody>' +
        rows + '</tbody></table></div>' + pager(all.length, page, pages);
    }

    return head + searchBar(q.q, 'Search name, email or phone', filters) +
      card('', body, { flush: true });
  }

  function customerBody(email) {
    var x = CMS.customerByEmail(email);
    if (!x) {
      return "<div class='phead'><div class='phead__t'><h1>Customer not found</h1>" +
        '<p>' + esc(email) + '</p></div></div>' +
        card('', empty('users', 'Nothing here',
          'This customer has no orders in this store.',
          "<a class='abtn abtn--pri' href='#/customers'>Back to customers</a>"));
    }
    var orders = x.orders.slice().sort(function (a, b) { return b.created - a.created; });
    var blocked = x.status === 'blocked';

    var head =
      "<div class='phead'><div class='phead__t'>" +
      "<a class='backl' href='#/customers'>" + icon('arrowl') + 'Customers</a>' +
      '<h1>' + esc(x.name) + '</h1><p>' + esc(x.email) +
      (x.created ? ' · customer since ' + esc(dt(x.created)) : '') + '</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn" + (blocked ? '' : ' abtn--danger') + "' type='button' data-block>" +
        icon(blocked ? 'check' : 'lock') + (blocked ? 'Unblock account' : 'Block account') + '</button>' +
      '</div></div>';

    var stats = "<div class='sgrid sgrid--4'>" +
      [['Orders', num(x.orderCount), 'orders'], ['Lifetime spend', money(x.spent), 'rupee'],
       ['Average order', money(x.aov), 'chart'], ['Wishlist', num(x.wishlist || 0), 'star']]
      .map(function (s) {
        return "<div class='stat'><div class='stat__i'>" + icon(s[2]) + '</div>' +
          "<div class='stat__t'><span>" + esc(s[0]) + '</span><b>' + s[1] + '</b></div></div>';
      }).join('') + '</div>';

    var rows = orders.map(function (o) {
      return '<tr>' +
        "<td data-l='Order'><b><a href='#/orders/" + attr(encodeURIComponent(o.id)) + "'>" +
          esc(o.id) + '</a></b></td>' +
        "<td data-l='Date'>" + esc(dt(o.created)) + '</td>' +
        "<td data-l='Status'>" + statusPill(o.status) + '</td>' +
        "<td data-l='Items' class='num'>" + num(orderCount(o)) + '</td>' +
        "<td data-l='Total' class='num'><b>" + money(o.total) + '</b></td></tr>';
    }).join('');

    var addr = (x.addresses || []).map(function (a) {
      return "<li class='addr'><b>" + esc(a.label || a.type || 'Address') + '</b>' +
        '<p>' + esc([a.line1, a.area, a.city, a.state, a.pin].filter(Boolean).join(', ')) + '</p>' +
        (a.phone ? '<p>' + esc(a.phone) + '</p>' : '') + '</li>';
    }).join('') || "<li class='note note--none'>No saved addresses. Guest checkouts keep the " +
      'address on the order itself.</li>';

    return head + stats + "<div class='ogrid'><div>" +
      card('Order history', orders.length
        ? "<div class='tw'><table class='tbl'><thead><tr><th>Order</th><th>Date</th>" +
          "<th>Status</th><th class='num'>Items</th><th class='num'>Total</th>" +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>'
        : empty('orders', 'No orders yet', 'This customer has an account but has not ordered.'),
        { flush: true }) +
      '</div><div>' +
      card('Contact', "<div class='kv'>" +
        '<div><span>Email</span><b>' + esc(x.email) + '</b></div>' +
        '<div><span>Phone</span><b>' + esc(x.phone || '—') + '</b></div>' +
        '<div><span>Account</span><b>' + esc(x.source === 'account' ? 'Registered' : 'Guest checkout') + '</b></div>' +
        '<div><span>Status</span><b>' + esc(blocked ? 'Blocked' : 'Active') + '</b></div>' +
        '<div><span>Last order</span><b>' + esc(x.lastOrder ? ago(x.lastOrder) : '—') + '</b></div>' +
        '</div>') +
      card('Addresses', "<ul class='addrs'>" + addr + '</ul>') +
      '</div></div>';
  }

  function exportCustomers(list) {
    if (!list.length) { toast('Nothing in this view to export.', 'info'); return; }
    var lines = [['Name', 'Email', 'Phone', 'Orders', 'Spent', 'Average', 'Last order', 'Type'].join(',')];
    list.forEach(function (x) {
      lines.push([x.name, x.email, x.phone, x.orderCount, x.spent, x.aov,
        x.lastOrder ? dt(x.lastOrder) : '', x.source]
        .map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
    });
    var url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    var a = d.createElement('a');
    a.href = url;
    a.download = 'nukkad-customers.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Exported ' + list.length + ' customers.', 'ok');
  }

  VIEWS.customers = {
    title: 'Customers',
    sub: 'Who is buying, how often, and what they are worth',
    perm: 'customers',
    render: function (c) {
      return c.parts.length ? customerBody(decodeURIComponent(c.parts[0])) : customersBody(c);
    },
    mount: function (c, root) {
      if (c.parts.length) {
        var email = decodeURIComponent(c.parts[0]);
        on(root, 'click', '[data-block]', function () {
          var x = CMS.customerByEmail(email);
          if (!x) return;
          var block = x.status !== 'blocked';
          S.confirm({
            title: block ? 'Block this account?' : 'Unblock this account?',
            body: block
              ? esc(x.name) + ' will not be able to sign in or check out. Existing orders are untouched.'
              : esc(x.name) + ' will be able to sign in and order again.',
            confirm: block ? 'Block account' : 'Unblock',
            danger: block
          }).then(function (yes) {
            if (!yes) return;
            CMS.setCustomerStatus(email, block ? 'blocked' : 'active');
            toast(block ? 'Account blocked.' : 'Account active again.', 'ok');
            repaint();
          });
        });
        return;
      }
      wireSearch(root);
      wirePager(root);
      keepFocus(root, '[data-q]');
      on(root, 'change', '[data-f]', function (e, t) {
        var patch = { page: 1 };
        patch[t.getAttribute('data-f')] = t.value;
        setQuery(patch);
      });
      on(root, 'click', '[data-clear]', function () {
        setQuery({ q: '', group: '', sort: '', page: 1 });
      });
      on(root, 'click', '[data-export]', function () { exportCustomers(filterCustomers(c.query || {})); });
    },
    update: function (c, root) { if (!c.parts.length) keepFocus(root, '[data-q]'); }
  };

  /* ==========================================================================
     DISCOUNTS

     A coupon is site configuration, so it goes into the draft and needs a
     publish before a shopper can redeem it. NK.couponByCode() reads the
     published document, which is exactly why an unpublished code is rejected
     at checkout — the screen says so rather than letting it look broken.
     ========================================================================== */

  var TYPES = {
    percent: { label: 'Percentage off', hint: 'Takes a share off the order total.' },
    flat: { label: 'Fixed amount off', hint: 'Takes a fixed rupee amount off the order.' },
    shipping: { label: 'Free shipping', hint: 'Waives the delivery fee.' },
    bxgy: { label: 'Buy X get Y', hint: 'Cheapest items become free once the basket is big enough.' }
  };
  function typeLabel(k) { return (TYPES[k] || TYPES.percent).label; }

  function couponValue(c) {
    if (c.type === 'percent') return c.value + '% off';
    if (c.type === 'flat') return money(c.value) + ' off';
    if (c.type === 'shipping') return 'Free shipping';
    if (c.type === 'bxgy') return 'Buy ' + (c.buyX || 2) + ' get ' + (c.getY || 1);
    return '—';
  }

  /* Four things can retire a coupon and an operator needs to tell them apart:
     switched off, not started, expired, or fully redeemed. */
  function couponState(c) {
    var t = Date.now();
    if (c.active === false) return { key: 'off', label: 'Disabled', tone: 'none' };
    if (c.starts && t < c.starts) return { key: 'soon', label: 'Scheduled', tone: 'info' };
    if (c.expires && t > c.expires) return { key: 'done', label: 'Expired', tone: 'none' };
    if (c.limit && (c.used || 0) >= c.limit) return { key: 'used', label: 'Fully used', tone: 'warn' };
    return { key: 'live', label: 'Active', tone: 'ok' };
  }

  /* Redemptions are counted from the orders themselves rather than trusted
     from a stored number, so the figure survives an import and cannot drift. */
  function redemptions() {
    var by = {};
    allOrders().forEach(function (o) {
      if (!o.coupon || o.status === 'cancelled') return;
      var k = String(o.coupon).toUpperCase();
      if (!by[k]) by[k] = { count: 0, discount: 0, revenue: 0 };
      by[k].count++;
      by[k].discount += Number(o.couponAmount) || 0;
      by[k].revenue += Number(o.total) || 0;
    });
    return by;
  }

  function discountsBody(c) {
    var q = c.query || {};
    var used = redemptions();
    var list = CMS.coupons().slice();
    var term = String(q.q || '').trim().toLowerCase();
    if (term) {
      list = list.filter(function (x) {
        return x.code.toLowerCase().indexOf(term) > -1 ||
          String(x.label || '').toLowerCase().indexOf(term) > -1;
      });
    }
    if (q.state) list = list.filter(function (x) { return couponState(x).key === q.state; });
    list.sort(function (a, b) {
      var sa = couponState(a).key === 'live' ? 0 : 1, sb = couponState(b).key === 'live' ? 0 : 1;
      return sa - sb || (b.starts || 0) - (a.starts || 0);
    });

    var live = CMS.coupons().filter(function (x) { return couponState(x).key === 'live'; }).length;
    var given = Object.keys(used).reduce(function (n, k) { return n + used[k].discount; }, 0);

    var head =
      "<div class='phead'><div class='phead__t'><h1>Discounts</h1><p>" +
      num(CMS.coupons().length) + ' code' + (CMS.coupons().length === 1 ? '' : 's') + ' · ' +
      num(live) + ' active · ' + money(given) + ' given away so far</p></div>' +
      "<div class='phead__a'>" +
      "<button class='abtn abtn--pri' type='button' data-new>" + icon('plus') + 'Create discount</button>' +
      '</div></div>';

    var draftNote = CMS.isDirty()
      ? "<div class='hint hint--warn'>" + icon('alert') +
        '<div><b>Unpublished changes</b><p>New and edited codes only work at checkout once you ' +
        'publish. Use Preview to try one first.</p></div></div>'
      : '';

    var body;
    if (!list.length) {
      body = empty('percent', 'No discounts yet',
        'Create a code and it becomes available at checkout as soon as you publish.',
        "<button class='abtn abtn--pri' type='button' data-new>Create discount</button>");
    } else {
      var rows = list.map(function (x) {
        var st = couponState(x);
        var u = used[x.code.toUpperCase()] || { count: 0, discount: 0 };
        return "<tr data-id='" + attr(x.id) + "'>" +
          "<td data-l='Code'><div class='tcell__t'><b><code class='code'>" + esc(x.code) +
            '</code></b><span>' + esc(x.label || typeLabel(x.type)) + '</span></div></td>' +
          "<td data-l='Value'>" + esc(couponValue(x)) + '</td>' +
          "<td data-l='Minimum' class='num'>" + (x.minOrder ? money(x.minOrder) : '—') + '</td>' +
          "<td data-l='Status'><span class='pill pill--" + st.tone + "'>" + esc(st.label) + '</span></td>' +
          "<td data-l='Window'>" + esc(x.starts ? dt(x.starts) : '—') + ' → ' +
            esc(x.expires ? dt(x.expires) : 'no end') + '</td>' +
          "<td data-l='Used' class='num'>" + num(u.count) +
            (x.limit ? " <small style='color:var(--ad-mute)'>/ " + num(x.limit) + '</small>' : '') + '</td>' +
          "<td data-l='Given' class='num'>" + money(u.discount) + '</td>' +
          "<td class='tbl__x'><div class='rowacts'>" +
            "<button class='abtn abtn--sm' type='button' data-edit='" + attr(x.id) + "'>Edit</button>" +
            "<button class='abtn abtn--sm abtn--icon' type='button' data-copy='" + attr(x.code) +
              "' aria-label='Copy " + attr(x.code) + "'>" + icon('copy') + '</button>' +
            "<button class='abtn abtn--sm abtn--icon abtn--danger' type='button' data-del='" + attr(x.id) +
              "' aria-label='Delete " + attr(x.code) + "'>" + icon('trash') + '</button>' +
          '</div></td></tr>';
      }).join('');
      body = "<div class='tw'><table class='tbl'><thead><tr><th>Code</th><th>Value</th>" +
        "<th class='num'>Minimum</th><th>Status</th><th>Window</th><th class='num'>Used</th>" +
        "<th class='num'>Given</th><th></th></tr></thead><tbody>" + rows + '</tbody></table></div>';
    }

    var filters = selectOf('state', [{ v: '', t: 'Any state' }, { v: 'live', t: 'Active' },
      { v: 'soon', t: 'Scheduled' }, { v: 'done', t: 'Expired' },
      { v: 'used', t: 'Fully used' }, { v: 'off', t: 'Disabled' }],
      q.state || '', "aria-label='Filter discounts'");

    return head + draftNote + searchBar(q.q, 'Search codes', filters) +
      card('', body, { flush: true });
  }

  /* The editor is one modal rather than a page, because a coupon is a dozen
     fields and an operator is usually creating it beside the campaign that
     needs it. Type-specific fields show and hide as the type changes. */
  function couponModal(id) {
    var isNew = !id;
    var c = id ? CMS.couponById(id) : {
      code: '', type: 'percent', value: 10, minOrder: 999, maxDiscount: 500,
      label: '', starts: Date.now(), expires: Date.now() + 30 * 86400000,
      limit: 100, perCustomer: 1, active: true, appliesTo: 'all',
      productIds: [], categorySlugs: [], firstOrderOnly: false, freeShipping: false,
      buyX: 2, getY: 1
    };
    if (id && !c) { toast('That discount no longer exists.', 'err'); return; }

    var flags = {
      active: c.active !== false,
      firstOrderOnly: !!c.firstOrderOnly,
      freeShipping: !!c.freeShipping
    };

    var catOpts = [{ v: '', t: 'Every category' }];
    (CMS.getDoc('categories', []) || []).forEach(function (cat) {
      catOpts.push({ v: cat.slug, t: cat.name });
    });

    var body =
      "<div class='fgrid fgrid--2'>" +
        field({ k: 'code', label: 'Discount code', value: c.code, mono: true,
          placeholder: 'CORNER15', hint: 'Shoppers type this at checkout. Letters and numbers.' }) +
        field({ k: 'label', label: 'Internal name', value: c.label || '',
          placeholder: 'Monsoon campaign', hint: 'Only ever shown in this panel.' }) +
      '</div>' +
      field({ k: 'type', label: 'Type', type: 'select', value: c.type,
        opts: Object.keys(TYPES).map(function (k) { return { v: k, t: TYPES[k].label }; }) }) +
      "<div data-when='percent flat'>" +
        "<div class='fgrid fgrid--2'>" +
          field({ k: 'value', label: 'Amount', type: 'number', value: c.value, min: 0, step: 1,
            hint: 'A percentage for percentage discounts, rupees for fixed ones.' }) +
          field({ k: 'maxDiscount', label: 'Maximum discount', type: 'number',
            value: c.maxDiscount, min: 0, prefix: '₹',
            hint: 'Caps a percentage discount. 0 means no cap.' }) +
        '</div></div>' +
      "<div data-when='bxgy'><div class='fgrid fgrid--2'>" +
        field({ k: 'buyX', label: 'Buy this many', type: 'number', value: c.buyX || 2, min: 1 }) +
        field({ k: 'getY', label: 'Get this many free', type: 'number', value: c.getY || 1, min: 1 }) +
      '</div></div>' +
      "<div class='fgrid fgrid--2'>" +
        field({ k: 'minOrder', label: 'Minimum order', type: 'number', value: c.minOrder,
          min: 0, prefix: '₹', hint: '0 means it applies to any basket.' }) +
        field({ k: 'appliesTo', label: 'Applies to', type: 'select', value: c.appliesTo || 'all',
          opts: [{ v: 'all', t: 'The whole catalogue' }, { v: 'category', t: 'One category' }] }) +
      '</div>' +
      "<div data-when-applies='category'>" +
        field({ k: 'categorySlug', label: 'Category', type: 'select',
          value: (c.categorySlugs || [])[0] || '', opts: catOpts }) +
      '</div>' +
      "<div class='fgrid fgrid--2'>" +
        field({ k: 'starts', label: 'Starts', type: 'date', value: A.dateInput(c.starts) }) +
        field({ k: 'expires', label: 'Expires', type: 'date', value: A.dateInput(c.expires),
          hint: 'Leave blank for a code that never expires.' }) +
      '</div>' +
      "<div class='fgrid fgrid--2'>" +
        field({ k: 'limit', label: 'Total uses', type: 'number', value: c.limit, min: 0,
          hint: '0 means unlimited.' }) +
        field({ k: 'perCustomer', label: 'Uses per customer', type: 'number',
          value: c.perCustomer, min: 0 }) +
      '</div>' +
      "<div class='swlist'>" +
        toggle('active', 'Enabled', flags.active, 'Turn off to retire a code without deleting it.') +
        toggle('firstOrderOnly', 'First order only', flags.firstOrderOnly,
          'Rejected for anyone who has ordered before.') +
        toggle('freeShipping', 'Also waive shipping', flags.freeShipping,
          'On top of whatever the discount itself takes off.') +
      '</div>';

    var h = S.modal({
      title: isNew ? 'Create discount' : 'Edit discount',
      sub: isNew ? 'It works at checkout once you publish' : c.code,
      size: 'wide',
      body: body,
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-ok>" +
        (isNew ? 'Create discount' : 'Save changes') + '</button>',
      onMount: function (hh) {
        wireToggles(hh.el, function (k, v) { flags[k] = v; });

        /* Show only the fields the chosen type actually uses. */
        function sync() {
          var type = hh.el.querySelector("[data-k='type']").value;
          A.qsa('[data-when]', hh.el).forEach(function (n) {
            n.hidden = n.getAttribute('data-when').split(' ').indexOf(type) < 0;
          });
          var applies = hh.el.querySelector("[data-k='appliesTo']").value;
          A.qsa('[data-when-applies]', hh.el).forEach(function (n) {
            n.hidden = n.getAttribute('data-when-applies') !== applies;
          });
        }
        on(hh.el, 'change', "[data-k='type']", sync);
        on(hh.el, 'change', "[data-k='appliesTo']", sync);
        sync();

        on(hh.el, 'click', '[data-ok]', function () {
          function val(k) {
            var n = hh.el.querySelector("[data-k='" + k + "']");
            return n ? n.value : '';
          }
          var code = String(val('code') || '').trim().toUpperCase().replace(/\s+/g, '');
          if (!code) { toast('Give the discount a code.', 'err'); return; }
          if (!/^[A-Z0-9_-]{3,20}$/.test(code)) {
            toast('Codes are 3–20 letters, numbers, hyphens or underscores.', 'err');
            return;
          }
          /* Two live codes with the same text would make the checkout's lookup
             ambiguous, and whichever it found first would win silently. */
          var clash = CMS.coupons().filter(function (x) {
            return x.code.toUpperCase() === code && x.id !== c.id;
          })[0];
          if (clash) { toast(code + ' is already in use.', 'err'); return; }

          var starts = A.fromDateInput(val('starts')) || Date.now();
          var expires = A.fromDateInput(val('expires'), true) || 0;
          if (expires && expires < starts) {
            toast('The end date falls before the start date.', 'err');
            return;
          }
          var applies = val('appliesTo') || 'all';
          var patch = {
            code: code,
            label: String(val('label') || '').trim(),
            type: val('type'),
            value: Math.max(0, Number(val('value')) || 0),
            maxDiscount: Math.max(0, Number(val('maxDiscount')) || 0),
            buyX: Math.max(1, Number(val('buyX')) || 2),
            getY: Math.max(1, Number(val('getY')) || 1),
            minOrder: Math.max(0, Number(val('minOrder')) || 0),
            limit: Math.max(0, Number(val('limit')) || 0),
            perCustomer: Math.max(0, Number(val('perCustomer')) || 0),
            starts: starts,
            expires: expires,
            appliesTo: applies,
            categorySlugs: applies === 'category' && val('categorySlug')
              ? [val('categorySlug')] : [],
            active: flags.active,
            firstOrderOnly: flags.firstOrderOnly,
            freeShipping: flags.freeShipping || val('type') === 'shipping'
          };
          if (patch.type === 'percent' && patch.value > 90) {
            toast('A percentage discount above 90% is almost certainly a typo.', 'err');
            return;
          }

          if (isNew) CMS.createCoupon(patch);
          else CMS.saveCoupon(c.id, patch);
          toast(isNew ? code + ' created — publish to make it live.' : code + ' saved.', 'ok');
          hh.close();
          repaint();
        });
      }
    });
    return h;
  }

  VIEWS.discounts = {
    title: 'Discounts',
    sub: 'Codes shoppers can redeem at checkout',
    perm: 'discounts',
    render: function (c) { return discountsBody(c); },
    mount: function (c, root) {
      wireSearch(root);
      keepFocus(root, '[data-q]');
      on(root, 'change', '[data-f]', function (e, t) {
        var patch = {};
        patch[t.getAttribute('data-f')] = t.value;
        setQuery(patch);
      });
      on(root, 'click', '[data-new]', function () { couponModal(null); });
      on(root, 'click', '[data-edit]', function (e, t) { couponModal(t.getAttribute('data-edit')); });
      on(root, 'click', '[data-copy]', function (e, t) {
        var code = t.getAttribute('data-copy');
        if (w.navigator && w.navigator.clipboard) {
          w.navigator.clipboard.writeText(code).then(function () {
            toast(code + ' copied.', 'ok');
          }, function () { toast('Could not copy — the code is ' + code + '.', 'info'); });
        } else {
          toast('The code is ' + code + '.', 'info');
        }
      });
      on(root, 'click', '[data-del]', function (e, t) {
        var id = t.getAttribute('data-del');
        var x = CMS.couponById(id);
        if (!x) return;
        S.confirm({
          title: 'Delete ' + x.code + '?',
          body: 'Orders already placed with this code keep their discount. New checkouts ' +
            'will reject it once you publish.',
          confirm: 'Delete code',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          CMS.deleteCoupon(id);
          toast(x.code + ' deleted.', 'ok');
          repaint();
        });
      });
    },
    update: function (c, root) { keepFocus(root, '[data-q]'); }
  };

  /* ==========================================================================
     MARKETING

     The announcement bar and the campaign read-out. Both are about what the
     store is currently saying to shoppers, which is why they sit together and
     apart from the coupon table.
     ========================================================================== */

  function announcements() { return (CMS.getDoc('announcements', []) || []).slice(); }
  function saveAnnouncements(list, label) {
    CMS.setDoc('announcements', list, label || 'Announcement bar updated');
  }

  function marketingBody() {
    var anns = announcements();
    var used = redemptions();
    var codes = CMS.coupons().slice().sort(function (a, b) {
      var ua = (used[a.code.toUpperCase()] || {}).count || 0;
      var ub = (used[b.code.toUpperCase()] || {}).count || 0;
      return ub - ua;
    });

    var head = "<div class='phead'><div class='phead__t'><h1>Marketing</h1>" +
      '<p>The announcement bar, and how the discount codes are performing</p></div>' +
      "<div class='phead__a'><a class='abtn' href='#/discounts'>" + icon('percent') +
      'Discounts</a></div></div>';

    var annRows = anns.map(function (a, i) {
      return "<li class='secrow' data-ann='" + attr(a.id) + "'>" +
        "<span class='secrow__g'>" + icon('grip') + '</span>' +
        "<div class='secrow__t'><b>" + esc(a.text) + '</b>' +
        '<span>' + esc(a.href || 'No link') + '</span></div>' +
        "<div class='secrow__a'>" +
        (a.enabled === false ? "<span class='pill pill--none'>Hidden</span>" : '') +
        "<button class='abtn abtn--sm abtn--icon' type='button' data-mvann='up' data-i='" + i +
          "' aria-label='Move up'" + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
        "<button class='abtn abtn--sm abtn--icon' type='button' data-mvann='down' data-i='" + i +
          "' aria-label='Move down'" + (i === anns.length - 1 ? ' disabled' : '') + '>' +
          icon('down') + '</button>' +
        "<button class='abtn abtn--sm' type='button' data-editann='" + attr(a.id) + "'>Edit</button>" +
        "<button class='abtn abtn--sm abtn--icon abtn--danger' type='button' data-delann='" +
          attr(a.id) + "' aria-label='Delete'>" + icon('trash') + '</button>' +
        '</div></li>';
    }).join('');

    var perf = codes.length ? codes.map(function (x) {
      var u = used[x.code.toUpperCase()] || { count: 0, discount: 0, revenue: 0 };
      var st = couponState(x);
      return '<tr>' +
        "<td data-l='Code'><code class='code'>" + esc(x.code) + '</code></td>' +
        "<td data-l='Offer'>" + esc(couponValue(x)) + '</td>' +
        "<td data-l='State'><span class='pill pill--" + st.tone + "'>" + esc(st.label) + '</span></td>' +
        "<td data-l='Orders' class='num'>" + num(u.count) + '</td>' +
        "<td data-l='Revenue' class='num'>" + money(u.revenue) + '</td>' +
        "<td data-l='Discount given' class='num'>" + money(u.discount) + '</td>' +
        "<td class='tbl__x'><button class='abtn abtn--sm' type='button' data-edit='" +
          attr(x.id) + "'>Edit</button></td></tr>";
    }).join('') : '';

    return head +
      card('Announcement bar', (anns.length
        ? "<ul class='secrows'>" + annRows + '</ul>'
        : empty('mega', 'No announcements',
          'The bar above the header is hidden while this list is empty.')),
        { sub: 'Rotates above the header on every page',
          actions: "<button class='abtn abtn--pri abtn--sm' type='button' data-newann>" +
            icon('plus') + 'Add message</button>' }) +
      card('Code performance', perf
        ? "<div class='tw'><table class='tbl'><thead><tr><th>Code</th><th>Offer</th>" +
          "<th>State</th><th class='num'>Orders</th><th class='num'>Revenue</th>" +
          "<th class='num'>Discount given</th><th></th></tr></thead><tbody>" +
          perf + '</tbody></table></div>'
        : empty('percent', 'No discounts yet', 'Create a code to see how it performs.',
          "<a class='abtn abtn--pri' href='#/discounts'>Create discount</a>"),
        { sub: 'Counted from the orders themselves, so it matches the revenue reports',
          flush: true });
  }

  function annModal(id) {
    var list = announcements();
    var a = id ? list.filter(function (x) { return x.id === id; })[0] : null;
    if (id && !a) return;
    var isNew = !a;
    var flags = { enabled: a ? a.enabled !== false : true };
    S.modal({
      title: isNew ? 'Add message' : 'Edit message',
      body:
        field({ k: 'text', label: 'Message', value: a ? a.text : '',
          placeholder: 'Free shipping on orders over ₹999' }) +
        field({ k: 'href', label: 'Link', value: a ? a.href || '' : '',
          placeholder: '#/offers', hint: 'Optional. Where the message takes a shopper.' }) +
        toggle('enabled', 'Visible', flags.enabled),
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-ok>Save</button>",
      onMount: function (h) {
        wireToggles(h.el, function (k, v) { flags[k] = v; });
        on(h.el, 'click', '[data-ok]', function () {
          var text = h.el.querySelector("[data-k='text']").value.trim();
          if (!text) { toast('Write the message first.', 'err'); return; }
          var href = h.el.querySelector("[data-k='href']").value.trim();
          var next = announcements();
          if (isNew) {
            next.push({ id: CMS.uid('ann'), text: text, href: href, enabled: flags.enabled });
          } else {
            next.forEach(function (x) {
              if (x.id !== id) return;
              x.text = text;
              x.href = href;
              x.enabled = flags.enabled;
            });
          }
          saveAnnouncements(next, isNew ? 'Announcement added' : 'Announcement updated');
          toast(isNew ? 'Message added.' : 'Message saved.', 'ok');
          h.close();
          repaint();
        });
      }
    });
  }

  VIEWS.marketing = {
    title: 'Marketing',
    sub: 'Announcements and campaign performance',
    perm: 'discounts',
    render: function () { return marketingBody(); },
    mount: function (c, root) {
      on(root, 'click', '[data-newann]', function () { annModal(null); });
      on(root, 'click', '[data-editann]', function (e, t) { annModal(t.getAttribute('data-editann')); });
      on(root, 'click', '[data-edit]', function (e, t) { couponModal(t.getAttribute('data-edit')); });
      on(root, 'click', '[data-delann]', function (e, t) {
        var id = t.getAttribute('data-delann');
        S.confirm({
          title: 'Delete this message?',
          body: 'It disappears from the announcement bar once you publish.',
          confirm: 'Delete',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          saveAnnouncements(announcements().filter(function (x) { return x.id !== id; }),
            'Announcement deleted');
          toast('Message deleted.', 'ok');
          repaint();
        });
      });
      on(root, 'click', '[data-mvann]', function (e, t) {
        if (t.disabled) return;
        var i = Number(t.getAttribute('data-i'));
        var dir = t.getAttribute('data-mvann') === 'up' ? -1 : 1;
        var list = announcements();
        if (i + dir < 0 || i + dir >= list.length) return;
        list.splice(i + dir, 0, list.splice(i, 1)[0]);
        saveAnnouncements(list, 'Announcements reordered');
        toast('Order saved.', 'ok');
        repaint();
      });
    }
  };

  /* The theme editor previews an order confirmation and the settings screen
     reuses the invoice, so both are exported rather than rebuilt there. */
  w.AORD = {
    allOrders: allOrders, orderById: orderById, filterOrders: filterOrders,
    statusPill: statusPill, statusOptions: statusOptions, nextStatuses: nextStatuses,
    orderCount: orderCount, buyerOf: buyerOf, rangeStart: rangeStart, RANGES: RANGES,
    invoiceHtml: invoiceHtml, printInvoices: printInvoices, downloadInvoice: downloadInvoice,
    filterCustomers: filterCustomers, couponState: couponState, couponValue: couponValue,
    couponModal: couponModal, redemptions: redemptions, TYPES: TYPES,
    announcements: announcements, saveAnnouncements: saveAnnouncements
  };

})(window, document);
