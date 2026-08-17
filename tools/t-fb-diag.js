'use strict';
var H = require('./harness.js');
var Mock = require('./fb-mock.js');
var win = H.win;
var fb = new Mock();
var PATHS = { cms: 'cms', orders: 'orders', reviews: 'reviews', activity: 'activity', shoppers: 'shoppers' };
win.NK_FB = fb.bridge(PATHS);
H.FILES.forEach(H.runFile);
H.loadAdmin();
var CMS = win.NK_CMS, NK = win.NK;
function wait(t){return new Promise(function(r){setTimeout(r,t);});}

(async function(){
  fb.log.length = 0;
  console.log('--- setDoc + publish ---');
  CMS.setDoc('site.name', 'FIREBASE TEST SHOP');
  await wait(60);
  CMS.publish('t');
  await wait(60);
  console.log(fb.log.join('\n'));

  console.log('\n--- placeOrder returns ---');
  var key = NK.placeOrder({
    id:'ORD-X-'+Date.now(), email:'a@b.com', phone:'9', address:{}, items:[{productId:'p',variantId:'M',qty:1,price:1,title:'t',handle:'h'}],
    subtotal:1,shipping:0,discount:0,total:1,status:'confirmed',payment:'cod',paymentRef:null,created:Date.now(),updated:Date.now()
  });
  await wait(60);
  console.log('placeOrder returned:', JSON.stringify(key));
  console.log('log:', fb.log.filter(function(e){return e.indexOf('order')>-1;}).join(' | '));

  console.log('\n--- addReview ---');
  fb.log.length=0;
  NK.addReview('tee-oversized-black', {rating:5,title:'x',body:'y',author:'z',verified:true});
  await wait(60);
  console.log('log:', fb.log.join(' | '));

  console.log('\n--- cartAdd ---');
  fb.log.length=0;
  win.localStorage.setItem('nukkad.device','dev-diag');
  NK.cartAdd('tee-oversized-black','M',2);
  await wait(60);
  console.log('log:', fb.log.join(' | '));
  console.log('shoppers/dev-diag =', JSON.stringify(fb.read('shoppers/dev-diag')));
})();
