/* ==========================================================================
   NUKKAD ADMIN — UI kit

   The storefront has its own kit in ui.js. This is a separate one rather than
   a shared one on purpose: the admin runs in its own document, with its own
   stylesheet and its own idea of what a button looks like, and coupling the
   two would mean a storefront theme change could deform the back office.

   What is shared is the escaping and formatting logic, which is re-derived
   here from NK where it exists so money and dates read identically on both
   sides of the wall.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var NK = w.NK, CMS = w.NK_CMS;

  /* ---------- selectors, escaping ------------------------------------------ */
  function qs(s, r) { return (r || d).querySelector(s); }
  function qsa(s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); }

  var ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return ENT[c]; });
  }
  /* Attribute values in this file are single-quoted, so the apostrophe is the
     character that must never survive into one. esc() covers it. */
  function attr(s) { return esc(s); }

  /* ---------- delegated events --------------------------------------------
     on(root, 'click', '.sel', fn) — the handler receives the matched element,
     not the click target, so a click on an icon inside a button still resolves
     to the button. A selector that matches nothing produces a dead control,
     which is exactly the failure the audit's hook check looks for. */
  function on(root, evt, sel, fn) {
    if (!root) return function () {};
    var handler = function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var hit = t.closest(sel);
      if (hit && root.contains(hit)) fn(e, hit);
    };
    root.addEventListener(evt, handler);
    return function () { root.removeEventListener(evt, handler); };
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var self = this, args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 220);
    };
  }
  function raf(fn) { (w.requestAnimationFrame || setTimeout)(fn, 16); }

  /* ---------- formatting ---------------------------------------------------
     Money follows the store's configured currency rather than a hard-coded
     rupee, because settings lets the owner change it. */
  function currency() {
    try { return CMS.live().settings.store.currencySymbol || '₹'; } catch (e) { return '₹'; }
  }
  function money(n) {
    n = Math.round(Number(n) || 0);
    var sign = n < 0 ? '-' : '';
    n = Math.abs(n);
    /* Indian grouping: last three digits, then pairs. 12,34,567 not 1,234,567. */
    var s = String(n), out;
    if (s.length > 3) {
      var head = s.slice(0, -3), tail = s.slice(-3);
      out = head.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + tail;
    } else out = s;
    return sign + currency() + out;
  }
  /* Compact form for KPI tiles, where ₹12,48,900 would wrap. */
  function moneyShort(n) {
    n = Math.round(Number(n) || 0);
    var a = Math.abs(n), c = currency();
    if (a >= 10000000) return c + (n / 10000000).toFixed(a >= 100000000 ? 0 : 2) + 'Cr';
    if (a >= 100000) return c + (n / 100000).toFixed(a >= 1000000 ? 1 : 2) + 'L';
    if (a >= 1000) return c + (n / 1000).toFixed(a >= 100000 ? 0 : 1) + 'K';
    return money(n);
  }
  function num(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function pct(n, digits) {
    var v = Number(n) || 0;
    return (digits === undefined ? Math.round(v) : v.toFixed(digits)) + '%';
  }

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dt(ts) {
    var x = new Date(ts);
    if (isNaN(x)) return '—';
    return x.getDate() + ' ' + MON[x.getMonth()] + ' ' + x.getFullYear();
  }
  function dtTime(ts) {
    var x = new Date(ts);
    if (isNaN(x)) return '—';
    var h = x.getHours(), m = x.getMinutes();
    var ap = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (!h) h = 12;
    return dt(ts) + ', ' + h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  }
  function ago(ts) {
    var s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 604800) return Math.floor(s / 86400) + 'd ago';
    return dt(ts);
  }
  /* <input type="date"> wants yyyy-mm-dd in local time, which toISOString does
     not give — it converts to UTC and can shift the date by a day. */
  function dateInput(ts) {
    var x = new Date(ts);
    if (isNaN(x)) return '';
    var m = x.getMonth() + 1, day = x.getDate();
    return x.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function fromDateInput(str, endOfDay) {
    if (!str) return 0;
    var p = String(str).split('-');
    if (p.length !== 3) return 0;
    var x = new Date(+p[0], +p[1] - 1, +p[2]);
    if (endOfDay) x.setHours(23, 59, 59, 999);
    return x.getTime();
  }
  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }
  function truncate(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function slugify(s) {
    return String(s || '').toLowerCase().trim()
      .replace(/[^a-z0-9\s-]/g, '').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
  }

  /* ---------- icons --------------------------------------------------------
     One sprite of stroked 24px paths. Keeping them here rather than inline in
     views means an icon is renamed in one place. */
  var ICONS = {
    dash: "<path d='M4 13h7V4H4zM13 9h7V4h-7zM13 20h7v-9h-7zM4 20h7v-5H4z'/>",
    orders: "<path d='M6 4h9l4 4v12H6z'/><path d='M15 4v4h4'/><path d='M9 12h6M9 16h6'/>",
    box: "<path d='M12 3 4 7v10l8 4 8-4V7z'/><path d='m4 7 8 4 8-4M12 11v10'/>",
    tag: "<path d='M4 12V4h8l8 8-8 8z'/><circle cx='8.5' cy='8.5' r='1.6'/>",
    layers: "<path d='m12 3 9 5-9 5-9-5z'/><path d='m3 13 9 5 9-5'/>",
    stock: "<path d='M3 8h18v12H3z'/><path d='M3 8 6 4h12l3 4M12 8v12M8 12h1M15 12h1'/>",
    users: "<circle cx='9' cy='8' r='3.4'/><path d='M2.5 20c1-3.4 3.6-5 6.5-5s5.5 1.6 6.5 5'/><path d='M17 6.5a3 3 0 0 1 0 6M18 15c2 .6 3.2 2.2 3.6 4'/>",
    percent: "<path d='m5 19 14-14'/><circle cx='7.5' cy='7.5' r='2.4'/><circle cx='16.5' cy='16.5' r='2.4'/>",
    mega: "<path d='M4 10v4h3l7 4V6l-7 4z'/><path d='M18 9a4 4 0 0 1 0 6'/>",
    store: "<path d='M4 9h16v11H4z'/><path d='m4 9 1.6-5h12.8L20 9M9 20v-6h6v6'/>",
    chart: "<path d='M4 20V6M4 20h16'/><path d='M8 20v-6M12 20v-9M16 20v-4M20 20v-8'/>",
    cog: "<circle cx='12' cy='12' r='3.2'/><path d='M12 3v2.4M12 18.6V21M4.2 7.5l2 1.2M17.8 15.3l2 1.2M4.2 16.5l2-1.2M17.8 8.7l2-1.2'/>",
    staff: "<circle cx='12' cy='8' r='3.4'/><path d='M5 20c.9-3.6 3.6-5.5 7-5.5s6.1 1.9 7 5.5'/>",
    log: "<path d='M5 4h14v16H5z'/><path d='M9 9h6M9 13h6M9 17h3'/>",
    search: "<circle cx='11' cy='11' r='7'/><path d='m20 20-3.6-3.6'/>",
    bell: "<path d='M18 15V10a6 6 0 0 0-12 0v5l-2 3h16z'/><path d='M10 21h4'/>",
    sun: "<circle cx='12' cy='12' r='4'/><path d='M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8'/>",
    moon: "<path d='M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'/>",
    menu: "<path d='M4 7h16M4 12h16M4 17h16'/>",
    x: "<path d='M6 6l12 12M18 6L6 18'/>",
    plus: "<path d='M12 5v14M5 12h14'/>",
    minus: "<path d='M5 12h14'/>",
    chev: "<path d='m9 5 7 7-7 7'/>",
    chevd: "<path d='m5 9 7 7 7-7'/>",
    chevl: "<path d='m15 5-7 7 7 7'/>",
    up: "<path d='m5 15 7-7 7 7'/>",
    down: "<path d='m5 9 7 7 7-7'/>",
    edit: "<path d='M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z'/><path d='M14.5 6.5 17.5 9.5'/>",
    trash: "<path d='M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13'/><path d='M10 11v6M14 11v6'/>",
    copy: "<path d='M8 8h11v11H8z'/><path d='M5 16V5h11'/>",
    eye: "<path d='M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z'/><circle cx='12' cy='12' r='2.8'/>",
    eyeoff: "<path d='M4 4l16 16'/><path d='M9.5 5.5A9.7 9.7 0 0 1 12 5c6.4 0 10 6 10 6a17 17 0 0 1-3.3 3.8M6.4 7.2A17 17 0 0 0 2 11s3.6 6 10 6a9.9 9.9 0 0 0 3.6-.7'/>",
    check: "<path d='m5 12.5 4.5 4.5L19 7'/>",
    checkc: "<circle cx='12' cy='12' r='9'/><path d='m8 12.4 2.6 2.6L16 9.5'/>",
    alert: "<circle cx='12' cy='12' r='9'/><path d='M12 7.5v5.5M12 16.2v.2'/>",
    info: "<circle cx='12' cy='12' r='9'/><path d='M12 11v5.5M12 7.8v.2'/>",
    grip: "<circle cx='9' cy='6' r='1.5'/><circle cx='15' cy='6' r='1.5'/><circle cx='9' cy='12' r='1.5'/><circle cx='15' cy='12' r='1.5'/><circle cx='9' cy='18' r='1.5'/><circle cx='15' cy='18' r='1.5'/>",
    upload: "<path d='M12 16V4M8 8l4-4 4 4'/><path d='M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4'/>",
    image: "<path d='M4 5h16v14H4z'/><circle cx='9' cy='10' r='1.8'/><path d='m4 17 5-4 4 3 3-2.5 4 3.5'/>",
    star: "<path d='m12 4 2.5 5.2 5.5.7-4 3.9 1 5.6-5-2.8-5 2.8 1-5.6-4-3.9 5.5-.7z'/>",
    rupee: "<path d='M7 5h10M7 9h10M16 5c0 4-3.4 5.6-7.4 5.6L16 19'/>",
    truck: "<path d='M3 7h11v10H3z'/><path d='M14 10h4l3 3v4h-7z'/><circle cx='7' cy='18.5' r='1.8'/><circle cx='17' cy='18.5' r='1.8'/>",
    refresh: "<path d='M20 11a8 8 0 0 0-14-4.5L4 9'/><path d='M4 5v4h4'/><path d='M4 13a8 8 0 0 0 14 4.5L20 15'/><path d='M20 19v-4h-4'/>",
    external: "<path d='M14 4h6v6'/><path d='M20 4 11 13'/><path d='M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'/>",
    filter: "<path d='M4 5h16l-6 7v6l-4 2v-8z'/>",
    calendar: "<path d='M4 6h16v14H4z'/><path d='M4 10h16M9 4v4M15 4v4'/>",
    print: "<path d='M7 9V4h10v5'/><path d='M5 9h14v7H5z'/><path d='M7 14h10v6H7z'/>",
    download: "<path d='M12 4v12M8 12l4 4 4-4'/><path d='M4 20h16'/>",
    lock: "<path d='M6 11h12v9H6z'/><path d='M9 11V8a3 3 0 0 1 6 0v3'/>",
    logout: "<path d='M9 20H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h4'/><path d='M16 16l4-4-4-4M20 12H9'/>",
    palette: "<path d='M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.9 1.8-1.8 0-1.4 1-2.2 2.2-2.2H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z'/><circle cx='7.5' cy='11' r='1.2'/><circle cx='10.5' cy='7.5' r='1.2'/><circle cx='15' cy='8.5' r='1.2'/>",
    type: "<path d='M5 6V4h14v2M12 4v16M9 20h6'/>",
    link: "<path d='M10 13a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7L11.5 6'/><path d='M14 11a4 4 0 0 0-5.7 0L5.7 13.6a4 4 0 0 0 5.7 5.7L12.5 18'/>",
    globe: "<circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z'/>",
    clock: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5.3l3.4 2'/>",
    history: "<path d='M4 12a8 8 0 1 0 2.4-5.7L4 9'/><path d='M4 5v4h4'/><path d='M12 8v4.4l3 1.8'/>",
    card: "<path d='M3 6h18v12H3z'/><path d='M3 10h18M6.5 14.5h3'/>",
    note: "<path d='M5 4h14v12l-5 4H5z'/><path d='M19 16h-5v4'/>",
    sparkle: "<path d='m12 4 1.7 4.9L18.5 11l-4.8 2.1L12 18l-1.7-4.9L5.5 11l4.8-2.1z'/>",
    home: "<path d='m4 11 8-6.5 8 6.5v8a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z'/>",
    warn: "<path d='M12 4 3 19h18z'/><path d='M12 10v4M12 16.6v.2'/>",
    inbox: "<path d='M4 13h4l1.5 3h5L16 13h4'/><path d='M4 13 6.5 5h11L20 13v6H4z'/>",
    save: "<path d='M5 4h11l3 3v13H5z'/><path d='M9 4v5h6V4M8 20v-6h8v6'/>",
    play: "<path d='M8 5.5 18 12 8 18.5z'/>",
    arrowl: "<path d='M19 12H5M11 6l-6 6 6 6'/>",
    arrowr: "<path d='M5 12h14M13 6l6 6-6 6'/>"
  };
  function icon(name, cls) {
    var p = ICONS[name] || ICONS.info;
    return "<svg viewBox='0 0 24 24' aria-hidden='true'" + (cls ? " class='" + attr(cls) + "'" : '') + '>' + p + '</svg>';
  }

  w.AUI = {
    qs: qs, qsa: qsa, esc: esc, attr: attr, on: on, debounce: debounce, raf: raf,
    money: money, moneyShort: moneyShort, num: num, pct: pct, currency: currency,
    dt: dt, dtTime: dtTime, ago: ago, dateInput: dateInput, fromDateInput: fromDateInput,
    initials: initials, truncate: truncate, slugify: slugify,
    icon: icon, ICONS: ICONS
  };
})(window, document);
