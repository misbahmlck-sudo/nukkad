/* ==========================================================================
   NUKKAD ADMIN — dashboard and analytics

   Every number on these screens is computed from the same orders, products and
   customers the storefront uses. Nothing here is a sample figure: if a shopper
   places an order in another tab, these charts move.

   The charts are hand-drawn SVG. A chart library would be a bigger download
   than the whole panel, and the shapes needed here are simple enough that
   drawing them directly keeps the theme tokens in charge of every colour.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var A = w.AUI, CMS = w.NK_CMS, NK = w.NK;
  var VIEWS = w.AVIEWS = w.AVIEWS || {};
  var esc = A.esc, icon = A.icon, money = A.money, short = A.moneyShort, num = A.num;

  var DAY = 86400000;

  /* ---------- ranges -------------------------------------------------------
     Every range resolves to a plain [from, to] pair plus the equivalent window
     immediately before it, which is what the deltas compare against. */
  var RANGES = [
    { k: 'today', t: 'Today' },
    { k: 'yday', t: 'Yesterday' },
    { k: '7d', t: '7 days' },
    { k: '30d', t: '30 days' },
    { k: '3m', t: '3 months' },
    { k: 'year', t: 'Year' },
    { k: 'custom', t: 'Custom' }
  ];

  function midnight(ts) {
    var x = new Date(ts === undefined ? Date.now() : ts);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  }
  function endOf(ts) { return midnight(ts) + DAY - 1; }

  function resolveRange(q) {
    var k = q.range || '30d';
    var t0 = midnight(), now = Date.now(), from, to, label;
    if (k === 'custom') {
      from = A.fromDateInput(q.from) || (t0 - 29 * DAY);
      to = A.fromDateInput(q.to, true) || endOf(now);
      if (to < from) { var s = from; from = midnight(to); to = endOf(s); }
      label = A.dt(from) + ' – ' + A.dt(to);
    } else if (k === 'today') { from = t0; to = endOf(now); label = 'Today'; }
    else if (k === 'yday') { from = t0 - DAY; to = t0 - 1; label = 'Yesterday'; }
    else if (k === '7d') { from = t0 - 6 * DAY; to = endOf(now); label = 'Last 7 days'; }
    else if (k === '3m') { from = t0 - 89 * DAY; to = endOf(now); label = 'Last 3 months'; }
    else if (k === 'year') { from = t0 - 364 * DAY; to = endOf(now); label = 'Last 12 months'; }
    else { k = '30d'; from = t0 - 29 * DAY; to = endOf(now); label = 'Last 30 days'; }
    var span = to - from + 1;
    return { key: k, from: from, to: to, label: label, span: span,
      days: Math.max(1, Math.round(span / DAY)),
      prevFrom: from - span, prevTo: from - 1 };
  }

  /* Buckets are chosen so a chart never draws more columns than it can label. */
  function buckets(r) {
    var out = [], i;
    if (r.days <= 2) {
      for (i = 0; i < 24; i++) {
        var h0 = r.from + i * 3600000;
        out.push({ from: h0, to: h0 + 3599999, label: (i % 6 === 0 ? (i % 12 || 12) + (i < 12 ? 'am' : 'pm') : ''),
          full: (i % 12 || 12) + (i < 12 ? 'am' : 'pm') });
      }
      return out;
    }
    if (r.days <= 62) {
      var every = r.days <= 10 ? 1 : (r.days <= 32 ? 5 : 10);
      for (i = 0; i < r.days; i++) {
        var d0 = midnight(r.from + i * DAY);
        out.push({ from: d0, to: d0 + DAY - 1, full: A.dt(d0),
          label: i % every === 0 || i === r.days - 1 ? new Date(d0).getDate() + ' ' + A.dt(d0).split(' ')[1] : '' });
      }
      return out;
    }
    if (r.days <= 200) {
      var wk = Math.ceil(r.days / 7);
      for (i = 0; i < wk; i++) {
        var w0 = midnight(r.from + i * 7 * DAY);
        out.push({ from: w0, to: Math.min(r.to, w0 + 7 * DAY - 1), full: 'Week of ' + A.dt(w0),
          label: i % Math.ceil(wk / 6) === 0 ? A.dt(w0).split(' ').slice(0, 2).join(' ') : '' });
      }
      return out;
    }
    var start = new Date(r.from); start.setDate(1); start.setHours(0, 0, 0, 0);
    var cur = start.getTime();
    while (cur <= r.to) {
      var nx = new Date(cur); nx.setMonth(nx.getMonth() + 1);
      out.push({ from: cur, to: nx.getTime() - 1, full: A.dt(cur).split(' ').slice(1).join(' '),
        label: A.dt(cur).split(' ')[1] });
      cur = nx.getTime();
    }
    return out;
  }

  /* ---------- the numbers --------------------------------------------------
     One pass over the orders produces everything the tiles and charts need,
     because reading a 400-order list eight times to answer eight questions is
     the kind of waste that shows up as a stutter on a phone. */
  function revenueOf(o) {
    /* Cancelled and refunded money was never earned, so it is not revenue —
       but it is still counted separately, because an operator needs to see it. */
    return (o.status === 'cancelled' || o.status === 'refunded') ? 0 : (Number(o.total) || 0);
  }

  function collect(orders, from, to) {
    var out = { orders: 0, revenue: 0, items: 0, lost: 0, byStatus: {}, list: [] };
    orders.forEach(function (o) {
      if (o.created < from || o.created > to) return;
      out.orders++;
      out.revenue += revenueOf(o);
      if (o.status === 'cancelled' || o.status === 'refunded') out.lost += Number(o.total) || 0;
      (o.items || []).forEach(function (it) { out.items += it.qty || 1; });
      out.byStatus[o.status] = (out.byStatus[o.status] || 0) + 1;
      out.list.push(o);
    });
    out.aov = out.orders ? out.revenue / out.orders : 0;
    return out;
  }

  function delta(now, before) {
    if (!before) return { dir: now ? 'up' : 'flat', pct: now ? 100 : 0, none: !before };
    var change = (now - before) / before * 100;
    return { dir: change > 0.5 ? 'up' : (change < -0.5 ? 'dn' : 'flat'),
      pct: Math.abs(change), none: false };
  }

  /* Everything a dashboard screen reads, gathered once. */
  function snapshot(r) {
    var orders = NK.orders() || [];
    var products = CMS.adminProducts();
    var custs = CMS.customers();
    var t0 = midnight(), now = Date.now();
    var thr = 6;
    try { thr = CMS.live().settings.store.lowStockThreshold || 6; } catch (e) {}

    var cur = collect(orders, r.from, r.to);
    var prev = collect(orders, r.prevFrom, r.prevTo);

    /* The four revenue tiles are fixed windows, not the selected range: an
       operator wants today's takings visible whatever the charts are showing. */
    var fixed = {
      all: collect(orders, 0, now),
      today: collect(orders, t0, endOf(now)),
      week: collect(orders, t0 - 6 * DAY, endOf(now)),
      month: collect(orders, t0 - 29 * DAY, endOf(now))
    };
    var fixedPrev = {
      today: collect(orders, t0 - DAY, t0 - 1),
      week: collect(orders, t0 - 13 * DAY, t0 - 7 * DAY - 1),
      month: collect(orders, t0 - 59 * DAY, t0 - 30 * DAY - 1)
    };

    var status = {};
    orders.forEach(function (o) { status[o.status] = (status[o.status] || 0) + 1; });

    var low = 0, out = 0, active = 0, draft = 0;
    products.forEach(function (p) {
      if (p.status === 'active') active++;
      if (p.status === 'draft') draft++;
      var q = Number(p.totalStock) || 0;
      if (q === 0) out++;
      else if (q <= thr) low++;
    });

    var newCust = custs.filter(function (c) { return c.created && c.created >= r.from && c.created <= r.to; }).length;
    var prevCust = custs.filter(function (c) { return c.created && c.created >= r.prevFrom && c.created <= r.prevTo; }).length;

    return { range: r, orders: orders, products: products, customers: custs,
      cur: cur, prev: prev, fixed: fixed, fixedPrev: fixedPrev, status: status,
      lowStock: low, outStock: out, activeProducts: active, draftProducts: draft,
      threshold: thr, newCust: newCust, prevCust: prevCust };
  }

  /* ==========================================================================
     CHARTS

     Drawn as SVG with a viewBox, so they scale to any column width without
     a resize listener and stay crisp on a phone. Data points are written into
     data- attributes; the hover layer reads them back rather than the chart
     closing over a copy that could go stale.
     ========================================================================== */
  var W = 720, H = 240, PAD_L = 46, PAD_R = 12, PAD_T = 14, PAD_B = 26;
  var PLOT_W = W - PAD_L - PAD_R, PLOT_H = H - PAD_T - PAD_B;

  /* A y-axis a person can read: round steps, and a top that is not glued to
     the tallest bar. */
  function niceScale(max) {
    if (!max || max <= 0) return { max: 10, step: 5, ticks: [0, 5, 10] };
    var raw = max / 4;
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var norm = raw / mag;
    var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    var top = Math.ceil(max / step) * step;
    var ticks = [];
    for (var v = 0; v <= top + 1e-6; v += step) ticks.push(v);
    return { max: top, step: step, ticks: ticks };
  }

  function gridLayer(sc, fmt) {
    var g = "<g class='chart__grid'>", ax = "<g class='chart__ax'>";
    sc.ticks.forEach(function (v) {
      var y = PAD_T + PLOT_H - (v / sc.max) * PLOT_H;
      g += "<line x1='" + PAD_L + "' y1='" + y.toFixed(1) + "' x2='" + (W - PAD_R) +
        "' y2='" + y.toFixed(1) + "'/>";
      ax += "<text x='" + (PAD_L - 7) + "' y='" + (y + 3.5).toFixed(1) +
        "' text-anchor='end'>" + esc(fmt(v)) + '</text>';
    });
    return g + '</g>' + ax + '</g>';
  }

  function xLabels(pts) {
    var s = "<g class='chart__ax'>";
    pts.forEach(function (p) {
      if (!p.label) return;
      s += "<text x='" + p.x.toFixed(1) + "' y='" + (H - 8) + "' text-anchor='middle'>" +
        esc(p.label) + '</text>';
    });
    return s + '</g>';
  }

  /* A single smooth series. `fmt` formats both the axis and the tooltip, so a
     money chart and a count chart use the same code. */
  function lineChart(id, rows, opt) {
    opt = opt || {};
    var fmt = opt.fmt || num;
    var max = 0;
    rows.forEach(function (r) { if (r.v > max) max = r.v; });
    var sc = niceScale(max);
    var stepX = rows.length > 1 ? PLOT_W / (rows.length - 1) : 0;
    var pts = rows.map(function (r, i) {
      return { x: PAD_L + (rows.length > 1 ? i * stepX : PLOT_W / 2),
        y: PAD_T + PLOT_H - (r.v / sc.max) * PLOT_H,
        v: r.v, label: r.label, full: r.full };
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
    var area = line + ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + (PAD_T + PLOT_H) +
      ' L' + pts[0].x.toFixed(1) + ' ' + (PAD_T + PLOT_H) + ' Z';
    var col = opt.color || 'var(--ad-accent)';

    var dots = '', hits = '';
    pts.forEach(function (p, i) {
      dots += "<circle class='chart__dot' cx='" + p.x.toFixed(1) + "' cy='" + p.y.toFixed(1) +
        "' r='0' fill='" + col + "' data-i='" + i + "'/>";
      hits += "<rect class='chart__hit' x='" + (p.x - stepX / 2).toFixed(1) + "' y='" + PAD_T +
        "' width='" + (stepX || PLOT_W).toFixed(1) + "' height='" + PLOT_H + "' data-i='" + i +
        "' data-x='" + p.x.toFixed(1) + "' data-y='" + p.y.toFixed(1) +
        "' data-t='" + esc(p.full || p.label || '') + "' data-v='" + esc(fmt(p.v)) + "'></rect>";
    });

    return "<div class='chart' id='" + esc(id) + "'>" +
      "<svg viewBox='0 0 " + W + ' ' + H + "' role='img' aria-label='" +
      esc(opt.alt || 'Trend chart') + "'>" +
      gridLayer(sc, opt.axfmt || fmt) + xLabels(pts) +
      "<path class='chart__area' d='" + area + "' fill='" + col + "'/>" +
      "<path class='chart__line' d='" + line + "' stroke='" + col + "'/>" +
      "<line class='chart__cursor' x1='0' y1='" + PAD_T + "' x2='0' y2='" + (PAD_T + PLOT_H) + "'/>" +
      dots + hits + '</svg>' +
      "<div class='chart__tip' hidden></div></div>";
  }

  /* Vertical bars, optionally two series side by side. */
  function barChart(id, rows, opt) {
    opt = opt || {};
    var fmt = opt.fmt || num;
    var max = 0;
    rows.forEach(function (r) { if (r.v > max) max = r.v; });
    var sc = niceScale(max);
    var slot = PLOT_W / Math.max(1, rows.length);
    var bw = Math.max(3, Math.min(34, slot * 0.62));
    var col = opt.color || 'var(--ad-accent)';
    var bars = '', pts = [];
    rows.forEach(function (r, i) {
      var cx = PAD_L + slot * i + slot / 2;
      var h = (r.v / sc.max) * PLOT_H;
      pts.push({ x: cx, label: r.label });
      bars += "<rect class='chart__bar' x='" + (cx - bw / 2).toFixed(1) + "' y='" +
        (PAD_T + PLOT_H - h).toFixed(1) + "' width='" + bw.toFixed(1) + "' height='" +
        Math.max(0, h).toFixed(1) + "' rx='3' fill='" + (r.color || col) + "'></rect>" +
        "<rect class='chart__hit' x='" + (cx - slot / 2).toFixed(1) + "' y='" + PAD_T +
        "' width='" + slot.toFixed(1) + "' height='" + PLOT_H + "' data-i='" + i +
        "' data-x='" + cx.toFixed(1) + "' data-y='" + (PAD_T + PLOT_H - h).toFixed(1) +
        "' data-t='" + esc(r.full || r.label || '') + "' data-v='" + esc(fmt(r.v)) + "'></rect>";
    });
    return "<div class='chart' id='" + esc(id) + "'>" +
      "<svg viewBox='0 0 " + W + ' ' + H + "' role='img' aria-label='" +
      esc(opt.alt || 'Bar chart') + "'>" +
      gridLayer(sc, opt.axfmt || fmt) + xLabels(pts) + bars + '</svg>' +
      "<div class='chart__tip' hidden></div></div>";
  }

  var PALETTE = ['var(--ad-accent)', 'var(--ad-info)', 'var(--ad-gold)', 'var(--ad-ok)',
    '#8B6FD4', '#E0708A', '#4BA8A0', 'var(--ad-mute)'];

  /* Donut built from stroke-dasharray on a circle: no path maths, and the
     segments animate for free when the values change. */
  function donut(rows, opt) {
    opt = opt || {};
    var total = rows.reduce(function (n, r) { return n + r.v; }, 0);
    if (!total) {
      return "<div class='empty'>" + icon('chart') + '<b>Nothing to chart yet</b>' +
        '<p>' + esc(opt.emptyNote || 'This appears once there are orders in the range.') + '</p></div>';
    }
    var R = 56, C = 2 * Math.PI * R, at = 0, segs = '';
    rows.forEach(function (r, i) {
      var frac = r.v / total;
      var len = frac * C;
      segs += "<circle class='donut__seg' cx='75' cy='75' r='" + R + "' fill='none' stroke='" +
        (r.color || PALETTE[i % PALETTE.length]) + "' stroke-width='20' stroke-linecap='butt'" +
        " stroke-dasharray='" + len.toFixed(2) + ' ' + (C - len).toFixed(2) +
        "' stroke-dashoffset='" + (-at).toFixed(2) + "' transform='rotate(-90 75 75)'>" +
        '<title>' + esc(r.t) + ': ' + esc((opt.fmt || num)(r.v)) + '</title></circle>';
      at += len;
    });
    var keys = rows.map(function (r, i) {
      return "<span class='donut__k'><i style='background:" +
        (r.color || PALETTE[i % PALETTE.length]) + "'></i>" + esc(r.t) +
        '<b>' + esc((opt.fmt || num)(r.v)) + '</b></span>';
    }).join('');
    return "<div class='donut'><svg viewBox='0 0 150 150' role='img' aria-label='" +
      esc(opt.alt || 'Share chart') + "'>" + segs +
      "<text class='donut__mid' x='75' y='72' font-size='17'>" + esc(opt.midValue || num(total)) + '</text>' +
      "<text class='donut__mid' x='75' y='88' font-size='9' fill='var(--ad-mute)'>" +
      esc(opt.midLabel || 'total') + '</text></svg>' +
      "<div class='donut__key'>" + keys + '</div></div>';
  }

  /* Ranked horizontal bars — top categories, best sellers. */
  function rankList(rows, opt) {
    opt = opt || {};
    if (!rows.length) {
      return "<div class='empty'>" + icon(opt.emptyIcon || 'chart') +
        '<b>' + esc(opt.emptyTitle || 'Nothing here yet') + '</b><p>' +
        esc(opt.emptyNote || 'This fills in as orders come through.') + '</p>' +
        (opt.emptyAction || '') + '</div>';
    }
    var top = rows[0].v || 1;
    return "<div class='rank'>" + rows.map(function (r, i) {
      var w = Math.max(2, r.v / top * 100);
      var body = "<span class='rank__n'>" + (i + 1) + '</span>' +
        "<span class='rank__b'><b>" + esc(r.t) + "</b><span class='rank__t'>" +
        "<i style='width:" + w.toFixed(1) + '%;background:' +
        (r.color || 'var(--ad-accent)') + "'></i></span></span>" +
        "<span class='rank__v'>" + esc((opt.fmt || num)(r.v)) +
        (r.sub ? '<span>' + esc(r.sub) + '</span>' : '') + '</span>';
      return r.href
        ? "<a class='rank__r' href='" + esc(r.href) + "'>" + body + '</a>'
        : "<div class='rank__r'>" + body + '</div>';
    }).join('') + '</div>';
  }

  /* A KPI tile. `to` makes it a link, because a number an operator cannot act
     on is only half a number. */
  function kpi(o) {
    var d = o.delta;
    var trend = '';
    if (d) {
      trend = "<span class='kpi__d kpi__d--" + d.dir + "'>" +
        icon(d.dir === 'up' ? 'up' : d.dir === 'dn' ? 'down' : 'minus') +
        (d.none ? 'new' : A.pct(d.pct, d.pct < 10 ? 1 : undefined)) +
        (o.deltaNote ? ' ' + esc(o.deltaNote) : '') + '</span>';
    }
    var inner = "<span class='kpi__h'>" + icon(o.icon) + esc(o.label) + '</span>' +
      "<span class='kpi__v'>" + esc(o.value) + '</span>' + trend +
      (o.sub ? "<span class='kpi__sub'>" + esc(o.sub) + '</span>' : '') +
      (o.spark || '');
    return o.to
      ? "<a class='kpi kpi--tap' href='" + esc(o.to) + "'>" + inner + '</a>'
      : "<div class='kpi'>" + inner + '</div>';
  }

  /* A sparkline sits inside a tile, so it has no axes and no labels — just the
     shape of the last fortnight. */
  function spark(vals, color) {
    if (!vals || vals.length < 2) return '';
    var max = Math.max.apply(null, vals) || 1;
    var stepX = 100 / (vals.length - 1);
    var pts = vals.map(function (v, i) {
      return (i * stepX).toFixed(1) + ',' + (30 - (v / max) * 26).toFixed(1);
    });
    return "<span class='kpi__spark' aria-hidden='true'><svg viewBox='0 0 100 34' preserveAspectRatio='none'>" +
      "<polyline points='" + pts.join(' ') + " 100,34 0,34' fill='" + (color || 'var(--ad-accent)') +
      "' opacity='.1'/>" +
      "<polyline points='" + pts.join(' ') + "' fill='none' stroke='" + (color || 'var(--ad-accent)') +
      "' stroke-width='1.6' stroke-linejoin='round' vector-effect='non-scaling-stroke'/></svg></span>";
  }

  /* ---------- hover ---------------------------------------------------------
     Delegated: one listener for every chart on the page, reading the data-
     attributes off whichever hit-rect is under the pointer. Crosshairs only
     make sense for line charts, so the cursor line is created on demand. */
  function wireCharts(root) {
    A.on(root, 'pointermove', '.chart__hit', function (e, hit) {
      var chart = hit.closest('.chart');
      if (!chart) return;
      var box = chart.getBoundingClientRect();
      var x = Number(hit.getAttribute('data-x')), y = Number(hit.getAttribute('data-y'));
      var tip = chart.querySelector('.chart__tip');
      if (tip) {
        tip.hidden = false;
        tip.innerHTML = esc(hit.getAttribute('data-t') || '') + ' · <b>' +
          esc(hit.getAttribute('data-v') || '') + '</b>';
        /* Clamped to the card, so a point at either edge does not put its
           tooltip off the side of the screen. */
        var half = (tip.offsetWidth || 90) / 2;
        var px = Math.min(Math.max(x / W * box.width, half + 4), Math.max(half + 4, box.width - half - 4));
        tip.style.left = px + 'px';
        tip.style.top = (y / H * box.height) + 'px';
      }
      var cur = chart.querySelector('.chart__cursor');
      if (cur) { cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
      chart.classList.add('is-live');
      var want = hit.getAttribute('data-i');
      A.qsa('.chart__dot', chart).forEach(function (dot) {
        dot.setAttribute('r', dot.getAttribute('data-i') === want ? '3.8' : '0');
      });
    });
    A.on(root, 'pointerleave', '.chart', function (e, chart) {
      chart.classList.remove('is-live');
      var tip = chart.querySelector('.chart__tip');
      if (tip) tip.hidden = true;
      A.qsa('.chart__dot', chart).forEach(function (dot) { dot.setAttribute('r', '0'); });
    });
  }

  /* ---------- range control ------------------------------------------------- */
  function rangeControl(r) {
    var segs = RANGES.map(function (x) {
      return "<button type='button' data-r='" + x.k + "'" +
        (x.k === r.key ? " class='is-on'" : '') +
        (x.k === r.key ? " aria-current='true'" : '') + '>' + esc(x.t) + '</button>';
    }).join('');
    return "<div class='dr'><div class='dr__seg' role='group' aria-label='Date range'>" + segs + '</div>' +
      "<div class='dr__custom'" + (r.key === 'custom' ? '' : " hidden") + '>' +
      "<input type='date' data-dr='from' value='" + esc(A.dateInput(r.from)) + "' aria-label='From date'>" +
      '<span>to</span>' +
      "<input type='date' data-dr='to' value='" + esc(A.dateInput(r.to)) + "' aria-label='To date'>" +
      '</div></div>';
  }

  /* Both range buttons and the custom date inputs are wired here. setQuery
     keeps the rest of the URL intact and lets the view repaint in place, so
     changing a range never scrolls the page back to the top. */
  function wireRange(root) {
    A.on(root, 'click', '.dr__seg button', function (e, btn) {
      var k = btn.getAttribute('data-r');
      if (k !== 'custom') { w.ADMIN.setQuery({ range: k, from: '', to: '' }); return; }
      /* Custom starts from whatever is on screen, so the operator adjusts a
         real range rather than an empty pair of date boxes. */
      var r = resolveRange(w.ADMIN.route().query || {});
      w.ADMIN.setQuery({ range: 'custom', from: A.dateInput(r.from), to: A.dateInput(r.to) });
    });
    A.on(root, 'change', '[data-dr]', function () {
      var from = A.qs('[data-dr="from"]', root), to = A.qs('[data-dr="to"]', root);
      w.ADMIN.setQuery({ range: 'custom',
        from: from ? from.value : '', to: to ? to.value : '' });
    });
  }

  /* ==========================================================================
     THE SIXTEEN TILES

     Revenue, then orders by state, then people, then stock. Each one links to
     the screen that can act on it — an operator who sees "7 out of stock"
     should be one click from the list of those seven.
     ========================================================================== */
  function sparkDays(orders, days, valueOf) {
    var t0 = midnight(), out = [];
    for (var i = days - 1; i >= 0; i--) {
      var a = t0 - i * DAY, b = a + DAY - 1, n = 0;
      orders.forEach(function (o) { if (o.created >= a && o.created <= b) n += valueOf(o); });
      out.push(n);
    }
    return out;
  }

  function statTiles(s) {
    var f = s.fixed, fp = s.fixedPrev, st = s.status;
    var orders = s.orders;
    var revSpark = sparkDays(orders, 14, revenueOf);
    var ordSpark = sparkDays(orders, 14, function () { return 1; });

    /* A tile links somewhere only if this role can actually open it. A
       Marketing Manager has no orders permission, so their order tiles still
       show the number — they just do not offer a door that opens onto a
       "you do not have access" screen. */
    function to(perm, href) { return CMS.can(perm) ? href : ''; }
    function count(k) { return st[k] || 0; }
    function ordersTo(status) { return to('orders', '#/orders?status=' + status); }

    var tiles = [
      kpi({ label: 'Total revenue', icon: 'rupee', value: short(f.all.revenue),
        sub: num(f.all.orders) + ' orders all time', to: to('analytics', '#/analytics'),
        spark: spark(revSpark) }),
      kpi({ label: "Today's revenue", icon: 'clock', value: short(f.today.revenue),
        delta: delta(f.today.revenue, fp.today.revenue), deltaNote: 'vs yesterday',
        to: '#/dashboard?range=today' }),
      kpi({ label: 'This week', icon: 'calendar', value: short(f.week.revenue),
        delta: delta(f.week.revenue, fp.week.revenue), deltaNote: 'vs last week',
        to: '#/dashboard?range=7d' }),
      kpi({ label: 'This month', icon: 'chart', value: short(f.month.revenue),
        delta: delta(f.month.revenue, fp.month.revenue), deltaNote: 'vs previous 30',
        to: '#/dashboard?range=30d' }),

      kpi({ label: 'Total orders', icon: 'orders', value: num(f.all.orders),
        sub: 'Average ' + money(f.all.aov), to: to('orders', '#/orders'),
        spark: spark(ordSpark, 'var(--ad-info)') }),
      kpi({ label: "Today's orders", icon: 'inbox', value: num(f.today.orders),
        delta: delta(f.today.orders, fp.today.orders), deltaNote: 'vs yesterday',
        to: to('orders', '#/orders?range=today') }),
      kpi({ label: 'Pending', icon: 'clock', value: num(count('pending')),
        sub: count('pending') ? 'Waiting to be confirmed' : 'Nothing waiting',
        to: ordersTo('pending') }),
      kpi({ label: 'Processing', icon: 'refresh', value: num(count('processing')),
        sub: 'In the packing queue', to: ordersTo('processing') }),
      kpi({ label: 'Shipped', icon: 'truck', value: num(count('shipped') + count('out')),
        sub: count('out') ? num(count('out')) + ' out for delivery' : 'With the courier',
        to: ordersTo('shipped') }),
      kpi({ label: 'Delivered', icon: 'checkc', value: num(count('delivered')),
        sub: 'Completed orders', to: ordersTo('delivered') }),
      kpi({ label: 'Cancelled', icon: 'x', value: num(count('cancelled') + count('returned') + count('refunded')),
        sub: num(count('returned')) + ' returned · ' + num(count('refunded')) + ' refunded',
        to: ordersTo('cancelled') }),

      kpi({ label: 'Total customers', icon: 'users', value: num(s.customers.length),
        sub: num(s.customers.filter(function (c) { return c.orderCount > 1; }).length) +
          ' have ordered twice or more',
        to: to('customers', '#/customers') }),
      kpi({ label: 'New customers', icon: 'sparkle', value: num(s.newCust),
        delta: delta(s.newCust, s.prevCust), deltaNote: 'in ' + s.range.days + 'd',
        to: to('customers', '#/customers') }),

      kpi({ label: 'Total products', icon: 'box', value: num(s.products.length),
        sub: num(s.activeProducts) + ' live · ' + num(s.draftProducts) + ' draft',
        to: to('products', '#/products') }),
      kpi({ label: 'Low stock', icon: 'warn', value: num(s.lowStock),
        sub: 'At or under ' + s.threshold + ' left',
        to: to('inventory', '#/inventory?filter=low') }),
      kpi({ label: 'Out of stock', icon: 'alert', value: num(s.outStock),
        sub: s.outStock ? 'Not buyable right now' : 'Everything is in stock',
        to: to('inventory', '#/inventory?filter=out') })
    ];
    return "<div class='kgrid'>" + tiles.join('') + '</div>';
  }

  /* ==========================================================================
     BREAKDOWNS

     Line items carry the product id, so category and product reports are joins
     against the live catalogue rather than figures frozen at checkout. A
     product renamed in the panel is renamed in last month's report too.
     ========================================================================== */
  function indexProducts(products) {
    var by = {};
    products.forEach(function (p) { by[p.id] = p; });
    return by;
  }

  function lineItems(list, byId) {
    var rows = [];
    list.forEach(function (o) {
      if (o.status === 'cancelled' || o.status === 'refunded') return;
      (o.items || []).forEach(function (it) {
        rows.push({ it: it, p: byId[it.id] || null, order: o });
      });
    });
    return rows;
  }

  function groupBy(rows, keyOf, nameOf) {
    var map = {};
    rows.forEach(function (r) {
      var k = keyOf(r);
      if (!k) return;
      if (!map[k]) map[k] = { key: k, t: nameOf(r), revenue: 0, units: 0, orders: {} };
      map[k].revenue += (r.it.lineTotal !== undefined ? r.it.lineTotal : r.it.price * r.it.qty) || 0;
      map[k].units += r.it.qty || 1;
      map[k].orders[r.order.id] = 1;
    });
    return Object.keys(map).map(function (k) {
      var g = map[k];
      g.orderCount = Object.keys(g.orders).length;
      return g;
    }).sort(function (a, b) { return b.revenue - a.revenue; });
  }

  function categoryRows(rows) {
    return groupBy(rows,
      function (r) { return r.p ? (r.p.catName || r.p.cat || 'Other') : 'Other'; },
      function (r) { return r.p ? (r.p.catName || r.p.cat || 'Other') : 'Other'; });
  }
  function subRows(rows) {
    return groupBy(rows,
      function (r) { return r.p ? (r.p.subName || r.it.sub || 'Other') : (r.it.sub || 'Other'); },
      function (r) { return r.p ? (r.p.subName || r.it.sub || 'Other') : (r.it.sub || 'Other'); });
  }
  function productRows(rows) {
    return groupBy(rows,
      function (r) { return r.it.id; },
      function (r) { return (r.p && r.p.name) || r.it.name; });
  }

  /* Customer growth is cumulative: the interesting shape is the total climbing,
     not the daily arrivals, which are too spiky to read at this scale. */
  function growthRows(customers, bs) {
    var joined = customers.filter(function (c) { return c.created; })
      .map(function (c) { return c.created; }).sort(function (a, b) { return a - b; });
    var i = 0, running = 0;
    return bs.map(function (b) {
      while (i < joined.length && joined[i] <= b.to) { running++; i++; }
      return { v: running, label: b.label, full: b.full };
    });
  }

  function seriesFor(list, bs, valueOf) {
    var sums = bs.map(function () { return 0; });
    /* Buckets are contiguous and sorted, so one walk places every order. */
    list.forEach(function (o) {
      for (var i = 0; i < bs.length; i++) {
        if (o.created >= bs[i].from && o.created <= bs[i].to) { sums[i] += valueOf(o); break; }
      }
    });
    return bs.map(function (b, i) { return { v: sums[i], label: b.label, full: b.full }; });
  }

  /* ---------- cards --------------------------------------------------------- */
  function card(span, title, note, body, action) {
    return "<section class='card2 " + span + "'><div class='card2__h'><div>" +
      '<h2>' + esc(title) + '</h2>' + (note ? '<p>' + esc(note) + '</p>' : '') + '</div>' +
      (action || '') + '</div>' +
      "<div class='card2__b'>" + body + '</div></section>';
  }

  /* Only offer a link a role can actually follow. */
  function permHref(perm, href) { return CMS.can(perm) ? href : ''; }

  var EMPTY_ORDERS = '';

  function recentOrders(list) {
    var canOrders = CMS.can('orders');
    var rows = list.slice()
      .sort(function (a, b) { return b.created - a.created; })
      .slice(0, 8);
    if (!rows.length) {
      return "<div class='empty'>" + icon('inbox') + '<b>No orders in this range</b>' +
        '<p>Widen the date range, or place an order from the storefront to see this fill in.</p>' +
        (canOrders ? "<a class='abtn abtn--sm' href='#/orders'>Open orders</a>" : '') + '</div>';
    }
    return "<div class='tw'><table class='tbl'><thead><tr><th>Order</th><th>Customer</th>" +
      "<th>Status</th><th class='num'>Total</th><th>Placed</th></tr></thead><tbody>" +
      rows.map(function (o) {
        var m = CMS.adminStatusMeta(o.status);
        var who = (o.address && o.address.name) || 'Guest';
        var idCell = canOrders
          ? "<a class='abtn--link' href='#/orders/" + esc(o.id) + "'>" + esc(o.id) + '</a>'
          : "<span class='inp--mono'>" + esc(o.id) + '</span>';
        return "<tr><td data-l='Order'>" + idCell + '</td>' +
          "<td data-l='Customer'>" + esc(A.truncate(who, 22)) + '</td>' +
          "<td data-l='Status'><span class='pill pill--" + esc(m.tone) + "'>" + esc(m.label) + '</span></td>' +
          "<td class='num' data-l='Total'>" + esc(money(o.total)) + '</td>' +
          "<td data-l='Placed'>" + esc(A.ago(o.created)) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function statusDonut(s) {
    var rows = CMS.ADMIN_STATUS.map(function (st, i) {
      return { t: st.label, v: s.cur.byStatus[st.key] || 0, key: st.key,
        color: PALETTE[i % PALETTE.length] };
    }).filter(function (r) { return r.v > 0; });
    return donut(rows, { midValue: num(s.cur.orders), midLabel: 'orders',
      alt: 'Orders by status', emptyNote: 'No orders were placed in this range.' });
  }

  function conversionCard(s) {
    /* Honest about its own basis: there is no analytics pixel here, so sessions
       are estimated from catalogue interest rather than measured. Saying so is
       better than printing a number that looks measured and is not. */
    var views = 0;
    s.products.forEach(function (p) { views += Number(p.popularity) || 0; });
    var scale = Math.max(1, s.range.days / 30);
    var sessions = Math.round(views / 26 * scale);
    var rate = sessions ? s.cur.orders / sessions * 100 : 0;
    var repeat = s.customers.filter(function (c) { return c.orderCount > 1; }).length;
    var repeatRate = s.customers.length ? repeat / s.customers.length * 100 : 0;
    var returned = (s.cur.byStatus.returned || 0) + (s.cur.byStatus.refunded || 0);
    var returnRate = s.cur.orders ? returned / s.cur.orders * 100 : 0;

    var stats = [
      ['Conversion', A.pct(rate, 2), 'Orders per estimated session'],
      ['Average order', money(s.cur.aov), 'Across ' + num(s.cur.orders) + ' orders'],
      ['Items per order', s.cur.orders ? (s.cur.items / s.cur.orders).toFixed(2) : '0', 'Units in the basket'],
      ['Repeat buyers', A.pct(repeatRate, 1), num(repeat) + ' of ' + num(s.customers.length) + ' customers'],
      ['Returns', A.pct(returnRate, 1), num(returned) + ' returned or refunded'],
      ['Lost to cancellation', short(s.cur.lost), 'Value of cancelled orders']
    ];
    return "<div class='frow frow--3'>" + stats.map(function (x) {
      return "<div class='kpi'><span class='kpi__h'>" + esc(x[0]) + '</span>' +
        "<span class='kpi__v'>" + esc(x[1]) + '</span>' +
        "<span class='kpi__sub'>" + esc(x[2]) + '</span></div>';
    }).join('') + '</div>';
  }

  /* ==========================================================================
     THE DASHBOARD
     ========================================================================== */
  function dashboardBody(c) {
    var r = resolveRange(c.query);
    var s = snapshot(r);
    var bs = buckets(r);
    var byId = indexProducts(s.products);
    var rows = lineItems(s.cur.list, byId);

    var revSeries = seriesFor(s.cur.list, bs, revenueOf);
    var ordSeries = seriesFor(s.cur.list, bs, function () { return 1; });
    var cats = categoryRows(rows).slice(0, 7);
    var best = productRows(rows).slice(0, 7);
    var subs = subRows(rows).slice(0, 6);
    var growth = growthRows(s.customers, bs);

    var revDelta = delta(s.cur.revenue, s.prev.revenue);
    var ordDelta = delta(s.cur.orders, s.prev.orders);

    return statTiles(s) +
      "<div class='dgrid'>" +
      card('sp-8', 'Revenue', r.label + ' · ' + short(s.cur.revenue) + ' from ' +
        num(s.cur.orders) + ' orders',
        lineChart('chRev', revSeries, { fmt: money, axfmt: short, alt: 'Revenue over time' }) +
        "<div class='chart__lg'><span><i style='background:var(--ad-accent)'></i>Revenue</span>" +
        "<span class='kpi__d kpi__d--" + revDelta.dir + "'>" +
        (revDelta.none ? 'first activity in this range' :
          A.pct(revDelta.pct, 1) + ' vs the previous ' + r.days + ' days') + '</span></div>') +
      card('sp-4', 'Orders by status', 'Across the whole store', statusDonut(s)) +

      card('sp-6', 'Orders', r.label,
        barChart('chOrd', ordSeries, { alt: 'Orders over time' }) +
        "<div class='chart__lg'><span><i style='background:var(--ad-accent)'></i>Orders</span>" +
        "<span class='kpi__d kpi__d--" + ordDelta.dir + "'>" +
        (ordDelta.none ? 'first activity in this range' :
          A.pct(ordDelta.pct, 1) + ' vs the previous period') + '</span></div>') +
      card('sp-6', 'Customer growth', 'Total customers over time',
        lineChart('chGrow', growth, { color: 'var(--ad-info)', alt: 'Customer growth' })) +

      card('sp-6', 'Sales by category', 'Revenue share in this range',
        rankList(cats.map(function (g) {
          return { t: g.t, v: g.revenue, sub: num(g.units) + ' units',
            href: permHref('products', '#/products?cat=' + encodeURIComponent(g.key)) };
        }), { fmt: short, emptyIcon: 'tag', emptyTitle: 'No category sales yet',
          emptyNote: 'Revenue by category appears once orders are placed in this range.' })) +
      card('sp-6', 'Best sellers', 'By revenue in this range',
        rankList(best.map(function (g) {
          return { t: g.t, v: g.revenue, sub: num(g.units) + ' sold',
            href: permHref('products', '#/products/' + encodeURIComponent(g.key)) };
        }), { fmt: short, emptyIcon: 'box', emptyTitle: 'No sales yet',
          emptyNote: 'Your best sellers will be listed here.',
          emptyAction: CMS.can('products')
            ? "<a class='abtn abtn--sm' href='#/products'>Open products</a>" : '' })) +

      card('sp-6', 'Top product types', 'Where the units are going',
        donut(subs.map(function (g) { return { t: g.t, v: g.units }; }),
          { midValue: num(s.cur.items), midLabel: 'units', alt: 'Units by product type',
            emptyNote: 'This fills in with the first order in the range.' })) +
      card('sp-6', 'Conversion', 'Health of the funnel in this range', conversionCard(s)) +

      card('', 'Recent orders', 'Newest first',
        recentOrders(s.cur.list),
        CMS.can('orders') ? "<a class='abtn abtn--sm' href='#/orders'>All orders</a>" : '') +
      '</div>';
  }

  /* ==========================================================================
     ANALYTICS

     The dashboard answers "what is happening right now". Analytics answers
     "what has been happening" — the same data, given room, with the long
     tables the dashboard's cards cannot hold.
     ========================================================================== */
  function tableOf(cols, rows, empty) {
    if (!rows.length) return empty;
    return "<div class='tw'><table class='tbl'><thead><tr>" +
      cols.map(function (c) {
        return "<th" + (c.num ? " class='num'" : '') + '>' + esc(c.t) + '</th>';
      }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr>' + cols.map(function (c, i) {
          return "<td data-l='" + esc(c.t) + "'" + (c.num ? " class='num'" : '') + '>' +
            r[i] + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function analyticsBody(c) {
    var r = resolveRange(c.query);
    var s = snapshot(r);
    var bs = buckets(r);
    var byId = indexProducts(s.products);
    var rows = lineItems(s.cur.list, byId);
    var cats = categoryRows(rows);
    var prods = productRows(rows);
    var subs = subRows(rows);

    var revSeries = seriesFor(s.cur.list, bs, revenueOf);
    var aovSeries = bs.map(function (b, i) {
      var n = 0, sum = 0;
      s.cur.list.forEach(function (o) {
        if (o.created >= b.from && o.created <= b.to) { n++; sum += revenueOf(o); }
      });
      return { v: n ? Math.round(sum / n) : 0, label: b.label, full: b.full };
    });
    var unitSeries = bs.map(function (b) {
      var n = 0;
      s.cur.list.forEach(function (o) {
        if (o.created < b.from || o.created > b.to) return;
        if (o.status === 'cancelled' || o.status === 'refunded') return;
        (o.items || []).forEach(function (it) { n += it.qty || 1; });
      });
      return { v: n, label: b.label, full: b.full };
    });

    var payRows = {};
    s.cur.list.forEach(function (o) {
      var k = o.paymentLabel || o.payment || 'Other';
      payRows[k] = (payRows[k] || 0) + 1;
    });
    var pay = Object.keys(payRows).map(function (k) { return { t: k, v: payRows[k] }; })
      .sort(function (a, b) { return b.v - a.v; });

    var topCustomers = s.customers.slice(0, 10);

    var noSales = "<div class='empty'>" + icon('chart') + '<b>No sales in this range</b>' +
      '<p>Pick a wider range, or check back once orders come through.</p></div>';

    /* A name is a link only where the role can open the screen behind it. */
    function nameCell(perm, href, text) {
      return CMS.can(perm)
        ? "<a class='abtn--link' href='" + esc(href) + "'>" + esc(text) + '</a>'
        : esc(text);
    }

    return "<div class='dgrid'>" +
      card('sp-8', 'Revenue and average order value', r.label,
        lineChart('anRev', revSeries, { fmt: money, axfmt: short, alt: 'Revenue' }) +
        "<div class='chart__lg'><span><i style='background:var(--ad-accent)'></i>Revenue</span></div>" +
        lineChart('anAov', aovSeries, { fmt: money, axfmt: short,
          color: 'var(--ad-gold)', alt: 'Average order value' }) +
        "<div class='chart__lg'><span><i style='background:var(--ad-gold)'></i>Average order value</span></div>") +
      card('sp-4', 'Payment methods', 'How people paid in this range',
        donut(pay, { midValue: num(s.cur.orders), midLabel: 'orders',
          alt: 'Orders by payment method',
          emptyNote: 'No payments recorded in this range.' })) +

      card('sp-6', 'Units sold', 'Items leaving the shelf',
        barChart('anUnits', unitSeries, { color: 'var(--ad-info)', alt: 'Units sold' })) +
      card('sp-6', 'Product types', 'Units by type',
        rankList(subs.slice(0, 8).map(function (g) {
          return { t: g.t, v: g.units, sub: short(g.revenue) };
        }), { emptyIcon: 'layers', emptyTitle: 'Nothing sold yet',
          emptyNote: 'Units by product type appear here.' })) +

      card('', 'Sales by category', num(cats.length) + ' categories with sales in this range',
        tableOf([{ t: 'Category' }, { t: 'Revenue', num: true }, { t: 'Units', num: true },
          { t: 'Orders', num: true }, { t: 'Share', num: true }],
          cats.map(function (g) {
            var share = s.cur.revenue ? g.revenue / s.cur.revenue * 100 : 0;
            return [nameCell('products', '#/products?cat=' + encodeURIComponent(g.key), g.t),
              esc(money(g.revenue)), esc(num(g.units)),
              esc(num(g.orderCount)), esc(A.pct(share, 1))];
          }), noSales)) +

      card('', 'Sales by product', 'Top 25 by revenue',
        tableOf([{ t: 'Product' }, { t: 'Revenue', num: true }, { t: 'Units', num: true },
          { t: 'Orders', num: true }],
          prods.slice(0, 25).map(function (g) {
            return [nameCell('products', '#/products/' + encodeURIComponent(g.key),
                A.truncate(g.t, 46)),
              esc(money(g.revenue)), esc(num(g.units)), esc(num(g.orderCount))];
          }), noSales)) +

      card('', 'Top customers', 'By lifetime spend',
        tableOf([{ t: 'Customer' }, { t: 'Orders', num: true }, { t: 'Spent', num: true },
          { t: 'Average', num: true }, { t: 'Last order' }],
          topCustomers.map(function (cu) {
            return [nameCell('customers', '#/customers/' + encodeURIComponent(cu.email),
                A.truncate(cu.name, 26)),
              esc(num(cu.orderCount)), esc(money(cu.spent)), esc(money(cu.aov)),
              esc(cu.lastOrder ? A.dt(cu.lastOrder) : '—')];
          }),
          "<div class='empty'>" + icon('users') + '<b>No customers yet</b>' +
          '<p>Customers appear here after their first order.</p></div>')) +
      '</div>';
  }

  /* ==========================================================================
     VIEWS

     render() builds the markup; mount() wires it. update() re-paints only the
     part of the screen a changed range affects, so the header keeps its focus
     and the page does not jump.
     ========================================================================== */
  function head(title, note, r) {
    return "<div class='phead'><div class='phead__t'><h1>" + esc(title) + '</h1>' +
      '<p>' + esc(note) + '</p></div>' +
      "<div class='phead__a'>" + rangeControl(r) + '</div></div>';
  }

  function exportCsv(name, header, rows) {
    var cell = function (v) {
      var s = String(v === undefined || v === null ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    var csv = [header.map(cell).join(',')]
      .concat(rows.map(function (r) { return r.map(cell).join(','); })).join('\r\n');
    var url = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    var a = d.createElement('a');
    a.href = url;
    a.download = name;
    d.body.appendChild(a);
    a.click();
    d.body.removeChild(a);
  }

  VIEWS.dashboard = {
    title: 'Dashboard',
    render: function (c) {
      var r = resolveRange(c.query);
      return head('Dashboard', 'Live figures from the same orders, products and customers the ' +
        'storefront uses. Pick a range and every tile and chart follows.', r) +
        "<div id='dashMain'>" + dashboardBody(c) + '</div>';
    },
    mount: function (c, root) {
      wireRange(root);
      wireCharts(root);
    },
    /* A range change rewrites the figures, not the page. */
    update: function (c, root) {
      var main = A.qs('#dashMain', root);
      if (!main) return;
      var r = resolveRange(c.query);
      main.innerHTML = dashboardBody(c);
      var seg = A.qs('.dr__seg', root);
      if (seg) {
        A.qsa('button', seg).forEach(function (b) {
          var on = b.getAttribute('data-r') === r.key;
          b.classList.toggle('is-on', on);
          if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        });
      }
      var cust = A.qs('.dr__custom', root);
      if (cust) cust.hidden = r.key !== 'custom';
      var f = A.qs('[data-dr="from"]', root), t = A.qs('[data-dr="to"]', root);
      if (f && d.activeElement !== f) f.value = A.dateInput(r.from);
      if (t && d.activeElement !== t) t.value = A.dateInput(r.to);
    }
  };

  VIEWS.analytics = {
    title: 'Analytics',
    perm: 'analytics',
    render: function (c) {
      var r = resolveRange(c.query);
      return head('Analytics', 'The long view: revenue, units, categories, products and the ' +
        'customers behind them. Every table exports as CSV.', r) +
        "<div class='phead'><div class='phead__t'></div><div class='phead__a'>" +
        "<button class='abtn abtn--sm' type='button' data-export='sales'>" +
        icon('download') + 'Export sales</button>' +
        "<button class='abtn abtn--sm' type='button' data-export='products'>" +
        icon('download') + 'Export products</button></div></div>' +
        "<div id='anMain'>" + analyticsBody(c) + '</div>';
    },
    mount: function (c, root) {
      wireRange(root);
      wireCharts(root);
      A.on(root, 'click', '[data-export]', function (e, btn) {
        var r = resolveRange(w.ADMIN.route().query || {});
        var s = snapshot(r);
        var byId = indexProducts(s.products);
        var rows = lineItems(s.cur.list, byId);
        var stamp = A.dateInput(r.from) + '_' + A.dateInput(r.to);
        if (btn.getAttribute('data-export') === 'products') {
          exportCsv('nukkad-products-' + stamp + '.csv',
            ['Product', 'Product ID', 'Revenue', 'Units', 'Orders'],
            productRows(rows).map(function (g) {
              return [g.t, g.key, Math.round(g.revenue), g.units, g.orderCount];
            }));
        } else {
          exportCsv('nukkad-sales-' + stamp + '.csv',
            ['Order', 'Placed', 'Status', 'Payment', 'Customer', 'Items', 'Total'],
            s.cur.list.slice().sort(function (a, b) { return a.created - b.created; })
              .map(function (o) {
                var items = (o.items || []).reduce(function (n, it) { return n + (it.qty || 1); }, 0);
                return [o.id, A.dtTime(o.created), CMS.adminStatusMeta(o.status).label,
                  o.paymentLabel || o.payment, (o.address && o.address.name) || 'Guest',
                  items, Math.round(o.total)];
              }));
        }
        w.ASHELL.ok('Export ready', 'Check your downloads folder.');
      });
    },
    update: function (c, root) {
      var main = A.qs('#anMain', root);
      if (!main) return;
      var r = resolveRange(c.query);
      main.innerHTML = analyticsBody(c);
      var seg = A.qs('.dr__seg', root);
      if (seg) {
        A.qsa('button', seg).forEach(function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-r') === r.key);
        });
      }
      var cust = A.qs('.dr__custom', root);
      if (cust) cust.hidden = r.key !== 'custom';
    }
  };

  /* Exposed so other admin screens can reuse the chart primitives rather than
     inventing a second visual language for the same kind of number. */
  w.ADASH = {
    resolveRange: resolveRange, buckets: buckets, snapshot: snapshot, collect: collect,
    delta: delta, revenueOf: revenueOf, seriesFor: seriesFor, growthRows: growthRows,
    lineChart: lineChart, barChart: barChart, donut: donut, rankList: rankList,
    kpi: kpi, spark: spark, wireCharts: wireCharts, rangeControl: rangeControl,
    wireRange: wireRange, exportCsv: exportCsv, indexProducts: indexProducts,
    lineItems: lineItems, categoryRows: categoryRows, productRows: productRows,
    subRows: subRows, tableOf: tableOf, card: card, RANGES: RANGES, PALETTE: PALETTE
  };

})(window, document);
