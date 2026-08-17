/* ==========================================================================
   NUKKAD ADMIN — application

   The panel is one document with two states: signed out (the auth pane) and
   signed in (the shell). This file owns the transition between them, the hash
   router, and the wiring of the top bar. The screens themselves live in the
   admin-*.js files, which register onto w.AVIEWS before this file runs — which
   is why this script is loaded last.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var A = w.AUI, S = w.ASHELL, CMS = w.NK_CMS, NK = w.NK;
  var VIEWS = w.AVIEWS = w.AVIEWS || {};
  var qs = A.qs, esc = A.esc, icon = A.icon, on = A.on;

  var started = false, current = null, seq = 0;

  /* ---------- routes -------------------------------------------------------
     #/products/p-12?tab=variants -> route 'products', parts ['p-12'],
     query { tab:'variants' }. One shape for every screen, so no view ever
     reads location itself. */
  function parseHash() {
    var raw = String(w.location.hash || '').replace(/^#\/?/, '');
    var qi = raw.indexOf('?');
    var path = qi < 0 ? raw : raw.slice(0, qi);
    var qstr = qi < 0 ? '' : raw.slice(qi + 1);
    var parts = path.split('/').filter(Boolean).map(function (p) {
      try { return decodeURIComponent(p); } catch (e) { return p; }
    });
    var query = {};
    qstr.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = pair.slice(0, i < 0 ? pair.length : i);
      var v = i < 0 ? '' : pair.slice(i + 1);
      try { query[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' ')); }
      catch (e) { query[k] = v; }
    });
    return { route: parts.shift() || 'dashboard', parts: parts, query: query };
  }

  /* Navigate. replace:true rewrites the current entry instead of adding one,
     which is what a redirect (a denied route, a deleted record) wants. */
  function go(to, replace) {
    var url = '#/' + String(to).replace(/^#\/?/, '');
    if (url === w.location.hash) { render(true); return; }
    if (replace && w.history && w.history.replaceState) {
      w.history.replaceState(null, '', url);
      render(true);
      return;
    }
    w.location.hash = url;
  }

  /* Build a query string from an object, dropping empties so the URL stays
     readable and a shared link carries only what was actually set. */
  function qstr(o) {
    var out = [];
    Object.keys(o || {}).forEach(function (k) {
      var v = o[k];
      if (v === '' || v === null || v === undefined) return;
      out.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    return out.length ? '?' + out.join('&') : '';
  }

  /* Change one query key without losing the rest — how filters, sorting and
     pagination all move. */
  function setQuery(patch, replace) {
    var c = parseHash();
    Object.keys(patch).forEach(function (k) { c.query[k] = patch[k]; });
    var path = [c.route].concat(c.parts).map(encodeURIComponent).join('/');
    go(path + qstr(c.query), replace !== false);
  }

  /* ---------- breadcrumb ---------------------------------------------------
     Section, then screen. The section comes from the nav group the route sits
     in, so the crumb and the sidebar can never disagree. */
  function crumbFor(route) {
    var group = '', label = '';
    var nav = S.NAV;
    for (var i = 0; i < nav.length; i++) {
      var it = nav[i];
      if (it.g) { group = it.g; continue; }
      if (it.r === route && !it.kids) { label = it.t; break; }
      if (it.kids) {
        for (var j = 0; j < it.kids.length; j++) {
          if (it.kids[j].r === route) { group = it.t; label = it.kids[j].t; break; }
        }
        if (label) break;
      }
    }
    return { group: group, label: label };
  }

  function paintCrumb(route, trail) {
    var el = qs('#adCrumb');
    if (!el) return;
    var c = crumbFor(route);
    var v = VIEWS[route];
    var head = c.label || (v && v.title) || 'Admin';
    var bits = [];
    if (c.group && c.group !== head) bits.push("<span>" + esc(c.group) + '</span><i>/</i>');
    bits.push('<b>' + esc(head) + '</b>');
    /* A record screen appends its own subject: Products / Oversized Tee. */
    if (trail) bits.push('<i>/</i><span>' + esc(A.truncate(trail, 42)) + '</span>');
    el.innerHTML = bits.join('');
    d.title = head + ' · ' + (safeBrand() + ' Admin');
  }

  function safeBrand() {
    try { return CMS.draft().branding.siteName || 'NUKKAD'; } catch (e) { return 'NUKKAD'; }
  }

  /* ---------- identity in the chrome --------------------------------------
     Renaming the store in Settings renames it here too, which is the smallest
     honest proof that the two sides share one document. */
  function paintBrand() {
    var b;
    try { b = CMS.draft().branding; } catch (e) { return; }
    var name = qs('#adBrandName');
    if (name) name.textContent = b.siteName || 'NUKKAD';
    var logo = qs('#adLogo');
    if (logo) {
      var src = b.logo || b.favicon;
      if (src) {
        logo.innerHTML = "<img src='" + A.attr(src) + "' alt=''>";
      } else {
        var col;
        try { col = CMS.draft().theme.colors; } catch (e) { col = {}; }
        logo.innerHTML = "<img src='" +
          A.attr(CMS.defaultLogo(b.siteName, col.primary, col.secondary)) + "' alt=''>";
      }
    }
  }

  function paintMe(staff) {
    if (!staff) return;
    var av = qs('#adAvatar'), nm = qs('#adMeName'), rl = qs('#adMeRole');
    if (av) av.textContent = A.initials(staff.name);
    if (nm) nm.textContent = staff.name;
    if (rl) rl.textContent = (CMS.ROLES[staff.role] || {}).label || staff.role;
  }

  /* The bell carries a count only when something is genuinely waiting. */
  function paintBell() {
    var bell = qs('#adBell');
    if (!bell) return;
    var n = 0;
    try {
      var c = S.navCounts();
      n = (c.lowstock ? 1 : 0) + (c.orders ? 1 : 0) + (CMS.isDirty() ? 1 : 0);
    } catch (e) {}
    if (n) bell.setAttribute('data-n', String(n));
    else bell.removeAttribute('data-n');
    bell.setAttribute('aria-label', n ? n + ' alert(s)' : 'Alerts — nothing waiting');
  }
  /* ==========================================================================
     RENDER

     A view is { title, sub, perm, render(ctx), mount(ctx, root) }. render()
     returns markup; mount() wires it. Splitting the two means a view can be
     rendered by the audit harness without a live DOM, and it keeps every
     listener attached to the element it was written for.
     ========================================================================== */
  function viewFor(route) {
    return VIEWS[route] || null;
  }

  function notFound(route) {
    return "<div class='phead'><div class='phead__t'><h1>Screen not found</h1>" +
      "<p>Nothing is registered at <code>#/" + esc(route) + "</code>. It may have been renamed.</p></div></div>" +
      "<div class='card2'><div class='card2__b'><div class='empty'>" + icon('search') +
      '<b>No such screen</b><p>Pick a section from the sidebar, or go back to the dashboard.</p>' +
      "<a class='abtn abtn--pri' href='#/dashboard'>Open the dashboard</a></div></div></div>";
  }

  function denied(view) {
    return "<div class='phead'><div class='phead__t'><h1>" + esc(view.title || 'Restricted') + '</h1>' +
      "<p>Your role does not include this section.</p></div></div>" +
      "<div class='card2'><div class='card2__b'><div class='empty'>" + icon('lock') +
      '<b>You do not have access</b><p>Ask an owner or admin to change your role if you need it.</p>' +
      "<a class='abtn' href='#/dashboard'>Back to the dashboard</a></div></div></div>";
  }

  /* A view may return markup, or a promise of it when it has to read something
     slow. The sequence number guards against a slow view painting over a screen
     the user has already navigated away from. */
  function render(force) {
    if (!started) return;
    var c = parseHash();
    var body = qs('#adBody');
    if (!body) return;

    var same = current && current.route === c.route &&
      current.parts.join('/') === c.parts.join('/');

    /* Same screen, changed query — let the view repaint itself in place if it
       knows how, so filtering a table does not scroll the page back to the top. */
    var v = viewFor(c.route);
    if (same && !force && v && v.update) {
      current = c;
      try { v.update(c, body); return; } catch (e) { /* fall through to a full paint */ }
    }

    if (current && current.view && current.view.unmount) {
      try { current.view.unmount(); } catch (e) {}
    }

    var mine = ++seq;
    current = { route: c.route, parts: c.parts, query: c.query, view: v };

    S.markNav(c.route);
    S.closeSideOverlay();
    paintCrumb(c.route);

    if (!v) { body.innerHTML = notFound(c.route); body.scrollTop = 0; return; }
    if (v.perm && !CMS.can(v.perm)) { body.innerHTML = denied(v); return; }

    var out;
    try { out = v.render(c); }
    catch (e) { body.innerHTML = crashed(c.route, e); return; }

    var paint = function (html) {
      if (mine !== seq) return;             /* a newer navigation won */
      body.innerHTML = html || '';
      if (v.title) paintCrumb(c.route, current.trail);
      try { if (v.mount) v.mount(c, body); }
      catch (e) { body.innerHTML = crashed(c.route, e); return; }
      S.paintRev();
      paintBell();
      /* Scroll to the top on a genuine screen change, not on a re-render. */
      if (!same) { body.scrollTop = 0; try { w.scrollTo(0, 0); } catch (e) {} }
    };

    if (out && typeof out.then === 'function') {
      body.innerHTML = "<div class='sk sk--row'></div><div class='sk sk--row'></div><div class='sk sk--row'></div>";
      out.then(paint, function (e) { if (mine === seq) body.innerHTML = crashed(c.route, e); });
    } else paint(out);
  }

  /* A view that throws must not leave a blank panel — say what broke and give a
     way out, the same as any other failure state in this build. */
  function crashed(route, e) {
    if (w.console && w.console.error) w.console.error('[admin] ' + route, e);
    return "<div class='card2'><div class='card2__b'><div class='empty'>" + icon('warn') +
      '<b>This screen could not be drawn</b><p>' + esc((e && e.message) || 'Unknown error') +
      "</p><button class='abtn abtn--pri' type='button' data-reload>Try again</button>" +
      "<a class='abtn abtn--link' href='#/dashboard'>Go to the dashboard</a></div></div></div>";
  }

  /* Views set the third crumb for a record screen: Products / Oversized Tee. */
  function setTrail(text) {
    if (!current) return;
    current.trail = text;
    paintCrumb(current.route, text);
  }

  /* ---------- top bar ------------------------------------------------------ */
  function wireTop() {
    var burger = qs('#adBurger'), col = qs('#adCollapse');
    if (burger) { burger.innerHTML = icon('menu'); burger.addEventListener('click', function () { S.sideToggle(); }); }
    if (col) { col.innerHTML = icon('chevl'); col.addEventListener('click', function () { S.sideToggle(); }); }

    var st = qs('#adSearchToggle');
    if (st) st.innerHTML = icon('search');
    var pv = qs('#adPreview');
    if (pv) { pv.innerHTML = icon('eye'); pv.addEventListener('click', function () { S.openPreview(); }); }
    var th = qs('#adTheme');
    if (th) {
      th.addEventListener('click', function () {
        S.setDark(d.documentElement.getAttribute('data-ad-theme') !== 'dark', true);
      });
    }
    var bell = qs('#adBell');
    if (bell) { bell.innerHTML = icon('bell'); bell.addEventListener('click', function () { S.alerts(); }); }
    var me = qs('#adMe');
    if (me) me.addEventListener('click', function () { S.accountMenu(); });

    /* The scrim also dismisses the mobile sidebar, which is not on the overlay
       stack because it is not a modal. */
    var scrim = qs('#adScrim');
    if (scrim) scrim.addEventListener('click', function () { S.closeSideOverlay(); });

    /* Sub-menu parents in the sidebar. */
    on(qs('#adNav'), 'click', '.ad__parent', function (e, t) {
      var open = t.getAttribute('aria-expanded') === 'true';
      t.setAttribute('aria-expanded', open ? 'false' : 'true');
    });
    on(qs('#adNav'), 'click', 'a', function () { S.closeSideOverlay(); });

    /* Retry from the crash screen. */
    on(qs('#adBody'), 'click', '[data-reload]', function () { render(true); });

    /* Collapsing is meaningless once the sidebar is an overlay, and the burger
       is meaningless once it is a column — swap which one is offered. */
    var syncChrome = A.debounce(function () {
      var n = S.narrow();
      if (burger) burger.hidden = !n;
      if (col) col.hidden = n;
      if (!n) S.closeSideOverlay();
    }, 120);
    w.addEventListener('resize', syncChrome);
    syncChrome();
    /* Restore the collapsed sidebar the operator left last time. */
    try {
      if (w.localStorage.getItem('nukkad.cms.side') === '1' && !S.narrow()) S.sideToggle(true);
    } catch (e) {}
  }

  /* ---------- keyboard ----------------------------------------------------- */
  function wireKeys() {
    d.addEventListener('keydown', function (e) {
      var tag = (e.target && e.target.tagName) || '';
      var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
        (e.target && e.target.isContentEditable);
      /* "/" jumps to search the way it does in every tool an operator already
         knows; Ctrl/Cmd-K does the same for people who expect a palette. */
      if (!typing && e.key === '/') {
        e.preventDefault();
        var f = qs('#adSearch');
        if (f) { if (S.narrow()) { var t = qs('#adSearchToggle'); if (t) t.click(); } f.focus(); }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        var f2 = qs('#adSearch');
        if (f2) f2.focus();
        return;
      }
      /* Ctrl/Cmd-S saves the draft, because that is the muscle memory and the
         browser's own Save dialog is useless here. */
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        var save = d.querySelector("[data-rev='save']");
        if (save) save.click();
      }
    });
  }
  /* ==========================================================================
     SESSION

     start() is called once a session is verified — either from a stored one at
     boot, or from the login form. stop() returns the document to the signed-out
     state and, importantly, empties the shell: no admin markup stays in a
     document that no longer has a session behind it.
     ========================================================================== */
  function start(staff) {
    started = true;
    var auth = qs('#adAuth'), shell = qs('#adShell');
    if (auth) { auth.hidden = true; auth.innerHTML = ''; }
    if (shell) shell.hidden = false;

    /* Both entry points — a restored session and the login form — land here, so
       this is the one place the first-run trading history can be filled in. It
       is a no-op once the store has orders of its own. */
    try { CMS.seedTrading(); } catch (e) {}

    paintBrand();
    paintMe(staff);
    S.buildNav(parseHash().route);
    S.paintRev();
    paintBell();
    render(true);

    CMS.logActivity('Signed in', staff.email + ' · ' + ((CMS.ROLES[staff.role] || {}).label || staff.role));
  }

  function stop() {
    started = false;
    current = null;
    var shell = qs('#adShell'), body = qs('#adBody');
    if (body) body.innerHTML = '';
    if (shell) shell.hidden = true;
    var rev = qs('#adRev');
    if (rev) rev.hidden = true;
    d.body.classList.remove('side-open', 'side-min');
    /* Leaving preview on would let a signed-out browser keep seeing draft
       prices in the storefront tab. */
    CMS.setPreview(false);
    S.showAuth('login');
    d.title = safeBrand() + ' Admin';
  }

  /* ---------- live data --------------------------------------------------
     The panel edits one document. Anything that writes to it emits, and the
     chrome re-reads rather than being told what changed by each caller. */
  function wireData() {
    var repaint = A.debounce(function () {
      if (!started) return;
      S.paintRev();
      paintBell();
      paintBrand();
      S.buildNav(current ? current.route : 'dashboard');
    }, 120);

    /* draft covers every edit; publish also covers discard, which resets the
       draft to the published document and so changes what is on screen. */
    CMS.on('draft', repaint);
    CMS.on('publish', function () { repaint(); if (started) render(true); });
    CMS.on('activity', paintBell);
    CMS.on('stock', repaint);
    CMS.on('orders', repaint);
    /* A restored snapshot or an imported document replaces everything. */
    CMS.on('sync', function () { repaint(); if (started) render(true); });
    CMS.on('reset', function () { repaint(); if (started) render(true); });

    /* Another tab of the same panel, or the storefront placing an order.
       cms.js already re-reads on the storage event; this only refreshes what
       is on screen. */
    w.addEventListener('storage', function (e) {
      if (!started || !e.key) return;
      if (e.key !== CMS.KEY && e.key.indexOf('nukkad.') !== 0) return;
      repaint();
    });

    /* A tab returning to the foreground may have missed an order. */
    d.addEventListener('visibilitychange', function () {
      if (!d.hidden && started) repaint();
    });
  }

  /* ---------- boot ---------------------------------------------------------
     Order matters: chrome first so the login screen is already in the right
     colour scheme, then the session check, then the router. */
  function boot() {
    if (!CMS || !A || !S) {
      d.body.innerHTML = "<p style='padding:28px;font:15px/1.6 system-ui'>The admin scripts did not load. " +
        'Check that the assets folder sits next to the admin folder.</p>';
      return;
    }

    S.initDark();
    S.wireAuth();
    S.wireRev();
    S.wireSearch();
    wireTop();
    wireKeys();
    wireData();

    /* The storefront theme is injected here too, so colour swatches and the
       preview frames in the customizer show the real thing. */
    try { CMS.injectTheme(d); } catch (e) {}

    w.addEventListener('hashchange', function () { render(false); });

    /* seedStaff() creates the owner account on a first run; currentStaff()
       then either finds a live session or does not. Nothing about the panel is
       built before that answer comes back. */
    CMS.seedStaff().then(function () {
      var me = CMS.currentStaff();
      if (me) start(me);
      else { S.showAuth('login'); d.title = safeBrand() + ' Admin'; }
    });
  }

  w.ADMIN = {
    start: start, stop: stop, render: render, go: go, setQuery: setQuery,
    route: function () { return current || parseHash(); },
    parseHash: parseHash, qstr: qstr, setTrail: setTrail,
    paintBrand: paintBrand, paintBell: paintBell, paintCrumb: paintCrumb,
    views: VIEWS
  };

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
