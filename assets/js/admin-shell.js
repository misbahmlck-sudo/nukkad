/* ==========================================================================
   NUKKAD ADMIN — shell

   Overlays, the login screen, the session guard, the sidebar, the topbar and
   the review bar. Everything a view can assume already exists.

   The login screen and the panel are two states of one document rather than
   two pages, so a signed-out visitor never receives any admin markup at all.
   ========================================================================== */
(function (w, d) {
  'use strict';

  var A = w.AUI, CMS = w.NK_CMS, NK = w.NK;
  var esc = A.esc, icon = A.icon, on = A.on, qs = A.qs;

  /* ---------- toasts -------------------------------------------------------
     Named for the action that produced them: "Published", not "Success". */
  function toast(o) {
    var host = qs('#adToasts');
    if (!host) return;
    var kind = o.kind || 'ok';
    var el = d.createElement('div');
    el.className = 'atoast atoast--' + kind;
    el.innerHTML =
      "<span class='atoast__i'>" + icon(kind === 'err' ? 'alert' : kind === 'info' ? 'info' : 'checkc') + '</span>' +
      "<span class='atoast__t'><b>" + esc(o.title) + '</b>' +
        (o.body ? '<span>' + esc(o.body) + '</span>' : '') + '</span>' +
      (o.undo ? "<button class='atoast__u' type='button'>Undo</button>" : '') +
      "<button class='atoast__x' type='button' aria-label='Dismiss'>&times;</button>";

    var timer = setTimeout(close, o.undo ? 7000 : 4200);
    function close() {
      clearTimeout(timer);
      el.classList.add('is-out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 240);
    }
    el.querySelector('.atoast__x').addEventListener('click', close);
    if (o.undo) {
      el.querySelector('.atoast__u').addEventListener('click', function () {
        close();
        o.undo();
      });
    }
    host.appendChild(el);
    return close;
  }
  var ok = function (t, b, u) { return toast({ kind: 'ok', title: t, body: b, undo: u }); };
  var err = function (t, b) { return toast({ kind: 'err', title: t, body: b }); };
  var info = function (t, b, u) { return toast({ kind: 'info', title: t, body: b, undo: u }); };

  /* ---------- scrim -------------------------------------------------------
     One scrim, reference counted: a drawer opened from a modal must not have
     the modal's close pull the floor out from under it. */
  var scrimCount = 0;
  function scrimUp() {
    var s = qs('#adScrim');
    scrimCount++;
    if (!s) return;
    s.hidden = false;
    d.body.classList.add('is-locked');
    A.raf(function () { s.classList.add('is-on'); });
  }
  function scrimDown() {
    var s = qs('#adScrim');
    scrimCount = Math.max(0, scrimCount - 1);
    if (scrimCount || !s) return;
    s.classList.remove('is-on');
    d.body.classList.remove('is-locked');
    setTimeout(function () { if (!scrimCount) s.hidden = true; }, 260);
  }

  /* ---------- focus trap ---------------------------------------------------
     A dialog that lets Tab escape into the page behind it is not a dialog. */
  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),' +
    'textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function trap(box) {
    function key(e) {
      if (e.key !== 'Tab') return;
      var items = A.qsa(FOCUSABLE, box).filter(function (n) { return n.offsetParent !== null || n === d.activeElement; });
      if (!items.length) return;
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && d.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && d.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    box.addEventListener('keydown', key);
    return function () { box.removeEventListener('keydown', key); };
  }

  /* ---------- modal --------------------------------------------------------
     modal({ title, body, size, foot, onMount, onClose }) -> handle
     `body` and `foot` are HTML strings; onMount receives the box so a view can
     wire its own controls. Returns { close, box, set }. */
  var openStack = [];
  function modal(o) {
    var host = qs('#adModalHost');
    if (!host) return { close: function () {}, box: null };
    var prevFocus = d.activeElement;

    var wrap = d.createElement('div');
    wrap.className = 'amodal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    var titleId = 'md' + Math.random().toString(36).slice(2, 8);
    wrap.setAttribute('aria-labelledby', titleId);
    wrap.innerHTML =
      "<div class='amodal__box" + (o.size ? ' amodal__box--' + o.size : '') + "'>" +
        "<div class='amodal__h'>" +
          "<div><h2 id='" + titleId + "'>" + esc(o.title) + '</h2>' +
          (o.sub ? '<p>' + esc(o.sub) + '</p>' : '') + '</div>' +
          "<button class='amodal__x' type='button' data-mx aria-label='Close'>&times;</button>" +
        '</div>' +
        "<div class='amodal__b' data-mb>" + (o.body || '') + '</div>' +
        (o.foot === null ? '' : "<div class='amodal__f' data-mf>" + (o.foot ||
          "<button class='abtn' type='button' data-mx>Close</button>") + '</div>') +
      '</div>';

    host.appendChild(wrap);
    scrimUp();
    var box = wrap.querySelector('.amodal__box');
    var untrap = trap(wrap);
    A.raf(function () { wrap.classList.add('is-on'); });

    var handle = {
      el: wrap,
      box: box,
      body: wrap.querySelector('[data-mb]'),
      foot: wrap.querySelector('[data-mf]'),
      close: close
    };
    openStack.push(handle);

    function close(result) {
      var i = openStack.indexOf(handle);
      if (i < 0) return;
      openStack.splice(i, 1);
      untrap();
      wrap.classList.remove('is-on');
      scrimDown();
      setTimeout(function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); }, 260);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      if (o.onClose) o.onClose(result);
    }

    on(wrap, 'click', '[data-mx]', function () { close(); });
    if (o.onMount) o.onMount(handle);

    /* Autofocus the first real control, not the close button. */
    A.raf(function () {
      var f = wrap.querySelector('[autofocus]') ||
        A.qsa(FOCUSABLE, wrap.querySelector('[data-mb]'))[0] ||
        wrap.querySelector('.amodal__x');
      if (f) f.focus();
    });
    return handle;
  }

  /* ---------- drawer -------------------------------------------------------
     Same contract as modal, anchored right. Used where a record needs editing
     without losing sight of the list it came from. */
  function drawer(o) {
    var host = qs('#adDrawerHost');
    if (!host) return { close: function () {} };
    var prevFocus = d.activeElement;

    var el = d.createElement('aside');
    el.className = 'adrawer' + (o.size === 'lg' ? ' adrawer--lg' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    var titleId = 'dw' + Math.random().toString(36).slice(2, 8);
    el.setAttribute('aria-labelledby', titleId);
    el.innerHTML =
      "<div class='adrawer__h'>" +
        "<div><h2 id='" + titleId + "'>" + esc(o.title) + '</h2>' +
        (o.sub ? '<p>' + esc(o.sub) + '</p>' : '') + '</div>' +
        "<button class='amodal__x' type='button' data-mx aria-label='Close'>&times;</button>" +
      '</div>' +
      "<div class='adrawer__b' data-mb>" + (o.body || '') + '</div>' +
      (o.foot === null ? '' : "<div class='adrawer__f' data-mf>" + (o.foot || '') + '</div>');

    host.appendChild(el);
    scrimUp();
    var untrap = trap(el);
    A.raf(function () { el.classList.add('is-on'); });

    var handle = {
      el: el,
      box: el,
      body: el.querySelector('[data-mb]'),
      foot: el.querySelector('[data-mf]'),
      close: close
    };
    openStack.push(handle);

    function close(result) {
      var i = openStack.indexOf(handle);
      if (i < 0) return;
      openStack.splice(i, 1);
      untrap();
      el.classList.remove('is-on');
      scrimDown();
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      if (o.onClose) o.onClose(result);
    }

    on(el, 'click', '[data-mx]', function () { close(); });
    if (o.onMount) o.onMount(handle);
    A.raf(function () {
      var f = el.querySelector('[autofocus]') || A.qsa(FOCUSABLE, handle.body)[0];
      if (f) f.focus();
    });
    return handle;
  }

  /* Esc closes the topmost overlay; the scrim closes it too. */
  d.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !openStack.length) return;
    openStack[openStack.length - 1].close();
  });
  d.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'adScrim' && openStack.length) {
      openStack[openStack.length - 1].close();
    }
  });

  /* ---------- confirm ------------------------------------------------------
     Promise-based, so a caller reads as: if (!await confirm(...)) return.
     Destructive actions get the red button and say what will be lost. */
  function confirm(o) {
    return new Promise(function (resolve) {
      var done = false;
      var h = modal({
        title: o.title,
        size: 'sm',
        body: "<p style='font-size:13.5px;line-height:1.6;color:var(--ad-ink-2)'>" + esc(o.body) + '</p>' +
          (o.detail ? "<p style='margin-top:10px;font-size:12.5px;color:var(--ad-mute)'>" + esc(o.detail) + '</p>' : ''),
        foot:
          "<button class='abtn' type='button' data-cf='0'>" + esc(o.cancel || 'Keep it') + '</button>' +
          "<button class='abtn " + (o.danger ? 'abtn--danger' : 'abtn--pri') + "' type='button' data-cf='1'>" +
            esc(o.confirm || 'Confirm') + '</button>',
        onMount: function (hh) {
          on(hh.el, 'click', '[data-cf]', function (e, t) {
            done = true;
            hh.close();
            resolve(t.getAttribute('data-cf') === '1');
          });
        },
        onClose: function () { if (!done) resolve(false); }
      });
      /* The safe choice is the one focus lands on. */
      A.raf(function () { var b = h.el.querySelector("[data-cf='0']"); if (b) b.focus(); });
    });
  }

  /* prompt(): one field, validated, returning the value or null. */
  function prompt(o) {
    return new Promise(function (resolve) {
      var done = false;
      modal({
        title: o.title,
        sub: o.sub,
        size: 'sm',
        body:
          "<label class='f'><span class='f__lab'>" + esc(o.label || 'Value') + '</span>' +
          "<input class='inp' type='" + esc(o.type || 'text') + "' data-pv value='" + A.attr(o.value || '') +
            "' placeholder='" + A.attr(o.placeholder || '') + "' autofocus>" +
          (o.hint ? "<span class='f__hint'>" + esc(o.hint) + '</span>' : '') +
          "<span class='f__err' data-pe hidden></span></label>",
        foot:
          "<button class='abtn' type='button' data-mx>Cancel</button>" +
          "<button class='abtn abtn--pri' type='button' data-po>" + esc(o.confirm || 'Save') + '</button>',
        onMount: function (h) {
          var input = h.el.querySelector('[data-pv]');
          var errEl = h.el.querySelector('[data-pe]');
          function submit() {
            var v = input.value.trim();
            var msg = o.validate ? o.validate(v) : (v ? '' : 'This cannot be empty.');
            if (msg) {
              errEl.textContent = msg;
              errEl.hidden = false;
              input.setAttribute('aria-invalid', 'true');
              input.focus();
              return;
            }
            done = true;
            h.close();
            resolve(v);
          }
          on(h.el, 'click', '[data-po]', submit);
          input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        },
        onClose: function () { if (!done) resolve(null); }
      });
    });
  }

  w.ASHELL = {
    toast: toast, ok: ok, err: err, info: info,
    modal: modal, drawer: drawer, confirm: confirm, prompt: prompt,
    scrimUp: scrimUp, scrimDown: scrimDown, trap: trap, FOCUSABLE: FOCUSABLE
  };
  /* ==========================================================================
     LOGIN

     Three panes in one host: sign in, forgot password, reset with a code.
     Passwords go straight into CMS.login, which hashes with PBKDF2 and compares
     hashes — the plain value is never stored, logged, or put in the URL.
     ========================================================================== */
  var authPane = 'login';

  function loginArt() {
    var b = CMS.live().branding;
    var logo = b.logo || CMS.defaultLogo(b.siteName, '#FFFFFF', '#FFB703');
    var products = 0, orders = 0;
    try {
      products = CMS.adminProducts().length;
      orders = (NK && NK.orders ? NK.orders() : []).length;
    } catch (e) {}
    return "<div class='lg__art'>" +
      "<span class='lg__grid' aria-hidden='true'></span>" +
      "<div class='lg__mark'><span><img src='" + A.attr(logo) + "' alt=''></span>" +
        esc(b.siteName) + '</div>' +
      "<div class='lg__say'><h2>Run the shop from the back room.</h2>" +
        '<p>Products, orders, pricing and the look of the storefront — all edited as a draft, ' +
        'reviewed, then published when you are ready.</p></div>' +
      "<div class='lg__stats'>" +
        "<div class='lg__stat'><b>" + A.num(products) + '</b><span>Products</span></div>' +
        "<div class='lg__stat'><b>" + A.num(orders) + '</b><span>Orders</span></div>' +
        "<div class='lg__stat'><b>" + esc(CMS.published().version ? 'v' + CMS.published().version.toFixed(1) : 'v1.0') +
          '</b><span>Live theme</span></div>' +
      '</div></div>';
  }

  function paneLogin() {
    return "<div class='lg__box'>" +
      '<h1>Sign in</h1>' +
      '<p>Use your staff account to manage the store.</p>' +
      "<form class='lg__f' id='lgForm' novalidate>" +
        "<div class='lg__msg lg__msg--err' id='lgMsg' hidden></div>" +
        "<label class='f'><span class='f__lab'>Email</span>" +
          "<input class='inp' type='email' id='lgEmail' autocomplete='username' " +
          "placeholder='you@nukkad.example' required></label>" +
        "<label class='f'><span class='f__lab'>Password</span>" +
          "<span class='pw'><input class='inp' type='password' id='lgPass' " +
          "autocomplete='current-password' required>" +
          "<button class='pw__t' type='button' data-pwt='lgPass' aria-label='Show password'>" +
            icon('eye') + '</button></span></label>' +
        "<div class='lg__row'>" +
          "<label><span class='cbx'><input type='checkbox' id='lgRemember'>" +
            "<span class='cbx__b'></span></span> Remember me</label>" +
          "<button class='abtn--link' type='button' data-auth='forgot'>Forgot password?</button>" +
        '</div>' +
        "<button class='abtn abtn--pri abtn--wide' type='submit' id='lgGo'>Sign in</button>" +
      '</form>' +
      /* A demo build with no way in is a demo nobody can open. This is the seeded
         owner account, shown only because the data lives in this browser. */
      "<div class='lg__hint'>First time here? The seeded owner account is " +
        '<b>owner@nukkad.example</b> with the password <b>nukkad123</b>. ' +
        'Change it under Staff once you are in.</div>' +
      "<a class='lg__back' href='../index.html'>" + icon('arrowl') + ' Back to the store</a>' +
    '</div>';
  }

  function paneForgot() {
    return "<div class='lg__box'>" +
      '<h1>Reset your password</h1>' +
      '<p>Enter the email on your staff account and we will issue a reset code.</p>' +
      "<form class='lg__f' id='fgForm' novalidate>" +
        "<div class='lg__msg lg__msg--ok' id='fgMsg' hidden></div>" +
        "<label class='f'><span class='f__lab'>Email</span>" +
          "<input class='inp' type='email' id='fgEmail' autocomplete='username' required></label>" +
        "<button class='abtn abtn--pri abtn--wide' type='submit'>Send reset code</button>" +
      '</form>' +
      "<button class='lg__back' type='button' data-auth='login'>" + icon('arrowl') + ' Back to sign in</button>' +
    '</div>';
  }

  function paneReset(email, token) {
    return "<div class='lg__box'>" +
      '<h1>Choose a new password</h1>' +
      '<p>Enter the reset code and the password you want to use from now on.</p>' +
      "<form class='lg__f' id='rsForm' novalidate>" +
        "<div class='lg__msg lg__msg--err' id='rsMsg' hidden></div>" +
        (token ? "<div class='lg__msg lg__msg--ok'>" + icon('info') +
          '<span>Reset code <b>' + esc(token) + '</b>. A hosted store would email this ' +
          'instead of showing it — there is no mail server in a browser-only build.</span></div>' : '') +
        "<label class='f'><span class='f__lab'>Email</span>" +
          "<input class='inp' type='email' id='rsEmail' value='" + A.attr(email || '') + "' required></label>" +
        "<label class='f'><span class='f__lab'>Reset code</span>" +
          "<input class='inp inp--mono' id='rsToken' value='" + A.attr(token || '') +
          "' autocomplete='one-time-code' required></label>" +
        "<label class='f'><span class='f__lab'>New password</span>" +
          "<span class='pw'><input class='inp' type='password' id='rsPass' " +
          "autocomplete='new-password' required>" +
          "<button class='pw__t' type='button' data-pwt='rsPass' aria-label='Show password'>" +
            icon('eye') + '</button></span>' +
          "<span class='pwm'><span class='pwm__t' id='rsMeter'><i></i><i></i><i></i><i></i></span>" +
          "<span id='rsMeterTx'>Use at least 8 characters.</span></span></label>" +
        "<button class='abtn abtn--pri abtn--wide' type='submit'>Save new password</button>" +
      '</form>' +
      "<button class='lg__back' type='button' data-auth='login'>" + icon('arrowl') + ' Back to sign in</button>' +
    '</div>';
  }

  /* Strength is measured on variety and length, and it is advisory — the only
     hard rule is the 8-character minimum enforced on submit. */
  function strength(v) {
    var score = 0;
    if (v.length >= 8) score++;
    if (v.length >= 12) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) score++;
    return Math.min(4, score);
  }
  function paintMeter(root, v) {
    var meter = root.querySelector('#rsMeter'), tx = root.querySelector('#rsMeterTx');
    if (!meter) return;
    var s = strength(v);
    var bars = A.qsa('i', meter);
    bars.forEach(function (b, i) { b.classList.toggle('is-on', i < s); });
    meter.classList.toggle('is-weak', s <= 1);
    meter.classList.toggle('is-mid', s === 2 || s === 3);
    tx.textContent = !v ? 'Use at least 8 characters.'
      : s <= 1 ? 'Too easy to guess.' : s === 2 ? 'Could be stronger.'
      : s === 3 ? 'Good password.' : 'Strong password.';
  }

  function showAuth(pane, data) {
    authPane = pane || 'login';
    var host = qs('#adAuth'), shell = qs('#adShell'), rev = qs('#adRev');
    if (!host) return;
    shell.hidden = true;
    rev.hidden = true;
    host.hidden = false;
    host.className = 'lg';
    host.innerHTML = loginArt() +
      "<div class='lg__form'>" +
        (authPane === 'forgot' ? paneForgot()
          : authPane === 'reset' ? paneReset((data || {}).email, (data || {}).token)
          : paneLogin()) +
      '</div>';
    d.title = CMS.live().branding.siteName + ' Admin — Sign in';
    A.raf(function () {
      var f = host.querySelector('input');
      if (f) f.focus();
    });
  }

  function authMsg(id, text, kind) {
    var el = qs('#' + id);
    if (!el) return;
    el.className = 'lg__msg lg__msg--' + (kind || 'err');
    el.innerHTML = icon(kind === 'ok' ? 'checkc' : 'alert') + '<span>' + esc(text) + '</span>';
    el.hidden = false;
  }

  function wireAuth() {
    var host = qs('#adAuth');
    if (!host) return;

    on(host, 'click', '[data-auth]', function (e, t) {
      showAuth(t.getAttribute('data-auth'));
    });

    /* Reveal toggles swap the input type in place so the value survives. */
    on(host, 'click', '[data-pwt]', function (e, t) {
      var input = qs('#' + t.getAttribute('data-pwt'));
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      t.innerHTML = icon(show ? 'eyeoff' : 'eye');
      t.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      input.focus();
    });

    on(host, 'input', '#rsPass', function (e, t) { paintMeter(host, t.value); });

    host.addEventListener('submit', function (e) {
      var form = e.target;
      e.preventDefault();

      if (form.id === 'lgForm') {
        var email = qs('#lgEmail').value.trim();
        var pass = qs('#lgPass').value;
        var remember = qs('#lgRemember').checked;
        var btn = qs('#lgGo');
        if (!email || !pass) { authMsg('lgMsg', 'Enter your email and password.'); return; }
        btn.disabled = true;
        btn.textContent = 'Signing in…';
        CMS.login(email, pass, remember).then(function (r) {
          btn.disabled = false;
          btn.textContent = 'Sign in';
          if (!r.ok) { authMsg('lgMsg', r.msg); qs('#lgPass').value = ''; qs('#lgPass').focus(); return; }
          qs('#adAuth').hidden = true;
          w.ADMIN.start(r.staff);
        });
        return;
      }

      if (form.id === 'fgForm') {
        var fe = qs('#fgEmail').value.trim();
        if (!fe) { authMsg('fgMsg', 'Enter the email on your account.'); return; }
        var res = CMS.requestReset(fe);
        /* requestReset always reports success so the form cannot be used to
           discover which addresses have accounts. */
        showAuth('reset', { email: fe, token: res.token });
        return;
      }

      if (form.id === 'rsForm') {
        var re = qs('#rsEmail').value.trim();
        var tok = qs('#rsToken').value.trim();
        var np = qs('#rsPass').value;
        if (np.length < 8) { authMsg('rsMsg', 'Use a password of at least 8 characters.'); return; }
        CMS.resetPassword(re, tok, np).then(function (r) {
          if (!r.ok) { authMsg('rsMsg', r.msg); return; }
          showAuth('login');
          A.raf(function () {
            authMsg('lgMsg', 'Password changed. Sign in with your new password.', 'ok');
            qs('#lgEmail').value = re;
            qs('#lgPass').focus();
          });
        });
      }
    });
  }

  w.ASHELL.showAuth = showAuth;
  w.ASHELL.wireAuth = wireAuth;
  w.ASHELL.strength = strength;
  /* ==========================================================================
     SIDEBAR

     The brief fixes the nav order, so it is a literal list rather than anything
     derived. Each entry names the permission it needs: a Product Manager never
     sees Settings, and never sees a link that would bounce them.
     ========================================================================== */
  var NAV = [
    { g: 'Overview' },
    { r: 'dashboard', t: 'Dashboard', i: 'dash' },
    { r: 'orders', t: 'Orders', i: 'orders', p: 'orders', c: 'orders' },
    { g: 'Catalogue' },
    { r: 'products', t: 'Products', i: 'box', p: 'products', c: 'products' },
    { r: 'categories', t: 'Categories', i: 'tag', p: 'products' },
    { r: 'collections', t: 'Collections', i: 'layers', p: 'products' },
    { r: 'inventory', t: 'Inventory', i: 'stock', p: 'inventory', c: 'lowstock' },
    { g: 'People' },
    { r: 'customers', t: 'Customers', i: 'users', p: 'customers' },
    { r: 'discounts', t: 'Discounts', i: 'percent', p: 'discounts' },
    { r: 'marketing', t: 'Marketing', i: 'mega', p: 'discounts' },
    { g: 'Storefront' },
    { r: 'themes', t: 'Online Store', i: 'store', p: 'themes', kids: [
      { r: 'themes', t: 'Themes' },
      { r: 'customize', t: 'Customize' },
      { r: 'navigation', t: 'Navigation' },
      { r: 'pages', t: 'Pages' },
      { r: 'banners', t: 'Banners' }
    ] },
    { g: 'Insight' },
    { r: 'analytics', t: 'Analytics', i: 'chart', p: 'analytics' },
    { r: 'settings', t: 'Settings', i: 'cog', p: 'settings' },
    { r: 'staff', t: 'Staff', i: 'staff', p: 'staff' },
    { r: 'activity', t: 'Activity log', i: 'log', p: 'staff' }
  ];

  /* Counts that make the nav worth glancing at: work waiting, and stock about
     to run out. Both are read live, never cached into the markup. */
  function navCounts() {
    var c = { orders: 0, products: 0, lowstock: 0 };
    try {
      var open = { pending: 1, confirmed: 1, processing: 1, packed: 1 };
      (NK.orders() || []).forEach(function (o) {
        var st = (CMS.orderMeta(o.id).status || o.status || 'pending').toLowerCase();
        if (open[st]) c.orders++;
      });
      var prods = CMS.adminProducts();
      c.products = prods.length;
      var thr = Number(CMS.live().settings.inventory.lowStockThreshold) || 8;
      prods.forEach(function (p) {
        var total = 0, sizes = Object.keys(p.stock || {});
        sizes.forEach(function (s) { total += Number(p.stock[s]) || 0; });
        if (total <= thr) c.lowstock++;
      });
    } catch (e) {}
    return c;
  }

  function buildNav(route) {
    var nav = qs('#adNav');
    if (!nav) return;
    var counts = navCounts();
    var open = {};
    A.qsa('.ad__parent[aria-expanded="true"]', nav).forEach(function (b) {
      open[b.getAttribute('data-parent')] = 1;
    });

    var html = '';
    NAV.forEach(function (item) {
      if (item.g) { html += "<p class='ad__grp'>" + esc(item.g) + '</p>'; return; }
      if (item.p && !CMS.can(item.p)) return;

      var count = item.c ? counts[item.c] : 0;
      var badge = count ? "<span class='ad__cnt'>" + A.num(count) + '</span>' : '';

      if (item.kids) {
        var kidOn = item.kids.some(function (k) { return k.r === route; });
        var expanded = kidOn || open[item.r] ? 'true' : 'false';
        html +=
          "<button class='ad__parent' type='button' data-parent='" + esc(item.r) +
            "' aria-expanded='" + expanded + "'>" +
            icon(item.i) + "<span class='ad__navtxt'>" + esc(item.t) + '</span>' +
            "<span class='ad__caret'>" + icon('chev') + '</span></button>' +
          "<span class='ad__sub'><div>" +
            item.kids.map(function (k) {
              return "<a href='#/" + esc(k.r) + "'" + (k.r === route ? " class='is-on'" : '') + '>' +
                "<span class='ad__navtxt'>" + esc(k.t) + '</span></a>';
            }).join('') +
          '</div></span>';
        return;
      }

      html += "<a href='#/" + esc(item.r) + "'" + (item.r === route ? " class='is-on'" : '') +
        " title='" + esc(item.t) + "'>" + icon(item.i) +
        "<span class='ad__navtxt'>" + esc(item.t) + '</span>' + badge + '</a>';
    });
    nav.innerHTML = html;
  }

  function markNav(route) {
    var nav = qs('#adNav');
    if (!nav) return;
    A.qsa('a', nav).forEach(function (a) {
      a.classList.toggle('is-on', a.getAttribute('href') === '#/' + route);
    });
    A.qsa('.ad__parent', nav).forEach(function (b) {
      var kids = b.nextElementSibling ? A.qsa('a', b.nextElementSibling) : [];
      if (kids.some(function (k) { return k.classList.contains('is-on'); })) {
        b.setAttribute('aria-expanded', 'true');
      }
    });
  }

  /* ---------- sidebar open/close -------------------------------------------
     Two different behaviours share one control: on a wide screen the sidebar
     collapses to icons and stays; on a narrow one it slides over the content.
     The breakpoint matches the stylesheet's 1000px. */
  function narrow() { return w.innerWidth <= 1000; }

  function sideToggle(force) {
    if (narrow()) {
      var openNow = force === undefined ? !d.body.classList.contains('side-open') : force;
      d.body.classList.toggle('side-open', openNow);
      if (openNow) scrimUp(); else scrimDown();
      var burger = qs('#adBurger');
      if (burger) burger.setAttribute('aria-expanded', openNow ? 'true' : 'false');
      return;
    }
    var min = force === undefined ? !d.body.classList.contains('side-min') : force;
    d.body.classList.toggle('side-min', min);
    try { w.localStorage.setItem('nukkad.cms.side', min ? '1' : '0'); } catch (e) {}
    var col = qs('#adCollapse');
    if (col) {
      col.setAttribute('aria-pressed', min ? 'true' : 'false');
      col.setAttribute('aria-label', min ? 'Expand sidebar' : 'Collapse sidebar');
    }
  }

  function closeSideOverlay() {
    if (!d.body.classList.contains('side-open')) return;
    d.body.classList.remove('side-open');
    scrimDown();
    var burger = qs('#adBurger');
    if (burger) burger.setAttribute('aria-expanded', 'false');
  }

  /* ---------- dark mode ----------------------------------------------------
     Stored per browser, defaulting to the OS preference. It is the admin's own
     chrome and has nothing to do with the storefront theme. */
  function setDark(on2, remember) {
    d.documentElement.setAttribute('data-ad-theme', on2 ? 'dark' : 'light');
    var b = qs('#adTheme');
    if (b) {
      b.innerHTML = icon(on2 ? 'sun' : 'moon');
      b.setAttribute('aria-pressed', on2 ? 'true' : 'false');
      b.setAttribute('aria-label', on2 ? 'Switch to light mode' : 'Switch to dark mode');
    }
    var meta = qs('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', on2 ? '#0E1116' : '#0C3B2E');
    if (remember !== false) { try { w.localStorage.setItem('nukkad.cms.dark', on2 ? '1' : '0'); } catch (e) {} }
  }
  function initDark() {
    var saved = null;
    try { saved = w.localStorage.getItem('nukkad.cms.dark'); } catch (e) {}
    if (saved === null) {
      var mq = w.matchMedia && w.matchMedia('(prefers-color-scheme: dark)');
      setDark(!!(mq && mq.matches), false);
      if (mq && mq.addEventListener) {
        mq.addEventListener('change', function (e) {
          var still = null;
          try { still = w.localStorage.getItem('nukkad.cms.dark'); } catch (x) {}
          if (still === null) setDark(e.matches, false);
        });
      }
      return;
    }
    setDark(saved === '1', false);
  }

  w.ASHELL.buildNav = buildNav;
  w.ASHELL.markNav = markNav;
  w.ASHELL.navCounts = navCounts;
  w.ASHELL.sideToggle = sideToggle;
  w.ASHELL.closeSideOverlay = closeSideOverlay;
  w.ASHELL.setDark = setDark;
  w.ASHELL.initDark = initDark;
  w.ASHELL.narrow = narrow;
  w.ASHELL.NAV = NAV;
  /* ==========================================================================
     REVIEW BAR — Edit -> Save draft -> Preview -> Publish

     Every edit in this panel writes to the draft document immediately, so the
     work is never lost to a closed tab. What "Save draft" adds is a named point
     in the activity log; what "Publish" adds is making the draft live for
     shoppers. The bar reports which of those two has happened.
     ========================================================================== */
  function paintRev() {
    var bar = qs('#adRev');
    if (!bar) return;
    var dirty = CMS.isDirty();
    var changes = CMS.draftChanges();
    bar.hidden = false;
    bar.classList.toggle('is-dirty', dirty);

    var title = qs('#adRevTitle'), sub = qs('#adRevSub');
    if (dirty) {
      title.textContent = changes.length === 1 ? '1 unpublished change' :
        A.num(changes.length) + ' unpublished changes';
      var last = CMS.draft().lastEdit;
      sub.textContent = (changes.slice(0, 3).map(function (c) { return c.label; }).join(' · ') ||
        'Draft edits waiting') + (last ? ' · ' + A.ago(last) : '');
    } else {
      title.textContent = 'Everything is published';
      sub.textContent = 'The live store matches your draft. Version ' +
        (CMS.published().version || 1).toFixed(1) + '.';
    }
    var pv = qs('#adPreview');
    if (pv) {
      var on2 = CMS.previewOn();
      pv.classList.toggle('is-on', on2);
      pv.setAttribute('title', on2 ? 'Preview mode is on' : 'Preview store');
    }
  }

  function openPreview() {
    CMS.setPreview(true);
    /* A separate tab, so the editor keeps its place while the draft is checked. */
    var url = '../index.html#/';
    var tab = w.open(url, 'nukkad-preview');
    if (!tab) { w.location.href = url; return; }
    try { tab.focus(); } catch (e) {}
    info('Preview opened', 'The store tab now shows your draft. Shoppers still see the live version.');
    paintRev();
  }

  function doPublish() {
    if (!CMS.can('themes') && !CMS.can('products')) {
      err('Not allowed', 'Your role cannot publish changes to the store.');
      return Promise.resolve(false);
    }
    var changes = CMS.draftChanges();
    if (!changes.length) { info('Nothing to publish', 'The draft already matches the live store.'); return Promise.resolve(false); }
    return confirm({
      title: 'Publish ' + (changes.length === 1 ? 'this change' : changes.length + ' changes') + '?',
      body: 'Your draft becomes the live store immediately, for every shopper.',
      detail: 'A snapshot of the current live version is saved first, so you can restore it from Themes → Versions.',
      confirm: 'Publish now'
    }).then(function (yes) {
      if (!yes) return false;
      CMS.publish('Published from the review bar');
      paintRev();
      ok('Published', 'The live store is up to date.');
      return true;
    });
  }

  function wireRev() {
    var bar = qs('#adRev');
    if (!bar) return;
    on(bar, 'click', '[data-rev]', function (e, t) {
      var act = t.getAttribute('data-rev');

      if (act === 'save') {
        CMS.touch('Draft saved', CMS.draftChanges().length + ' change(s) held in draft');
        CMS.logActivity('Draft saved', CMS.draftChanges().length + ' change(s) waiting to publish');
        paintRev();
        ok('Draft saved', 'Preview it before you publish.');
        return;
      }
      if (act === 'preview') { openPreview(); return; }
      if (act === 'publish') { doPublish(); return; }

      if (act === 'discard') {
        confirm({
          title: 'Discard your draft changes?',
          body: 'Every unpublished edit is thrown away and the draft goes back to matching the live store.',
          detail: 'This cannot be undone.',
          confirm: 'Discard changes',
          danger: true
        }).then(function (yes) {
          if (!yes) return;
          CMS.discard();
          paintRev();
          buildNav(w.ADMIN ? w.ADMIN.route() : '');
          if (w.ADMIN) w.ADMIN.render(true);
          ok('Draft discarded', 'You are back to the published version.');
        });
      }
    });
  }

  /* ==========================================================================
     GLOBAL SEARCH — products, orders, customers in one box
     ========================================================================== */
  function searchAll(q) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return { products: [], orders: [], customers: [] };
    var out = { products: [], orders: [], customers: [] };

    try {
      CMS.adminProducts().some(function (p) {
        if ((p.name + ' ' + p.brand + ' ' + (p.sku || '') + ' ' + p.id).toLowerCase().indexOf(q) < 0) return false;
        out.products.push(p);
        return out.products.length >= 5;
      });
    } catch (e) {}

    try {
      (NK.orders() || []).some(function (o) {
        var who = (o.address && o.address.name) || '';
        if ((o.id + ' ' + who).toLowerCase().indexOf(q) < 0) return false;
        out.orders.push(o);
        return out.orders.length >= 4;
      });
    } catch (e) {}

    try {
      CMS.customers().some(function (c) {
        if ((c.name + ' ' + c.email).toLowerCase().indexOf(q) < 0) return false;
        out.customers.push(c);
        return out.customers.length >= 4;
      });
    } catch (e) {}
    return out;
  }

  function paintSearch(q) {
    var box = qs('#adSearchRes'), input = qs('#adSearch');
    if (!box) return;
    var r = searchAll(q);
    var total = r.products.length + r.orders.length + r.customers.length;
    if (!q || q.trim().length < 2) { box.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }

    var html = '';
    if (r.products.length) {
      html += '<b>Products</b>' + r.products.map(function (p) {
        var img = (p.photos && p.photos[0]) || (p.images && p.images[0]) || '';
        return "<a href='#/products/" + esc(p.id) + "' role='option'>" +
          (img ? "<img src='" + A.attr(img) + "' alt='' loading='lazy'>" : icon('box')) +
          '<span>' + esc(A.truncate(p.name, 40)) + '</span>' +
          '<small>' + A.money(p.price) + '</small></a>';
      }).join('');
    }
    if (r.orders.length) {
      html += '<b>Orders</b>' + r.orders.map(function (o) {
        return "<a href='#/orders/" + esc(o.id) + "' role='option'>" + icon('orders') +
          '<span>' + esc(o.id) + ' · ' + esc((o.address && o.address.name) || 'Guest') + '</span>' +
          '<small>' + A.money(o.total) + '</small></a>';
      }).join('');
    }
    if (r.customers.length) {
      html += '<b>Customers</b>' + r.customers.map(function (c) {
        return "<a href='#/customers/" + encodeURIComponent(c.email) + "' role='option'>" + icon('users') +
          '<span>' + esc(c.name) + '</span><small>' + A.num(c.orderCount) + ' orders</small></a>';
      }).join('');
    }
    if (!total) {
      html = "<b>No matches</b><a href='#/products' role='option'>" + icon('search') +
        '<span>Nothing found for “' + esc(A.truncate(q, 24)) + '”. Browse products instead.</span></a>';
    }
    box.innerHTML = html;
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function wireSearch() {
    var input = qs('#adSearch'), box = qs('#adSearchRes'), wrap = qs('#adSearchWrap');
    if (!input) return;

    input.addEventListener('input', A.debounce(function () { paintSearch(input.value); }, 180));
    input.addEventListener('focus', function () { if (input.value.trim().length > 1) paintSearch(input.value); });

    /* Arrow keys walk the list; Enter opens the marked row. */
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { box.hidden = true; input.blur(); return; }
      var items = A.qsa('a', box);
      if (!items.length || box.hidden) return;
      var cur = items.findIndex(function (n) { return n.classList.contains('is-cur'); });
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var next = e.key === 'ArrowDown' ? Math.min(items.length - 1, cur + 1) : Math.max(0, cur - 1);
        items.forEach(function (n) { n.classList.remove('is-cur'); });
        items[next].classList.add('is-cur');
        items[next].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && cur >= 0) {
        e.preventDefault();
        items[cur].click();
      }
    });

    on(box, 'click', 'a', function () {
      box.hidden = true;
      input.value = '';
      input.setAttribute('aria-expanded', 'false');
      if (narrow()) wrap.hidden = true;
    });

    d.addEventListener('click', function (e) {
      if (wrap && !wrap.contains(e.target) && e.target.id !== 'adSearchToggle') {
        box.hidden = true;
        input.setAttribute('aria-expanded', 'false');
      }
    });

    /* On a phone the field is a full-width sheet under the topbar, revealed by
       its own button, because a 320px bar cannot hold both. */
    var toggle = qs('#adSearchToggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        var show = wrap.hidden;
        wrap.hidden = !show;
        toggle.setAttribute('aria-expanded', show ? 'true' : 'false');
        if (show) input.focus();
      });
    }
    function syncSearchLayout() {
      if (!toggle) return;
      var small = w.innerWidth <= 720;
      toggle.hidden = !small;
      if (!small) { wrap.hidden = false; toggle.setAttribute('aria-expanded', 'false'); }
      else if (toggle.getAttribute('aria-expanded') !== 'true') wrap.hidden = true;
    }
    syncSearchLayout();
    w.addEventListener('resize', A.debounce(syncSearchLayout, 160));
  }

  /* ==========================================================================
     ACCOUNT MENU + ALERTS
     ========================================================================== */
  function accountMenu() {
    var me = CMS.currentStaff();
    if (!me) return;
    var role = CMS.ROLES[me.role] || { label: me.role };
    modal({
      title: me.name,
      sub: me.email + ' · ' + role.label,
      size: 'sm',
      body:
        "<div class='kv'>" +
          "<div class='kv__r'><dt>Role</dt><dd>" + esc(role.label) + '</dd></div>' +
          "<div class='kv__r'><dt>Signed in</dt><dd>" + esc(A.dtTime(me.lastLogin || Date.now())) + '</dd></div>' +
          "<div class='kv__r'><dt>Permissions</dt><dd>" +
            (role.perms || []).map(function (p) { return "<span class='pill pill--none'>" + esc(p) + '</span>'; }).join(' ') +
          '</dd></div>' +
        '</div>' +
        "<div style='display:grid;gap:8px;margin-top:16px'>" +
          "<button class='abtn abtn--wide' type='button' data-me='password'>" + icon('lock') + ' Change my password</button>' +
          (CMS.can('staff') ? "<a class='abtn abtn--wide' href='#/staff' data-mx>" + icon('staff') + ' Manage staff</a>' : '') +
          "<a class='abtn abtn--wide' href='../index.html' target='_blank' rel='noopener'>" +
            icon('external') + ' Open the storefront</a>' +
        '</div>',
      foot: "<button class='abtn' type='button' data-mx>Close</button>" +
        "<button class='abtn abtn--danger' type='button' data-me='logout'>" + icon('logout') + ' Sign out</button>',
      onMount: function (h) {
        on(h.el, 'click', '[data-me]', function (e, t) {
          var act = t.getAttribute('data-me');
          if (act === 'logout') {
            h.close();
            CMS.logout();
            w.ADMIN.stop();
            return;
          }
          h.close();
          changePassword(me.id);
        });
      }
    });
  }

  function changePassword(id) {
    modal({
      title: 'Change password',
      sub: 'You will stay signed in on this device.',
      size: 'sm',
      body:
        "<div class='lg__msg lg__msg--err' id='cpMsg' hidden></div>" +
        "<div style='display:grid;gap:13px'>" +
          "<label class='f'><span class='f__lab'>Current password</span>" +
            "<span class='pw'><input class='inp' type='password' id='cpOld' autocomplete='current-password'>" +
            "<button class='pw__t' type='button' data-cpt='cpOld' aria-label='Show password'>" + icon('eye') +
            '</button></span></label>' +
          "<label class='f'><span class='f__lab'>New password</span>" +
            "<span class='pw'><input class='inp' type='password' id='cpNew' autocomplete='new-password'>" +
            "<button class='pw__t' type='button' data-cpt='cpNew' aria-label='Show password'>" + icon('eye') +
            '</button></span>' +
            "<span class='pwm'><span class='pwm__t' id='rsMeter'><i></i><i></i><i></i><i></i></span>" +
            "<span id='rsMeterTx'>Use at least 8 characters.</span></span></label>" +
        '</div>',
      foot: "<button class='abtn' type='button' data-mx>Cancel</button>" +
        "<button class='abtn abtn--pri' type='button' data-cpgo>Change password</button>",
      onMount: function (h) {
        on(h.el, 'click', '[data-cpt]', function (e, t) {
          var input = qs('#' + t.getAttribute('data-cpt'));
          var show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          t.innerHTML = icon(show ? 'eyeoff' : 'eye');
          t.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        });
        on(h.el, 'input', '#cpNew', function (e, t) { paintMeter(h.el, t.value); });

        on(h.el, 'click', '[data-cpgo]', function () {
          var oldV = qs('#cpOld').value, newV = qs('#cpNew').value;
          var msg = qs('#cpMsg');
          function fail(text) {
            msg.className = 'lg__msg lg__msg--err';
            msg.innerHTML = icon('alert') + '<span>' + esc(text) + '</span>';
            msg.hidden = false;
          }
          if (newV.length < 8) return fail('Use a new password of at least 8 characters.');
          var me = CMS.staffById(id);
          /* Re-verify the old password by hashing it against the stored salt —
             the stored value is a hash, so there is nothing to read back. */
          CMS.hashPassword(oldV, me.salt).then(function (hash) {
            if (hash !== me.hash) return fail('Your current password is not correct.');
            CMS.setStaffPassword(id, newV).then(function (r) {
              if (!r.ok) return fail(r.msg);
              h.close();
              ok('Password changed', 'Use the new password next time you sign in.');
            });
          });
        });
      }
    });
  }

  /* The bell is a real queue: things that need a person, not a decoration. */
  function alerts() {
    var items = [];
    try {
      var thr = Number(CMS.live().settings.inventory.lowStockThreshold) || 8;
      var lows = CMS.adminProducts().filter(function (p) {
        var t = 0;
        Object.keys(p.stock || {}).forEach(function (s) { t += Number(p.stock[s]) || 0; });
        return t <= thr;
      });
      if (lows.length) {
        items.push({ i: 'stock', kind: 'warn', t: lows.length + ' product(s) low or out of stock',
          s: lows.slice(0, 3).map(function (p) { return p.name; }).join(', '), href: '#/inventory' });
      }
      var pending = (NK.orders() || []).filter(function (o) {
        var st = (CMS.orderMeta(o.id).status || o.status || 'pending').toLowerCase();
        return st === 'pending' || st === 'confirmed';
      });
      if (pending.length) {
        items.push({ i: 'orders', kind: 'info', t: pending.length + ' order(s) waiting to be processed',
          s: 'Oldest: ' + A.ago(pending[pending.length - 1].placed || Date.now()), href: '#/orders' });
      }
      if (CMS.isDirty()) {
        items.push({ i: 'sparkle', kind: 'gold', t: CMS.draftChanges().length + ' unpublished change(s)',
          s: 'Preview them, then publish when they look right.', href: '#/customize' });
      }
    } catch (e) {}

    modal({
      title: 'Alerts',
      sub: items.length ? 'Things that need a decision.' : undefined,
      size: 'sm',
      body: items.length ? "<div class='tl'>" + items.map(function (it) {
        return "<a class='tl__i' href='" + esc(it.href) + "' data-mx>" +
          "<b><span class='pill pill--" + esc(it.kind) + "'>" + esc(it.i === 'stock' ? 'Stock' :
            it.i === 'orders' ? 'Orders' : 'Draft') + '</span> ' + esc(it.t) + '</b>' +
          '<span>' + esc(it.s) + '</span></a>';
      }).join('') + '</div>'
        : "<div class='empty'>" + icon('checkc') + '<b>Nothing needs you</b>' +
          '<p>No low stock, no orders waiting, nothing unpublished.</p></div>'
    });
  }

  w.ASHELL.paintRev = paintRev;
  w.ASHELL.wireRev = wireRev;
  w.ASHELL.doPublish = doPublish;
  w.ASHELL.openPreview = openPreview;
  w.ASHELL.wireSearch = wireSearch;
  w.ASHELL.accountMenu = accountMenu;
  w.ASHELL.changePassword = changePassword;
  w.ASHELL.alerts = alerts;
})(window, document);
