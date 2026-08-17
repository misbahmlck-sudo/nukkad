/* Boots the admin the way a browser would: sign in, then check that the
   dashboard is really in the DOM. Run: node tools/t-boot.js */
'use strict';
var H = require('./harness.js');
H.loadAdmin();
var w = H.win, d = H.doc, CMS = w.NK_CMS, ADMIN = w.ADMIN, S = H.stub;

var fails = [];
function check(n, c, detail) { if (!c) fails.push(n + (detail ? ' — ' + detail : '')); }

check('ADMIN exported', !!ADMIN);
check('dashboard view registered', !!(ADMIN && ADMIN.views.dashboard));

CMS.seedStaff().then(function () {
  var owner = CMS.staff()[0];
  console.log('seeded owner: ' + owner.email + '  role ' + owner.role);
  /* the seeded password is what the login screen tells the operator */
  return CMS.login(owner.email, 'nukkad123', false);
}).then(function (res) {
  console.log('login: ' + (res.ok ? 'ok' : 'FAILED — ' + res.msg));
  check('login succeeds', res.ok, res.msg);
  if (!res.ok) return;

  ADMIN.start(res.staff);
  var body = S('#adBody');
  var html = body.innerHTML || '';
  console.log('body length after start(): ' + html.length);

  check('shell revealed', S('#adShell').hidden === false);
  check('auth hidden', S('#adAuth').hidden === true);
  check('dashboard painted', html.indexOf('kgrid') > -1, 'no .kgrid in body');
  check('16 tiles', (html.match(/class='kpi/g) || []).length >= 16,
    (html.match(/class='kpi/g) || []).length + ' tiles');
  check('charts drawn', (html.match(/<svg/g) || []).length >= 4,
    (html.match(/<svg/g) || []).length + ' svgs');
  check('range control', html.indexOf("dr__seg") > -1);
  check('recent orders', html.indexOf('Recent orders') > -1);
  check('no NaN', html.indexOf('NaN') < 0);
  check('no undefined', html.indexOf('undefined') < 0);
  check('trading seeded on start', (w.NK.orders() || []).length > 0,
    (w.NK.orders() || []).length + ' orders');

  /* navigate to analytics the way the router does */
  w.location.hash = '#/analytics';
  ADMIN.render(true);
  var an = S('#adBody').innerHTML || '';
  check('analytics painted', an.indexOf('Sales by product') > -1, 'len ' + an.length);
  check('analytics exports', an.indexOf("data-export") > -1);

  /* an unknown route must say so rather than go blank */
  w.location.hash = '#/nope';
  ADMIN.render(true);
  check('unknown route handled', (S('#adBody').innerHTML || '').indexOf('not found') > -1);

  /* signing out must leave no admin markup behind */
  ADMIN.stop();
  check('body emptied on stop', (S('#adBody').innerHTML || '') === '');
  check('shell hidden on stop', S('#adShell').hidden === true);
  check('preview cleared on stop', CMS.previewOn() === false);

  console.log(fails.length ? '\nFAIL (' + fails.length + '):\n  ' + fails.join('\n  ')
    : '\nboot path ok');
}).catch(function (e) {
  console.log('THREW: ' + e.message + '\n' + e.stack);
});
