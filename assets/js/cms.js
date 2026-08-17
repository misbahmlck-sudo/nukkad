/* ==========================================================================
   NUKKAD — CMS: the single source of truth shared by the storefront and admin.

   Load order matters. This file sits between data.js and store.js:

     data.js   builds the generated catalogue into NK_DATA
     cms.js    folds the admin's saved edits over the top of it
     store.js  indexes what it finds and never knows the difference

   That ordering is the whole design. The storefront keeps reading NK_DATA.PRODUCTS
   exactly as it always has, so no view, filter or sort needed rewriting to make
   the admin work — an edited price is simply the price the catalogue now has.

   Two documents are kept: `published` is what shoppers see, `draft` is what the
   admin is working on. The storefront reads published unless it is running in
   preview mode, which is how Edit -> Save Draft -> Preview -> Publish works
   without a second copy of the site.

   Persistence is localStorage today, but every read and write goes through the
   repository at the bottom of this file, so swapping in a real HTTP backend is
   a change to one object rather than a change to sixty call sites.
   ========================================================================== */
(function (w) {
  'use strict';

  var KEY = 'nukkad.cms.v1';
  var SESSION_KEY = 'nukkad.cms.session';
  var PREVIEW_KEY = 'nukkad.cms.preview';
  var D = w.NK_DATA;

  /* ---------- storage (mirrors store.js so behaviour is consistent) ------- */
  var memory = {};
  var canStore = (function () {
    try { w.localStorage.setItem('__nkc', '1'); w.localStorage.removeItem('__nkc'); return true; }
    catch (e) { return false; }
  })();
  function rawRead(key) {
    if (!canStore) return memory[key] || null;
    try { return w.localStorage.getItem(key); } catch (e) { return null; }
  }
  function rawWrite(key, val) {
    if (!canStore) { memory[key] = val; return; }
    try { w.localStorage.setItem(key, val); } catch (e) { /* quota — keep going */ }
  }

  /* ---------- events ------------------------------------------------------ */
  var listeners = {};
  function on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); return fn; }
  function emit(evt, data) {
    (listeners[evt] || []).forEach(function (fn) { try { fn(data); } catch (e) { console.warn(e); } });
    if (evt !== '*') emit('*', { type: evt, data: data });
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function now() { return Date.now(); }
  function uid(prefix) {
    return (prefix || 'id') + '-' + now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------- default documents ------------------------------------------
     A fresh install has no saved state, so the defaults have to describe the
     site as it already looks. Every value below is read from the running
     stylesheet or markup rather than invented, which is what lets the theme
     editor open on the real design instead of a blank slate.            */

  var THEME_PRESETS = {
    default: {
      name: 'Nukkad Default', base: 'default',
      colors: {
        primary: '#0C3B2E', primaryDark: '#072A20', primaryLight: '#14523E',
        secondary: '#FFB703', secondaryDark: '#E09F00', accent: '#D2461F',
        ink: '#101512', muted: '#6B7671',
        paper: '#FFFFFF', wash: '#F1F1ED', wash2: '#E8E8E1',
        line: '#E2E1D9', line2: '#CFCEC4',
        header: '#FFFFFF', footer: '#101512',
        card: '#FFFFFF', button: '#0C3B2E', buttonHover: '#072A20', buttonText: '#FFFFFF',
        ok: '#1C7A4E', warn: '#9A6206'
      },
      type: {
        display: "'Bricolage Grotesque','Instrument Sans',system-ui,'Segoe UI',sans-serif",
        body: "'Instrument Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
        baseSize: 16, scale: 1, headingWeight: 800, bodyWeight: 400, lineHeight: 1.6,
        headingSpacing: -0.02
      },
      radius: { s: 6, base: 10, l: 16, xl: 22 },
      buttons: { radius: 10, weight: 700, padY: 12, padX: 22, uppercase: false, hover: 'lift' },
      cards: {
        ratio: '3 / 4', radius: 10, shadow: 'soft', showBadge: true,
        showWishlist: true, showQuick: true, showSwatches: true, showRating: true
      },
      layout: { width: 1320, gutter: 40, density: 'comfortable' }
    },
    minimal: {
      name: 'Minimal', base: 'minimal',
      colors: {
        primary: '#1A1A1A', primaryDark: '#000000', primaryLight: '#333333',
        secondary: '#111111', secondaryDark: '#000000', accent: '#666666',
        ink: '#111111', muted: '#8A8A8A',
        paper: '#FFFFFF', wash: '#FAFAFA', wash2: '#F0F0F0',
        line: '#EAEAEA', line2: '#D5D5D5',
        header: '#FFFFFF', footer: '#111111',
        card: '#FFFFFF', button: '#111111', buttonHover: '#000000', buttonText: '#FFFFFF',
        ok: '#2E7D5B', warn: '#8A6A1F'
      },
      type: {
        display: "'Instrument Sans',system-ui,'Segoe UI',sans-serif",
        body: "'Instrument Sans',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
        baseSize: 16, scale: 1, headingWeight: 600, bodyWeight: 400, lineHeight: 1.7,
        headingSpacing: -0.01
      },
      radius: { s: 0, base: 0, l: 0, xl: 0 },
      buttons: { radius: 0, weight: 600, padY: 13, padX: 26, uppercase: true, hover: 'fade' },
      cards: { ratio: '3 / 4', radius: 0, shadow: 'none', showBadge: true,
        showWishlist: true, showQuick: false, showSwatches: true, showRating: false },
      layout: { width: 1240, gutter: 44, density: 'airy' }
    },
    luxury: {
      name: 'Luxury', base: 'luxury',
      colors: {
        primary: '#1B2A2F', primaryDark: '#0E1A1E', primaryLight: '#2C4149',
        secondary: '#C6A15B', secondaryDark: '#A9863F', accent: '#8C5B3F',
        ink: '#14191B', muted: '#6E767A',
        paper: '#FCFBF8', wash: '#F4F1EA', wash2: '#EAE5DA',
        line: '#E0DACC', line2: '#C9C1AE',
        header: '#FCFBF8', footer: '#14191B',
        card: '#FFFFFF', button: '#1B2A2F', buttonHover: '#0E1A1E', buttonText: '#FCFBF8',
        ok: '#3F7A5E', warn: '#96702B'
      },
      type: {
        display: "'Bricolage Grotesque',Georgia,'Times New Roman',serif",
        body: "'Instrument Sans',system-ui,'Segoe UI',sans-serif",
        baseSize: 16, scale: 1.05, headingWeight: 500, bodyWeight: 400, lineHeight: 1.75,
        headingSpacing: 0.01
      },
      radius: { s: 2, base: 4, l: 6, xl: 8 },
      buttons: { radius: 4, weight: 600, padY: 14, padX: 30, uppercase: true, hover: 'glow' },
      cards: { ratio: '4 / 5', radius: 4, shadow: 'soft', showBadge: false,
        showWishlist: true, showQuick: true, showSwatches: true, showRating: true },
      layout: { width: 1360, gutter: 48, density: 'airy' }
    },
    streetwear: {
      name: 'Streetwear', base: 'streetwear',
      colors: {
        primary: '#101512', primaryDark: '#000000', primaryLight: '#2A322C',
        secondary: '#D6FF3D', secondaryDark: '#B9E016', accent: '#FF4D2E',
        ink: '#0B0D0B', muted: '#6F7A72',
        paper: '#FFFFFF', wash: '#F2F3EE', wash2: '#E4E7DE',
        line: '#DEE1D8', line2: '#C3C8BA',
        header: '#101512', footer: '#0B0D0B',
        card: '#FFFFFF', button: '#101512', buttonHover: '#D6FF3D', buttonText: '#FFFFFF',
        ok: '#1C7A4E', warn: '#9A6206'
      },
      type: {
        display: "'Bricolage Grotesque','Arial Black',system-ui,sans-serif",
        body: "'Instrument Sans',system-ui,'Segoe UI',sans-serif",
        baseSize: 16, scale: 1, headingWeight: 800, bodyWeight: 500, lineHeight: 1.55,
        headingSpacing: -0.035
      },
      radius: { s: 3, base: 6, l: 10, xl: 14 },
      buttons: { radius: 999, weight: 800, padY: 13, padX: 26, uppercase: true, hover: 'lift' },
      cards: { ratio: '1 / 1', radius: 6, shadow: 'hard', showBadge: true,
        showWishlist: true, showQuick: true, showSwatches: true, showRating: true },
      layout: { width: 1400, gutter: 36, density: 'compact' }
    },
    fashion: {
      name: 'Fashion', base: 'fashion',
      colors: {
        primary: '#7A2E4E', primaryDark: '#5C1F3A', primaryLight: '#9A456A',
        secondary: '#F2B8C6', secondaryDark: '#D993A6', accent: '#E4572E',
        ink: '#1F1519', muted: '#7B6B72',
        paper: '#FFFDFD', wash: '#FBF3F5', wash2: '#F4E5EA',
        line: '#EEDCE2', line2: '#DCC2CC',
        header: '#FFFDFD', footer: '#1F1519',
        card: '#FFFFFF', button: '#7A2E4E', buttonHover: '#5C1F3A', buttonText: '#FFFFFF',
        ok: '#2F7D57', warn: '#9A6206'
      },
      type: {
        display: "'Bricolage Grotesque','Instrument Sans',system-ui,sans-serif",
        body: "'Instrument Sans',system-ui,'Segoe UI',sans-serif",
        baseSize: 16, scale: 1.02, headingWeight: 700, bodyWeight: 400, lineHeight: 1.65,
        headingSpacing: -0.015
      },
      radius: { s: 8, base: 14, l: 22, xl: 30 },
      buttons: { radius: 999, weight: 700, padY: 12, padX: 24, uppercase: false, hover: 'lift' },
      cards: { ratio: '3 / 4', radius: 18, shadow: 'soft', showBadge: true,
        showWishlist: true, showQuick: true, showSwatches: true, showRating: true },
      layout: { width: 1300, gutter: 40, density: 'comfortable' }
    }
  };

  /* The logo is drawn rather than uploaded so a fresh install has a real mark
     with no binary asset. Admin uploads replace it with a data URL. */
  function defaultLogo(word, primary, secondary) {
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' width='32' height='32'>" +
      "<rect width='32' height='32' rx='7' fill='" + (primary || '#0C3B2E') + "'/>" +
      "<path d='M8 24V8h4l8 10V8h4v16h-4L12 14v10z' fill='" + (secondary || '#FFB703') + "'/></svg>";
    return 'data:image/svg+xml,' + encodeURIComponent(svg).replace(/'/g, '%27');
  }

  function defaultBranding() {
    return {
      siteName: 'NUKKAD',
      storeName: 'NUKKAD Retail Pvt Ltd',
      tagline: 'Streetwear from the corner you grew up on',
      description: 'NUKKAD is an Indian streetwear label built for the corner you grew up on. ' +
        'Oversized tees, hoodies, denim, co-ords and accessories with free shipping over Rs 999.',
      logo: '', logoWidth: 32, favicon: '',
      email: 'help@nukkad.example', phone: '+91 80 4718 2200',
      address: '4th Floor, Kasturi House, 12 Residency Road, Bengaluru 560025',
      social: [
        { label: 'Instagram', url: 'https://instagram.com' },
        { label: 'YouTube', url: 'https://youtube.com' },
        { label: 'Pinterest', url: 'https://pinterest.com' },
        { label: 'Threads', url: 'https://threads.net' }
      ]
    };
  }

  function defaultSeo() {
    return {
      title: 'NUKKAD — Streetwear, Oversized Tees & Everyday Fits',
      description: 'NUKKAD is an Indian streetwear label built for the corner you grew up on. ' +
        'Oversized tees, hoodies, denim, co-ords and accessories with free shipping over Rs 999.',
      keywords: 'streetwear india, oversized t-shirts, hoodies, mens fashion, womens fashion',
      ogImage: '', canonical: '', slug: ''
    };
  }

  function defaultSettings() {
    return {
      store: { currency: 'INR', currencySymbol: '₹', timezone: 'Asia/Kolkata',
        language: 'en-IN', weightUnit: 'kg' },
      checkout: { guestCheckout: true, accountRequired: false, minOrder: 0, maxOrder: 200000,
        phoneRequired: true, orderNotes: true },
      shipping: { fee: 79, freeThreshold: 999, codFee: 49, etaDays: 5,
        zones: [
          { id: uid('zone'), name: 'Metro cities', pins: '110, 400, 560, 600, 700', fee: 49, days: 3 },
          { id: uid('zone'), name: 'Rest of India', pins: '*', fee: 79, days: 6 }
        ] },
      tax: { gstRate: 5, gstRateAbove: 12, threshold: 1000, inclusive: true,
        label: 'GST', gstin: '29AABCN1234M1ZR' },
      payments: [
        { id: 'upi', label: 'UPI', enabled: true, provider: 'Razorpay', mode: 'test', keyId: '', note: 'Google Pay, PhonePe, Paytm' },
        { id: 'card', label: 'Card', enabled: true, provider: 'Stripe', mode: 'test', keyId: '', note: 'Visa, Mastercard, RuPay, Amex' },
        { id: 'netbanking', label: 'Net Banking', enabled: true, provider: 'Razorpay', mode: 'test', keyId: '', note: '50+ banks' },
        { id: 'cod', label: 'Cash on Delivery', enabled: true, provider: 'In-house', mode: 'live', keyId: '', note: 'Extra fee applies' }
      ],
      /* These keys are the storefront's own filter-group and sort keys (see
         NK.SORTS and the fgrp() calls in views.js). They are not a parallel
         naming scheme: a setting whose key does not match the thing it gates
         would switch nothing off, which is the whole failure this document
         exists to avoid. */
      filters: {
        cat: true, subs: true, price: true, sizes: true, colors: true,
        rating: true, discount: true, brands: true, more: true
      },
      sorts: {
        recommended: true, popular: true, newest: true, plow: true,
        phigh: true, rating: true, discount: true
      },
      search: {
        suggestions: ['oversized tee', 'cargo pants', 'hoodie', 'co-ord set', 'denim jacket', 'crossbody bag'],
        minChars: 2, showProducts: true, showRecent: true, maxResults: 6
      },
      inventory: { lowStockThreshold: 8, trackInventory: true, allowBackorder: false,
        hideOutOfStock: false }
    };
  }

  /* The homepage builder edits this list, and views.js renders from it. Keys
     match the section functions that already exist, so the builder reorders
     real sections rather than a parallel set of fakes. */
  function defaultHomepage() {
    return [
      { id: uid('sec'), key: 'hero', name: 'Hero carousel', visible: true, locked: false,
        settings: { autoplay: true, interval: 6000 } },
      { id: uid('sec'), key: 'trust', name: 'Trust strip', visible: true, locked: false, settings: {} },
      { id: uid('sec'), key: 'categories', name: 'Shop by category', visible: true, locked: false,
        settings: { heading: 'Shop by category', eyebrow: 'Departments' } },
      { id: uid('sec'), key: 'newArrivals', name: 'New arrivals', visible: true, locked: false,
        settings: { heading: 'New this week', eyebrow: 'Just landed', limit: 8, cta: 'View all', ctaHref: '#/c/men?sort=latest' } },
      { id: uid('sec'), key: 'promoSplit', name: 'Promotional banners', visible: true, locked: false, settings: {} },
      { id: uid('sec'), key: 'bestSellers', name: 'Best sellers', visible: true, locked: false,
        settings: { heading: 'Best sellers', eyebrow: 'Most loved', limit: 8, cta: 'View all', ctaHref: '#/c/men?sort=popular' } },
      { id: uid('sec'), key: 'deals', name: 'Deal of the day', visible: true, locked: false,
        settings: { heading: 'Ends tonight', eyebrow: 'Deal of the day', limit: 8 } },
      { id: uid('sec'), key: 'trending', name: 'Trending now', visible: true, locked: false,
        settings: { heading: 'Trending now', eyebrow: 'Moving fast', limit: 8 } },
      { id: uid('sec'), key: 'collections', name: 'Featured collections', visible: true, locked: false,
        settings: { heading: 'Collections', eyebrow: 'Curated' } },
      { id: uid('sec'), key: 'story', name: 'Brand story', visible: true, locked: false,
        settings: { heading: 'Built on the corner', body: 'Every drop starts as a sketch on a chai-stained notebook.' } },
      { id: uid('sec'), key: 'testimonials', name: 'Customer reviews', visible: true, locked: false,
        settings: { heading: 'What people say', eyebrow: 'Reviews' } },
      { id: uid('sec'), key: 'brands', name: 'Brand logos', visible: true, locked: false, settings: {} },
      { id: uid('sec'), key: 'app', name: 'App promo', visible: true, locked: false,
        settings: { heading: 'Get the NUKKAD app' } },
      { id: uid('sec'), key: 'newsletter', name: 'Newsletter', visible: true, locked: false,
        settings: { heading: 'Join the list', body: 'First look at drops, plus Rs 200 off your first order.' } }
    ];
  }

  function defaultBanners() {
    var day = 86400000, t = now();
    return [
      { id: uid('ban'), title: 'The Monsoon Drop', subtitle: 'Oversized tees, cargo pants and rain-ready layers.',
        eyebrow: 'New season', cta: 'Shop the drop', ctaHref: '#/c/men',
        image: '', mobileImage: '', a: '#0C3B2E', b: '#14523E', accent: '#FFB703',
        placement: 'hero', enabled: true, start: t - day, end: t + 60 * day, order: 0, seed: 'hero-1' },
      { id: uid('ban'), title: 'Everyday Essentials', subtitle: 'Build the base. Tees, joggers and everything between.',
        eyebrow: 'Core range', cta: 'Shop essentials', ctaHref: '#/c/women',
        image: '', mobileImage: '', a: '#D2461F', b: '#A83615', accent: '#FFE8C7',
        placement: 'hero', enabled: true, start: t - day, end: t + 60 * day, order: 1, seed: 'hero-2' },
      { id: uid('ban'), title: 'Up to 50% off', subtitle: 'End of season markdowns across every department.',
        eyebrow: 'Sale', cta: 'Shop sale', ctaHref: '#/offers',
        image: '', mobileImage: '', a: '#101512', b: '#2A322C', accent: '#FFB703',
        placement: 'hero', enabled: true, start: t - day, end: t + 60 * day, order: 2, seed: 'hero-3' },
      { id: uid('ban'), title: 'Co-ord sets', subtitle: 'Two pieces, one decision.',
        eyebrow: 'Editor pick', cta: 'Explore', ctaHref: '#/c/women',
        image: '', mobileImage: '', a: '#14523E', b: '#0C3B2E', accent: '#FFB703',
        placement: 'promo', enabled: true, start: t - day, end: t + 60 * day, order: 0, seed: 'promo-1' },
      { id: uid('ban'), title: 'Free shipping over ₹999', subtitle: 'Every order, every pin code.',
        eyebrow: 'Always on', cta: 'Start shopping', ctaHref: '#/c/men',
        image: '', mobileImage: '', a: '#FFB703', b: '#E09F00', accent: '#101512',
        placement: 'promo', enabled: true, start: t - day, end: t + 60 * day, order: 1, seed: 'promo-2' }
    ];
  }

  function defaultAnnouncements() {
    return [
      { id: uid('ann'), text: 'Free shipping on orders over ₹999', href: '#/info/shipping', enabled: true },
      { id: uid('ann'), text: 'Easy 15-day returns', href: '#/info/returns', enabled: true },
      { id: uid('ann'), text: 'Use CORNER15 for 15% off', href: '#/offers', enabled: true }
    ];
  }

  function defaultCollections() {
    return [
      { id: uid('col'), slug: 'new-arrivals', name: 'New Arrivals', description: 'Fresh off the line this week.',
        rule: 'auto-new', productIds: [], enabled: true, featured: true, image: '', order: 0,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'best-sellers', name: 'Best Sellers', description: 'The pieces that keep selling out.',
        rule: 'auto-best', productIds: [], enabled: true, featured: true, image: '', order: 1,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'trending', name: 'Trending', description: 'Moving fastest right now.',
        rule: 'auto-trending', productIds: [], enabled: true, featured: true, image: '', order: 2,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'sale', name: 'Sale', description: 'Everything currently marked down.',
        rule: 'auto-sale', productIds: [], enabled: true, featured: true, image: '', order: 3,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'summer', name: 'Summer Collection', description: 'Lightweight cotton and linen for the heat.',
        rule: 'manual', productIds: [], enabled: true, featured: false, image: '', order: 4,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'winter', name: 'Winter Collection', description: 'Heavier knits, hoodies and layers.',
        rule: 'manual', productIds: [], enabled: true, featured: false, image: '', order: 5,
        seo: { title: '', description: '', keywords: '' } },
      { id: uid('col'), slug: 'premium', name: 'Premium Collection', description: 'Considered fabrics, elevated cuts.',
        rule: 'manual', productIds: [], enabled: true, featured: false, image: '', order: 6,
        seo: { title: '', description: '', keywords: '' } }
    ];
  }

  /* Categories mirror the generated taxonomy so the admin edits the real thing.
     Only presentation and ordering live here; the product-to-category link stays
     on the product itself. */
  function defaultCategories() {
    return (D && D.TAXONOMY ? D.TAXONOMY : []).map(function (c, i) {
      return {
        slug: c.slug, name: c.name, tagline: c.tagline || '', description: '',
        image: '', banner: '', enabled: true, order: i, showInNav: true,
        seo: { title: '', description: '', keywords: '' },
        subs: (c.subs || []).map(function (s, j) {
          return { slug: s.slug, name: s.name, enabled: true, order: j, image: '',
            description: '', seo: { title: '', description: '', keywords: '' } };
        })
      };
    });
  }

  function defaultNavigation() {
    var cats = (D && D.TAXONOMY ? D.TAXONOMY : []).map(function (c) {
      return { id: uid('nav'), label: c.name, url: '#/c/' + c.slug, mega: true, children: [] };
    });
    return {
      header: cats.concat([
        { id: uid('nav'), label: 'Offers', url: '#/offers', mega: false, hot: true, children: [] }
      ]),
      footer: [
        { id: uid('nav'), label: 'Shop', url: '', mega: false, children: [
          { id: uid('nav'), label: 'Men', url: '#/c/men', children: [] },
          { id: uid('nav'), label: 'Women', url: '#/c/women', children: [] },
          { id: uid('nav'), label: 'Accessories', url: '#/c/accessories', children: [] },
          { id: uid('nav'), label: 'Offers', url: '#/offers', children: [] }
        ] },
        { id: uid('nav'), label: 'Help', url: '', mega: false, children: [
          { id: uid('nav'), label: 'Shipping', url: '#/info/shipping', children: [] },
          { id: uid('nav'), label: 'Returns', url: '#/info/returns', children: [] },
          { id: uid('nav'), label: 'Size guide', url: '#/info/size-guide', children: [] },
          { id: uid('nav'), label: 'Track order', url: '#/track', children: [] }
        ] },
        { id: uid('nav'), label: 'Company', url: '', mega: false, children: [
          { id: uid('nav'), label: 'About', url: '#/info/about', children: [] },
          { id: uid('nav'), label: 'Contact', url: '#/info/contact', children: [] },
          { id: uid('nav'), label: 'Privacy', url: '#/info/privacy', children: [] },
          { id: uid('nav'), label: 'Terms', url: '#/info/terms', children: [] }
        ] }
      ]
    };
  }

  function defaultDoc() {
    return {
      version: 1,
      theme: clone(THEME_PRESETS.default),
      themeId: 'default',
      branding: defaultBranding(),
      seo: defaultSeo(),
      settings: defaultSettings(),
      homepage: defaultHomepage(),
      banners: defaultBanners(),
      announcements: defaultAnnouncements(),
      categories: defaultCategories(),
      collections: defaultCollections(),
      navigation: defaultNavigation(),
      /* Product edits are stored as a sparse overlay keyed by product id, not as
         a full copy of the catalogue. 338 generated products stay generated;
         only what the admin actually touched is persisted. */
      productOverrides: {},
      productOrder: [],
      newProducts: [],
      deletedProducts: [],
      coupons: (D && D.COUPONS ? clone(D.COUPONS) : []).map(function (c) {
        return {
          id: uid('cpn'), code: c.code, type: c.type, value: c.value,
          minOrder: c.minOrder, maxDiscount: c.maxDiscount, label: c.label,
          starts: now() - 86400000, expires: c.expires, limit: c.limit,
          perCustomer: 1, active: c.active !== false,
          appliesTo: 'all', productIds: [], categorySlugs: [],
          firstOrderOnly: false, freeShipping: false, buyX: 0, getY: 0, used: 0
        };
      })
    };
  }

  /* ---------- document state ---------------------------------------------- */
  var DB = null;

  function freshDB() {
    var pub = defaultDoc();
    return {
      published: pub,
      draft: clone(pub),
      dirty: false,
      snapshots: [],
      activity: [],
      staff: [],
      themes: [],
      customers: {},
      orderMeta: {},
      stockLog: [],
      installed: now()
    };
  }

  function load() {
    var raw = rawRead(KEY);
    if (!raw) { DB = freshDB(); persist(); return DB; }
    try {
      var parsed = JSON.parse(raw);
      /* A saved document from an older build may be missing keys added since.
         Filling them from defaults keeps an upgrade from wiping the store. */
      var base = freshDB();
      Object.keys(base).forEach(function (k) {
        if (parsed[k] === undefined || parsed[k] === null) parsed[k] = base[k];
      });
      ['published', 'draft'].forEach(function (side) {
        var d = parsed[side] || {}, bd = base[side];
        Object.keys(bd).forEach(function (k) {
          if (d[k] === undefined || d[k] === null) d[k] = clone(bd[k]);
        });
        parsed[side] = d;
      });
      DB = parsed;
    } catch (e) { DB = freshDB(); }
    return DB;
  }

  function persist() {
    rawWrite(KEY, JSON.stringify(DB));
    /* Firebase is a mirror of this write, not a replacement for it. See the
       remote-sync block at the end of this file: localStorage stays the copy
       the UI paints from, so no screen has to wait on a socket. */
    mirror();
  }

  load();

  /* ---------- preview mode ------------------------------------------------
     The storefront reads the draft only while previewing. sessionStorage keeps
     that scoped to the tab the admin opened, so a shopper in another tab is
     never shown unpublished work. */
  /* Cached deliberately. live() calls previewOn(), and once the storefront reads
     its shipping and currency settings through live(), this runs on every call
     to money() — hundreds of times per render. sessionStorage is per-tab, so the
     value can only change from this document, which means setPreview() below is
     the only thing that has to keep the cache honest. */
  var previewFlag = null;
  function previewOn() {
    if (previewFlag === null) {
      try { previewFlag = w.sessionStorage.getItem(PREVIEW_KEY) === '1'; }
      catch (e) { previewFlag = false; }
    }
    return previewFlag;
  }
  function setPreview(flag) {
    var was = previewOn();
    previewFlag = !!flag;
    try {
      if (flag) w.sessionStorage.setItem(PREVIEW_KEY, '1');
      else w.sessionStorage.removeItem(PREVIEW_KEY);
    } catch (e) { /* private mode */ }
    if (previewOn() === was) return;
    /* Flipping the flag changes which document live() returns, so the catalogue
       has to be rebuilt here. Without this, entering preview only takes effect
       on the next page load — which is invisible when the customizer swaps the
       preview frame's src, and plainly wrong when it does not. */
    applyOverlay();
    emit('preview', { on: previewOn() });
  }

  /* live() is what the storefront reads; draft() is what the admin edits. */
  function live() { return previewOn() ? DB.draft : DB.published; }
  function draft() { return DB.draft; }
  function published() { return DB.published; }
  function isDirty() { return !!DB.dirty; }

  function touch(summary, detail, actor) {
    DB.dirty = true;
    if (summary) logActivity(summary, detail, actor);
    persist();
    emit('draft', { summary: summary });
  }

  /* ---------- activity log ------------------------------------------------ */
  function logActivity(action, detail, actor) {
    DB.activity.unshift({
      id: uid('act'), at: now(),
      who: actor || (currentStaff() ? currentStaff().name : 'System'),
      whoEmail: actor ? '' : (currentStaff() ? currentStaff().email : ''),
      action: action, detail: detail || ''
    });
    if (DB.activity.length > 500) DB.activity.length = 500;
    persist();
    /* The log is the one branch that is genuinely append-only, so it is the one
       that wants push() rather than being carried inside the document mirror.
       Two admins acting at the same moment both keep their entry; a whole-array
       write would have let the slower one erase the faster one's. */
    pushActivity(DB.activity[0]);
    emit('activity', {});
  }

  /* Kept out of FB_BRANCHES on purpose — see the comment in logActivity. */
  function pushActivity(row) {
    var F = fb();
    if (!F || !row || hydrating) return;
    F.push(F.PATHS.activity, F.clean(row)).catch(function (e) {
      console.warn('[nukkad] activity entry did not reach Firebase: ' + e.message);
    });
  }

  /* Entries written by another device, merged in by id. Sorted newest-first to
     match what activity() already promises its callers. */
  function adoptActivity(remote) {
    if (!remote) return;
    var have = {};
    DB.activity.forEach(function (r) { have[r.id] = 1; });
    var added = 0;
    Object.keys(remote).forEach(function (k) {
      var row = remote[k];
      if (!row || !row.id || have[row.id]) return;
      have[row.id] = 1; DB.activity.push(row); added++;
    });
    if (!added) return;
    DB.activity.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    if (DB.activity.length > 500) DB.activity.length = 500;
    hydrating = true; rawWrite(KEY, JSON.stringify(DB)); hydrating = false;
    emit('activity', {});
  }
  function activity(limit) { return DB.activity.slice(0, limit || DB.activity.length); }
  function clearActivity() { DB.activity = []; persist(); emit('activity', {}); }

  /* ---------- publish / discard / snapshots -------------------------------- */
  function publish(note) {
    var v = (DB.published.version || 1);
    DB.draft.version = v + 1;
    DB.snapshots.unshift({
      id: uid('snap'), at: now(), version: v,
      label: 'v' + v.toFixed(1).replace('.0', '.0'),
      note: 'Auto-snapshot before publishing v' + (v + 1),
      who: currentStaff() ? currentStaff().name : 'System',
      doc: clone(DB.published), auto: true
    });
    if (DB.snapshots.length > 40) DB.snapshots.length = 40;
    DB.published = clone(DB.draft);
    DB.dirty = false;
    persist();
    /* Publishing is the moment the shop changes. Rebuild before the events fire
       so anything listening for 'publish' already sees the new catalogue. */
    applyOverlay();
    logActivity('Published changes', note || ('Version ' + DB.published.version + ' is now live'));
    emit('publish', { version: DB.published.version });
    emit('draft', {});
    return DB.published.version;
  }

  function discard() {
    DB.draft = clone(DB.published);
    DB.dirty = false;
    persist();
    applyOverlay();
    logActivity('Discarded draft', 'Draft reset to the published version');
    emit('draft', {});
    emit('publish', {});
  }

  function snapshot(label, note) {
    var s = {
      id: uid('snap'), at: now(), version: DB.draft.version || 1,
      label: label || ('Snapshot ' + new Date().toLocaleDateString('en-IN')),
      note: note || '', who: currentStaff() ? currentStaff().name : 'System',
      doc: clone(DB.draft), auto: false
    };
    DB.snapshots.unshift(s);
    if (DB.snapshots.length > 40) DB.snapshots.length = 40;
    persist();
    logActivity('Created snapshot', s.label);
    emit('snapshots', {});
    return s;
  }
  function snapshots() { return DB.snapshots; }
  function snapshotById(id) {
    for (var i = 0; i < DB.snapshots.length; i++) if (DB.snapshots[i].id === id) return DB.snapshots[i];
    return null;
  }
  function restoreSnapshot(id) {
    var s = snapshotById(id);
    if (!s) return false;
    DB.draft = clone(s.doc);
    DB.dirty = true;
    persist();
    logActivity('Restored snapshot', s.label + ' restored into the draft');
    emit('draft', {});
    return true;
  }
  function deleteSnapshot(id) {
    var n = DB.snapshots.length;
    DB.snapshots = DB.snapshots.filter(function (s) { return s.id !== id; });
    if (DB.snapshots.length !== n) { persist(); logActivity('Deleted snapshot', ''); emit('snapshots', {}); return true; }
    return false;
  }
  function publishSnapshot(id) {
    var s = snapshotById(id);
    if (!s) return false;
    DB.draft = clone(s.doc);
    publish('Published from snapshot ' + s.label);
    return true;
  }

  /* Compares two documents field by field so the version screen can say what
     actually differs rather than just that something did. */
  function diffDocs(a, b) {
    var out = [];
    function walk(x, y, path) {
      if (x === y) return;
      var tx = Object.prototype.toString.call(x), ty = Object.prototype.toString.call(y);
      if (tx !== ty) { out.push({ path: path, from: summarise(x), to: summarise(y) }); return; }
      if (tx === '[object Object]') {
        var keys = {};
        Object.keys(x || {}).forEach(function (k) { keys[k] = 1; });
        Object.keys(y || {}).forEach(function (k) { keys[k] = 1; });
        Object.keys(keys).forEach(function (k) { walk(x ? x[k] : undefined, y ? y[k] : undefined, path ? path + '.' + k : k); });
        return;
      }
      if (tx === '[object Array]') {
        if (x.length !== y.length) { out.push({ path: path, from: x.length + ' items', to: y.length + ' items' }); return; }
        for (var i = 0; i < x.length; i++) walk(x[i], y[i], path + '[' + i + ']');
        return;
      }
      if (x !== y) out.push({ path: path, from: summarise(x), to: summarise(y) });
    }
    function summarise(v) {
      if (v === undefined) return '—';
      if (v === null) return 'none';
      var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return s.length > 60 ? s.slice(0, 57) + '…' : s;
    }
    walk(a, b, '');
    return out;
  }
  function draftChanges() { return diffDocs(DB.published, DB.draft); }

  /* ---------- product overlay ---------------------------------------------
     applyOverlay rebuilds NK_DATA.PRODUCTS from the generated catalogue plus
     the admin's edits. store.js indexes whatever this leaves behind, so the
     storefront picks up admin changes with no knowledge of the CMS at all. */
  var GENERATED = null;

  function derive(p) {
    /* Price, MRP and discount have to stay consistent no matter which one the
       admin typed, and totalStock has to match the per-size map the variant
       editor writes. Deriving both here means no screen can save a product
       whose badge disagrees with its price. */
    p.price = Math.max(0, Math.round(Number(p.price) || 0));
    p.mrp = Math.max(p.price, Math.round(Number(p.mrp) || p.price));
    p.discount = p.mrp > 0 ? Math.round((1 - p.price / p.mrp) * 100) : 0;
    var stock = p.stock || {};
    var total = 0;
    Object.keys(stock).forEach(function (k) { total += Math.max(0, Number(stock[k]) || 0); });
    p.totalStock = total;
    if (!p._hay) {
      p._hay = (p.name + ' ' + p.brand + ' ' + (p.catName || '') + ' ' + (p.subName || '') + ' ' +
        (p.kind || '') + ' ' + (p.fabric || '') + ' ' + (p.fit || '') + ' ' +
        (p.colors || []).map(function (c) { return c.name + ' ' + c.fam; }).join(' ') + ' ' +
        (p.tags || []).join(' ')).toLowerCase();
    }
    return p;
  }

  function applyOverlay() {
    if (!D) return;
    if (!GENERATED) GENERATED = D.PRODUCTS.slice();
    var doc = live();
    var over = doc.productOverrides || {};
    var dead = {};
    (doc.deletedProducts || []).forEach(function (id) { dead[id] = 1; });

    var out = [];
    GENERATED.forEach(function (base) {
      if (dead[base.id]) return;
      var patch = over[base.id];
      if (!patch) { out.push(base); return; }
      var merged = clone(base);
      Object.keys(patch).forEach(function (k) { merged[k] = clone(patch[k]); });
      merged._hay = '';
      out.push(derive(merged));
    });
    (doc.newProducts || []).forEach(function (p) {
      if (dead[p.id]) return;
      var np = clone(p);
      var patch = over[p.id];
      if (patch) Object.keys(patch).forEach(function (k) { np[k] = clone(patch[k]); });
      np._hay = '';
      out.push(derive(np));
    });

    /* Unpublished and archived products stay out of the shopper's catalogue but
       remain visible to the admin, which is what "draft product" has to mean. */
    var visible = out.filter(function (p) {
      return p.status === undefined || p.status === 'active';
    });

    D.PRODUCTS.length = 0;
    Array.prototype.push.apply(D.PRODUCTS, visible);
    D.ALL_PRODUCTS = out;
    if (w.NK && w.NK.reindex) w.NK.reindex();
    emit('catalog', { count: visible.length });
  }

  /* adminProducts() is the unfiltered view: drafts, archived, everything. */
  function adminProducts() {
    if (!GENERATED) GENERATED = D.PRODUCTS.slice();
    var doc = draft();
    var over = doc.productOverrides || {};
    var dead = {};
    (doc.deletedProducts || []).forEach(function (id) { dead[id] = 1; });
    var out = [];
    GENERATED.forEach(function (base) {
      if (dead[base.id]) return;
      var patch = over[base.id];
      if (!patch) { var c = clone(base); c.status = c.status || 'active'; out.push(c); return; }
      var merged = clone(base);
      Object.keys(patch).forEach(function (k) { merged[k] = clone(patch[k]); });
      merged.status = merged.status || 'active';
      merged._hay = '';
      out.push(derive(merged));
    });
    (doc.newProducts || []).forEach(function (p) {
      if (dead[p.id]) return;
      var np = clone(p);
      var patch = over[p.id];
      if (patch) Object.keys(patch).forEach(function (k) { np[k] = clone(patch[k]); });
      np.status = np.status || 'draft';
      np._hay = '';
      out.push(derive(np));
    });
    return out;
  }

  function adminProduct(id) {
    var list = adminProducts();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function isGenerated(id) {
    if (!GENERATED) return false;
    for (var i = 0; i < GENERATED.length; i++) if (GENERATED[i].id === id) return true;
    return false;
  }

  /* Only fields that actually differ from the generated original are stored, so
     the overlay stays small and a later catalogue regeneration still flows
     through for everything the admin never touched. */
  function saveProduct(id, patch, note) {
    var doc = draft();
    var gen = null;
    if (GENERATED) for (var i = 0; i < GENERATED.length; i++) if (GENERATED[i].id === id) gen = GENERATED[i];

    if (gen) {
      var over = doc.productOverrides[id] || {};
      Object.keys(patch).forEach(function (k) {
        var same = JSON.stringify(patch[k]) === JSON.stringify(gen[k]);
        if (same) delete over[k]; else over[k] = clone(patch[k]);
      });
      if (Object.keys(over).length) doc.productOverrides[id] = over;
      else delete doc.productOverrides[id];
    } else {
      var found = false;
      doc.newProducts = (doc.newProducts || []).map(function (p) {
        if (p.id !== id) return p;
        found = true;
        Object.keys(patch).forEach(function (k) { p[k] = clone(patch[k]); });
        return derive(p);
      });
      if (!found) return null;
    }
    touch('Product edited', note || (adminProduct(id) || {}).name || id);
    applyOverlay();
    return adminProduct(id);
  }

  function createProduct(data) {
    var doc = draft();
    var id = 'nk-' + (9000 + (doc.newProducts || []).length + Math.floor(Math.random() * 900));
    var cat = (doc.categories || [])[0] || { slug: 'men', name: 'Men', subs: [] };
    var sub = (cat.subs || [])[0] || { slug: 't-shirts', name: 'T-Shirts' };
    var p = derive(Object.assign({
      id: id, name: 'Untitled product', brand: 'NUKKAD',
      cat: cat.slug, catName: cat.name, sub: sub.slug, subName: sub.name,
      kind: 'tee', price: 999, mrp: 1499, discount: 0,
      rating: 0, ratingCount: 0,
      sizes: ['S', 'M', 'L', 'XL'],
      stock: { S: 10, M: 10, L: 10, XL: 10 },
      colors: [{ key: 'black', name: 'Black', hex: '#141414', fam: 'Black' }],
      print: 'none', slogan: '', fabric: '100% Cotton', fit: 'Regular fit',
      care: ['Machine wash cold'], isNew: true, isBest: false,
      popularity: 0, added: now(), sku: 'NK' + id.replace('nk-', '') + '-NEW',
      origin: 'Made in India', seed: 'custom|' + id,
      status: 'draft', description: '', shortDescription: '', tags: [],
      gender: cat.slug === 'women' ? 'Women' : (cat.slug === 'men' ? 'Men' : 'Unisex'),
      collections: [], costPrice: 0, taxRate: 5, barcode: '',
      lowStockThreshold: 8, trackInventory: true, backorder: false,
      images: [], videos: [], variants: [],
      seo: { title: '', description: '', slug: '', keywords: '', ogImage: '', canonical: '' }
    }, data || {}));
    doc.newProducts = doc.newProducts || [];
    doc.newProducts.push(p);
    touch('Product created', p.name);
    applyOverlay();
    return p;
  }

  function duplicateProduct(id) {
    var src = adminProduct(id);
    if (!src) return null;
    var copy = clone(src);
    delete copy.id;
    copy.name = src.name + ' (copy)';
    copy.status = 'draft';
    copy.sku = (src.sku || 'NK') + '-C';
    copy.added = now();
    var p = createProduct(copy);
    logActivity('Product duplicated', src.name + ' → ' + p.name);
    return p;
  }

  function deleteProduct(id) {
    var doc = draft(), p = adminProduct(id);
    doc.deletedProducts = doc.deletedProducts || [];
    if (doc.deletedProducts.indexOf(id) < 0) doc.deletedProducts.push(id);
    doc.newProducts = (doc.newProducts || []).filter(function (x) { return x.id !== id; });
    delete doc.productOverrides[id];
    touch('Product deleted', p ? p.name : id);
    applyOverlay();
    return true;
  }

  function setProductStatus(id, status) {
    return saveProduct(id, { status: status }, null);
  }

  function bulkProduct(ids, fn, label) {
    var n = 0;
    ids.forEach(function (id) { if (fn(id) !== false) n++; });
    logActivity(label || 'Bulk update', n + ' products updated');
    applyOverlay();
    return n;
  }

  /* ---------- stock -------------------------------------------------------- */
  function adjustStock(id, size, delta, reason) {
    var p = adminProduct(id);
    if (!p) return null;
    var stock = clone(p.stock || {});
    var before = Number(stock[size]) || 0;
    stock[size] = Math.max(0, before + delta);
    saveProduct(id, { stock: stock }, p.name + ' · ' + size);
    DB.stockLog.unshift({
      id: uid('stk'), at: now(), productId: id, productName: p.name, size: size,
      from: before, to: stock[size], delta: delta, reason: reason || 'Manual adjustment',
      who: currentStaff() ? currentStaff().name : 'System'
    });
    if (DB.stockLog.length > 400) DB.stockLog.length = 400;
    persist();
    emit('stock', { id: id });
    return stock[size];
  }
  function setStock(id, size, value, reason) {
    var p = adminProduct(id);
    if (!p) return null;
    var before = Number((p.stock || {})[size]) || 0;
    return adjustStock(id, size, (Number(value) || 0) - before, reason);
  }
  function stockLog(limit) { return DB.stockLog.slice(0, limit || DB.stockLog.length); }

  /* ---------- staff & auth -------------------------------------------------
     Passwords are hashed with PBKDF2-SHA256 over a per-account random salt, so
     the stored record cannot be read back into a password. This is real hashing,
     but it runs in the browser: it protects the value at rest in localStorage,
     it is not a substitute for server-side authentication. When this project
     grows a backend, verify() moves there unchanged.                        */
  var ROLES = {
    owner: { label: 'Owner', rank: 6,
      perms: ['products', 'orders', 'customers', 'themes', 'settings', 'discounts', 'analytics', 'inventory', 'staff'] },
    admin: { label: 'Admin', rank: 5,
      perms: ['products', 'orders', 'customers', 'themes', 'settings', 'discounts', 'analytics', 'inventory', 'staff'] },
    manager: { label: 'Manager', rank: 4,
      perms: ['products', 'orders', 'customers', 'discounts', 'analytics', 'inventory'] },
    product: { label: 'Product Manager', rank: 3,
      perms: ['products', 'inventory', 'analytics'] },
    orders: { label: 'Order Manager', rank: 2,
      perms: ['orders', 'customers', 'analytics'] },
    marketing: { label: 'Marketing Manager', rank: 1,
      perms: ['discounts', 'themes', 'analytics'] }
  };

  function toHex(buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2);
    return s;
  }
  function randomSalt() {
    var a = new Uint8Array(16);
    if (w.crypto && w.crypto.getRandomValues) w.crypto.getRandomValues(a);
    else for (var i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256);
    return toHex(a.buffer);
  }

  var ITERATIONS = 120000;

  /* Returns a promise so the WebCrypto path is used wherever it exists. The
     fallback only runs on browsers without subtle.crypto (or a file:// origin
     that blocks it) and is clearly weaker — it is there so the panel still
     opens, not because it is equivalent. */
  function hashPassword(password, salt) {
    var subtle = w.crypto && (w.crypto.subtle || w.crypto.webkitSubtle);
    if (subtle && w.TextEncoder) {
      var enc = new w.TextEncoder();
      return subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveBits'])
        .then(function (key) {
          return subtle.deriveBits({
            name: 'PBKDF2', salt: enc.encode(salt), iterations: ITERATIONS, hash: 'SHA-256'
          }, key, 256);
        })
        .then(function (bits) { return 'pbkdf2$' + ITERATIONS + '$' + toHex(bits); })
        .catch(function () { return fallbackHash(password, salt); });
    }
    return Promise.resolve(fallbackHash(password, salt));
  }

  function fallbackHash(password, salt) {
    /* FNV-1a stretched over many rounds. Weaker than PBKDF2 and labelled as
       such in the stored value so it can be spotted and upgraded later. */
    var s = salt + '|' + password, h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var r = 0; r < 20000; r++) {
      for (var i = 0; i < s.length; i++) {
        h1 ^= s.charCodeAt(i); h1 = (h1 * 0x01000193) >>> 0;
        h2 = ((h2 << 5) - h2 + h1 + i) >>> 0;
      }
      s = h1.toString(36) + h2.toString(36) + salt;
    }
    return 'weak$' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
  }

  function seedStaff() {
    if (DB.staff && DB.staff.length) return Promise.resolve(DB.staff);
    var salt = randomSalt();
    return hashPassword('nukkad123', salt).then(function (hash) {
      DB.staff = [{
        id: uid('stf'), name: 'Aarav Mehta', email: 'owner@nukkad.example',
        role: 'owner', salt: salt, hash: hash, active: true,
        created: now(), lastLogin: null, avatar: 'AM'
      }];
      persist();
      return DB.staff;
    });
  }

  function staff() { return DB.staff || []; }
  function staffById(id) {
    for (var i = 0; i < DB.staff.length; i++) if (DB.staff[i].id === id) return DB.staff[i];
    return null;
  }
  function staffByEmail(email) {
    var e = String(email || '').trim().toLowerCase();
    for (var i = 0; i < DB.staff.length; i++) {
      if (String(DB.staff[i].email).toLowerCase() === e) return DB.staff[i];
    }
    return null;
  }

  function addStaff(d) {
    if (staffByEmail(d.email)) return Promise.resolve({ ok: false, msg: 'That email already has an account.' });
    var salt = randomSalt();
    return hashPassword(d.password || 'nukkad123', salt).then(function (hash) {
      var s = {
        id: uid('stf'), name: d.name, email: String(d.email).toLowerCase(),
        role: d.role || 'orders', salt: salt, hash: hash, active: true,
        created: now(), lastLogin: null,
        avatar: String(d.name || '?').split(/\s+/).map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase()
      };
      DB.staff.push(s);
      persist();
      logActivity('Staff added', s.name + ' · ' + (ROLES[s.role] || {}).label);
      emit('staff', {});
      return { ok: true, staff: s };
    });
  }

  function lastOwner(s) {
    return s.role === 'owner' &&
      DB.staff.filter(function (x) { return x.role === 'owner' && x.active !== false; }).length < 2;
  }

  function updateStaff(id, patch) {
    var s = staffById(id);
    if (!s) return { ok: false, msg: 'Not found.' };
    if (patch.email && staffByEmail(patch.email) && staffByEmail(patch.email).id !== id) {
      return { ok: false, msg: 'That email already has an account.' };
    }
    /* The staff drawer already keeps the role locked for a sole owner, but a
       guard that lives only in one screen is one screen away from being
       bypassed. Nothing may leave the shop without an account that can manage
       staff, so demoting or suspending the last owner is refused here too. */
    if (lastOwner(s)) {
      if (patch.role && patch.role !== 'owner') {
        return { ok: false, msg: 'The last owner account cannot change role. Promote someone else to Owner first.' };
      }
      if (patch.active === false) {
        return { ok: false, msg: 'The last owner account cannot be suspended. Promote someone else to Owner first.' };
      }
    }
    Object.keys(patch).forEach(function (k) {
      if (k === 'password' || k === 'hash' || k === 'salt') return;
      s[k] = patch[k];
    });
    persist();
    logActivity('Staff updated', s.name);
    emit('staff', {});
    return { ok: true, staff: s };
  }

  function setStaffPassword(id, password) {
    var s = staffById(id);
    if (!s) return Promise.resolve({ ok: false, msg: 'Not found.' });
    var salt = randomSalt();
    return hashPassword(password, salt).then(function (hash) {
      s.salt = salt; s.hash = hash;
      persist();
      logActivity('Password changed', s.name);
      return { ok: true };
    });
  }

  function removeStaff(id) {
    var s = staffById(id);
    if (!s) return { ok: false, msg: 'Not found.' };
    if (lastOwner(s)) {
      return { ok: false, msg: 'The last owner account cannot be removed. Promote someone else to Owner first.' };
    }
    DB.staff = DB.staff.filter(function (x) { return x.id !== id; });
    persist();
    logActivity('Staff removed', s.name);
    emit('staff', {});
    return { ok: true };
  }

  /* ---------- session ------------------------------------------------------ */
  function readSession() {
    var raw = rawRead(SESSION_KEY);
    if (!raw) {
      try { return JSON.parse(w.sessionStorage.getItem(SESSION_KEY) || 'null'); }
      catch (e) { return null; }
    }
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function writeSession(sess, remember) {
    var json = JSON.stringify(sess);
    if (remember) rawWrite(SESSION_KEY, json);
    else {
      try { w.sessionStorage.setItem(SESSION_KEY, json); } catch (e) { rawWrite(SESSION_KEY, json); }
    }
  }
  function clearSession() {
    if (canStore) try { w.localStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { w.sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    memory[SESSION_KEY] = null;
  }

  var SESSION_MS = 12 * 3600000;

  function currentStaff() {
    var s = readSession();
    if (!s || !s.id) return null;
    if (s.expires && s.expires < now()) { clearSession(); return null; }
    return staffById(s.id);
  }

  function login(email, password, remember) {
    return seedStaff().then(function () {
      var s = staffByEmail(email);
      /* The same message covers a wrong address and a wrong password, so the
         form cannot be used to discover which accounts exist. */
      var no = { ok: false, msg: 'Email or password is incorrect.' };
      if (!s) return no;
      if (!s.active) return { ok: false, msg: 'That account has been disabled.' };
      return hashPassword(password, s.salt).then(function (hash) {
        if (hash !== s.hash) return no;
        s.lastLogin = now();
        persist();
        writeSession({ id: s.id, at: now(), expires: now() + SESSION_MS }, remember);
        logActivity('Admin login', s.email);
        emit('auth', { id: s.id });
        return { ok: true, staff: s };
      });
    });
  }

  function logout() {
    var s = currentStaff();
    if (s) logActivity('Admin logout', s.email);
    clearSession();
    setPreview(false);
    emit('auth', {});
  }

  function requestReset(email) {
    var s = staffByEmail(email);
    /* Always reports success — an attacker learns nothing about which accounts
       exist. A real deployment mails a signed, expiring link from the server. */
    if (s) {
      var token = randomSalt().slice(0, 10).toUpperCase();
      s.resetToken = token;
      s.resetExpires = now() + 3600000;
      persist();
      logActivity('Password reset requested', s.email);
      return { ok: true, token: token, email: s.email };
    }
    return { ok: true, token: null };
  }

  function resetPassword(email, token, password) {
    var s = staffByEmail(email);
    if (!s || !s.resetToken || s.resetToken !== String(token || '').trim().toUpperCase()) {
      return Promise.resolve({ ok: false, msg: 'That reset code is not valid.' });
    }
    if (s.resetExpires < now()) return Promise.resolve({ ok: false, msg: 'That reset code has expired.' });
    return setStaffPassword(s.id, password).then(function (r) {
      if (r.ok) { delete s.resetToken; delete s.resetExpires; persist(); }
      return r;
    });
  }

  function can(perm) {
    var s = currentStaff();
    if (!s) return false;
    var role = ROLES[s.role];
    return !!(role && role.perms.indexOf(perm) >= 0);
  }

  /* ---------- customers ----------------------------------------------------
     The storefront has one signed-in shopper; the admin needs a customer list.
     Real accounts are read from the storefront's own store, and the rest are
     derived from order history so the list reflects genuine activity. */
  function customers() {
    var byEmail = {};
    var shopper = null;
    try { shopper = w.NK && w.NK.user ? w.NK.user() : null; } catch (e) {}
    var orders = [];
    try { orders = w.NK && w.NK.orders ? w.NK.orders() : []; } catch (e) {}

    function slot(email, name) {
      var k = String(email || 'guest').toLowerCase();
      if (!byEmail[k]) {
        byEmail[k] = {
          id: 'cus-' + k.replace(/[^a-z0-9]/g, '').slice(0, 12),
          email: k, name: name || 'Guest', phone: '', created: null,
          orders: [], spent: 0, addresses: [], wishlist: 0, status: 'active', source: 'order'
        };
      }
      if (name && byEmail[k].name === 'Guest') byEmail[k].name = name;
      return byEmail[k];
    }

    if (shopper) {
      var me = slot(shopper.email, shopper.name);
      me.phone = shopper.phone || '';
      me.created = shopper.created || null;
      me.source = 'account';
      try { me.addresses = w.NK.addresses ? w.NK.addresses() : []; } catch (e) {}
      try { me.wishlist = w.NK.wishCount ? w.NK.wishCount() : 0; } catch (e) {}
    }

    orders.forEach(function (o) {
      var addr = o.address || {};
      var email = (shopper && shopper.email) || addr.email || 'guest@nukkad.example';
      var c = slot(email, addr.name || (shopper && shopper.name));
      c.orders.push(o);
      if (o.status !== 'cancelled') c.spent += Number(o.total) || 0;
      if (!c.phone && addr.phone) c.phone = addr.phone;
      if (!c.created || o.created < c.created) c.created = o.created;
      if (!c.addresses.length && addr.line1) c.addresses = [addr];
    });

    /* A basket belongs to a device; a customer is identified by email. Matching
       on the email the shopper signed in with is what links the two. A device
       nobody has signed in on stays out — an anonymous basket has no customer
       row to attach to, and inventing one would put a fake person on the screen. */
    Object.keys(remoteBaskets).forEach(function (dev) {
      var b = remoteBaskets[dev];
      if (!b || !b.user || !b.user.email) return;
      var c = slot(b.user.email, b.user.name);
      if (c.source === 'order') c.source = 'account';
      if (!c.phone && b.user.phone) c.phone = b.user.phone;
      if (!c.created && b.user.joined) c.created = b.user.joined;
      /* Highest count across their devices, not a sum: the same saved product on
         a phone and a laptop is one wishlisted item, not two. */
      var wish = (b.wish || []).length;
      if (wish > (c.wishlist || 0)) c.wishlist = wish;
      if (!c.addresses.length && (b.addresses || []).length) c.addresses = b.addresses;
    });

    var over = DB.customers || {};
    return Object.keys(byEmail).map(function (k) {
      var c = byEmail[k];
      if (over[k]) Object.keys(over[k]).forEach(function (f) { c[f] = over[k][f]; });
      c.orderCount = c.orders.length;
      c.aov = c.orderCount ? Math.round(c.spent / c.orderCount) : 0;
      c.lastOrder = c.orders.length ? Math.max.apply(null, c.orders.map(function (o) { return o.created; })) : null;
      return c;
    }).sort(function (a, b) { return b.spent - a.spent; });
  }

  function customerByEmail(email) {
    var k = String(email || '').toLowerCase();
    var list = customers();
    for (var i = 0; i < list.length; i++) if (list[i].email === k) return list[i];
    return null;
  }

  function setCustomerStatus(email, status) {
    var k = String(email || '').toLowerCase();
    DB.customers[k] = DB.customers[k] || {};
    DB.customers[k].status = status;
    persist();
    logActivity('Customer ' + (status === 'active' ? 'enabled' : 'disabled'), k);
    emit('customers', {});
    return true;
  }

  /* ---------- order metadata ----------------------------------------------
     Orders themselves belong to the storefront's store. Admin-only fields —
     courier, tracking, internal notes, refunds — hang beside them by id so the
     shopper's order object keeps exactly the shape checkout gave it. */
  function orderMeta(id) {
    return DB.orderMeta[id] || (DB.orderMeta[id] = { notes: [], tracking: '', courier: '', refund: null });
  }
  function setOrderMeta(id, patch) {
    var m = orderMeta(id);
    Object.keys(patch).forEach(function (k) { m[k] = patch[k]; });
    persist();
    emit('orders', { id: id });
    return m;
  }
  function addOrderNote(id, text) {
    var m = orderMeta(id);
    m.notes.unshift({ id: uid('note'), at: now(), text: text,
      who: currentStaff() ? currentStaff().name : 'System' });
    persist();
    logActivity('Order note added', id);
    emit('orders', { id: id });
    return m.notes[0];
  }

  /* Extends the storefront's seven statuses with the fulfilment states an
     operator needs. The shopper-facing tracker already understands the first
     seven; the extras render through the same statusMeta lookup. */
  var ADMIN_STATUS = [
    { key: 'pending', label: 'Pending', tone: 'warn' },
    { key: 'confirmed', label: 'Confirmed', tone: 'info' },
    { key: 'processing', label: 'Processing', tone: 'info' },
    { key: 'packed', label: 'Packed', tone: 'info' },
    { key: 'shipped', label: 'Shipped', tone: 'info' },
    { key: 'out', label: 'Out for Delivery', tone: 'info' },
    { key: 'delivered', label: 'Delivered', tone: 'ok' },
    { key: 'cancelled', label: 'Cancelled', tone: 'err' },
    { key: 'returned', label: 'Returned', tone: 'err' },
    { key: 'refunded', label: 'Refunded', tone: 'err' }
  ];
  function adminStatusMeta(k) {
    for (var i = 0; i < ADMIN_STATUS.length; i++) if (ADMIN_STATUS[i].key === k) return ADMIN_STATUS[i];
    return ADMIN_STATUS[0];
  }

  function setOrderStatus(id, status, note) {
    var o = null;
    try { o = w.NK.orderById(id); } catch (e) {}
    if (!o) return false;
    var from = o.status;
    o.status = status;
    o.updated = now();
    /* The clock no longer drives this order. An operator has taken it over, and
       the automatic tracker must not walk their decision back. */
    o.managed = true;
    /* No stock movement here on purpose. Placing an order does not debit
       inventory in this project — stock is a catalogue attribute the admin
       maintains, checked at add-to-cart time — so crediting units back on a
       cancellation would invent a movement that never happened and inflate
       the count with every reversal. Stock changes go through adjustStock,
       which is where the inventory screen's history comes from. */
    o.timeline = o.timeline || [];
    o.timeline.push({ status: status, at: now(), note: note || '' });
    if (status === 'refunded') {
      setOrderMeta(id, { refund: { at: now(), amount: o.total,
        who: currentStaff() ? currentStaff().name : 'System' } });
      o.paymentStatus = 'Refunded';
    }
    if (status === 'cancelled') o.paymentStatus = o.payment === 'cod' ? 'Cancelled' : 'Refund pending';
    try { w.NK.persistOrders(); } catch (e) {}
    logActivity('Order status changed', id + ': ' + adminStatusMeta(from).label + ' → ' + adminStatusMeta(status).label);
    emit('orders', { id: id });
    return true;
  }

  /* ---------- coupons ------------------------------------------------------ */
  function coupons() { return draft().coupons || []; }
  function couponById(id) {
    var list = coupons();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function saveCoupon(id, patch) {
    var c = couponById(id);
    if (!c) return null;
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    touch('Coupon updated', c.code);
    return c;
  }
  function createCoupon(d) {
    var c = Object.assign({
      id: uid('cpn'), code: 'NEWCODE', type: 'percent', value: 10,
      minOrder: 0, maxDiscount: 500, label: '', starts: now(),
      expires: now() + 30 * 86400000, limit: 100, perCustomer: 1, active: true,
      appliesTo: 'all', productIds: [], categorySlugs: [],
      firstOrderOnly: false, freeShipping: false, buyX: 0, getY: 0, used: 0
    }, d || {});
    draft().coupons.push(c);
    touch('Coupon created', c.code);
    return c;
  }
  function deleteCoupon(id) {
    var c = couponById(id), doc = draft();
    doc.coupons = doc.coupons.filter(function (x) { return x.id !== id; });
    touch('Coupon deleted', c ? c.code : id);
    return true;
  }

  /* ---------- trading history ----------------------------------------------
     A brand-new install has no orders, so every report, chart and customer
     screen in the panel would open empty — which reads as broken rather than
     as new. seedTrading() back-fills thirteen months of plausible trading
     drawn from the same seeded generator as the catalogue, so the numbers are
     identical on every machine and stay stable across reloads.

     It goes through NK.importOrders() rather than placeOrder() because these
     are historical records: they must not touch the shopper's live cart,
     coupon usage or stock. It runs once, from the admin's boot, and only when
     the store genuinely has no orders of its own. */
  var SEEDED_KEY = 'nukkad.cms.seeded';

  var BUYER_FIRST = ['Aarav', 'Ananya', 'Kabir', 'Isha', 'Rohan', 'Meera', 'Vihaan', 'Sana',
    'Arjun', 'Diya', 'Neel', 'Tara', 'Dev', 'Riya', 'Yash', 'Nikita', 'Imran', 'Kavya'];
  var BUYER_LAST = ['Sharma', 'Patel', 'Reddy', 'Nair', 'Mehta', 'Khan', 'Iyer', 'Bose',
    'Gupta', 'Menon', 'Chawla', 'Das'];
  var BUYER_CITY = [
    ['Bengaluru', 'Karnataka', '560001'], ['Mumbai', 'Maharashtra', '400001'],
    ['New Delhi', 'Delhi', '110001'], ['Pune', 'Maharashtra', '411001'],
    ['Hyderabad', 'Telangana', '500001'], ['Chennai', 'Tamil Nadu', '600001'],
    ['Kolkata', 'West Bengal', '700001'], ['Ahmedabad', 'Gujarat', '380001'],
    ['Jaipur', 'Rajasthan', '302001'], ['Kochi', 'Kerala', '682001'],
    ['Lucknow', 'Uttar Pradesh', '226001'], ['Indore', 'Madhya Pradesh', '452001']
  ];
  var BUYER_AREA = ['Sector 4', 'HSR Layout', 'Andheri West', 'Koregaon Park', 'Banjara Hills',
    'Salt Lake', 'Vastrapur', 'Anna Nagar', 'Civil Lines', 'Panampilly Nagar'];

  /* One buyer per draw, but from a small pool, so people place repeat orders
     and the customer list has genuine order histories rather than 400 strangers. */
  function seedBuyer(rnd) {
    var f = D.pick(rnd, BUYER_FIRST), l = D.pick(rnd, BUYER_LAST);
    var c = D.pick(rnd, BUYER_CITY);
    var email = (f + '.' + l).toLowerCase() + '@example.com';
    return {
      name: f + ' ' + l, email: email,
      phone: '9' + D.intBetween(rnd, 100000000, 899999999),
      line1: D.intBetween(rnd, 2, 240) + ', ' + D.pick(rnd, ['Lake View Apartments', 'Green Court',
        'Sunrise Residency', 'Nandi Enclave', 'Palm Grove']),
      area: D.pick(rnd, BUYER_AREA), city: c[0], state: c[1],
      pin: String(Number(c[2]) + D.intBetween(rnd, 0, 60)), type: 'home'
    };
  }

  /* Older orders have finished their journey; recent ones are still moving.
     Weighting by age is what makes the status columns on the dashboard look
     like a real day's work instead of a uniform scatter. */
  function seedStatus(rnd, ageDays) {
    var r = rnd();
    if (ageDays > 21) return r < 0.9 ? 'delivered' : (r < 0.95 ? 'cancelled' : (r < 0.98 ? 'returned' : 'refunded'));
    if (ageDays > 7) return r < 0.84 ? 'delivered' : (r < 0.9 ? 'returned' : (r < 0.96 ? 'cancelled' : 'out'));
    if (ageDays > 3) return r < 0.55 ? 'delivered' : (r < 0.78 ? 'out' : (r < 0.92 ? 'shipped' : 'cancelled'));
    if (ageDays > 1) return r < 0.3 ? 'delivered' : (r < 0.55 ? 'shipped' : (r < 0.8 ? 'packed' : (r < 0.93 ? 'processing' : 'cancelled')));
    /* Today's orders are the queue an operator actually works. This row leans on
       the early states deliberately: a panel that opens with nothing pending and
       nothing to confirm reads as broken even when it is merely quiet, and it
       leaves the dashboard's pending card and the status chips with nothing to
       show on a first run. */
    return r < 0.24 ? 'pending' : (r < 0.52 ? 'confirmed' : (r < 0.74 ? 'processing'
      : (r < 0.9 ? 'packed' : 'shipped')));
  }

  /* The tracker on the storefront reads this timeline, so a seeded order has to
     carry the same trail of steps a real one would have accumulated. */
  function seedTimeline(created, status) {
    var HOUR = 3600000;
    var steps = [['pending', 0], ['confirmed', 0], ['processing', 3 * HOUR], ['packed', 9 * HOUR],
      ['shipped', 26 * HOUR], ['out', 50 * HOUR], ['delivered', 58 * HOUR]];
    var out = [], i;
    for (i = 0; i < steps.length; i++) {
      if (steps[i][0] === 'pending' && status !== 'pending') continue;
      out.push({ status: steps[i][0], at: created + steps[i][1] });
      if (steps[i][0] === status) return out;
    }
    /* cancelled, returned and refunded branch off the flow rather than end it. */
    var base = status === 'cancelled' ? [['confirmed', 0], ['processing', 3 * HOUR]]
      : [['confirmed', 0], ['processing', 3 * HOUR], ['shipped', 26 * HOUR], ['delivered', 58 * HOUR]];
    out = base.map(function (s) { return { status: s[0], at: created + s[1] }; });
    out.push({ status: status, at: created + (status === 'cancelled' ? 5 * HOUR : 96 * HOUR) });
    return out;
  }

  /* Order numbers follow the storefront's own shape — NK, year, digits, a
     two-digit sequence — so a seeded order and a real one are indistinguishable
     to the operator. The middle is derived from the calendar date rather than
     the raw timestamp: slicing the last digits off Date.now() rolls over about
     every 28 hours, which over a 395-day history mints the same number many
     times. importOrders() drops an id it already holds, so collisions silently
     thin the history, and orderById() would then return a different record than
     the one an update just wrote. */
  function seedOrderId(created, seq) {
    var x = new Date(created);
    var doy = Math.floor((created - new Date(x.getFullYear(), 0, 0).getTime()) / 86400000);
    var mins = x.getHours() * 60 + x.getMinutes();
    return 'NK' + x.getFullYear() +
      String(doy).padStart(3, '0') + String(mins).padStart(4, '0') +
      String(seq).padStart(2, '0');
  }

  function seedOrder(rnd, products, dayStart, seq) {
    /* Orders land inside the trading day, and never in the future. On a
       completed day the window is 08:00–22:00 and the timestamp is exactly
       the hour and minute drawn; on the current day the window closes at the
       present minute and the same draw is compressed into what is left. A
       seeded order dated ahead of the clock sorts to the top of every report
       and hands progress() a negative age to reason about. */
    var open = dayStart + 8 * 3600000, close = dayStart + 22 * 3600000, cap = now() - 60000;
    if (close > cap) { close = cap; if (open > close) open = dayStart; }
    if (close <= open) return null;
    var frac = (D.intBetween(rnd, 8, 22) - 8 + D.intBetween(rnd, 0, 59) / 60) / 14;
    var created = open + Math.floor(frac * (close - open));
    var buyer = seedBuyer(rnd);
    var n = rnd() < 0.56 ? 1 : (rnd() < 0.78 ? 2 : 3);
    var items = [], mrp = 0, subtotal = 0, seen = {};
    for (var i = 0; i < n; i++) {
      var p = D.pick(rnd, products);
      if (seen[p.id]) continue;
      seen[p.id] = 1;
      var size = D.pick(rnd, p.sizes && p.sizes.length ? p.sizes : ['Free Size']);
      var col = (p.colors && p.colors.length) ? D.pick(rnd, p.colors) : { key: 'black', name: 'Black', hex: '#111' };
      var qty = rnd() < 0.82 ? 1 : 2;
      items.push({
        id: p.id, name: p.name, brand: p.brand, sub: p.subName || p.sub || '',
        size: size, colorKey: col.key, colorName: col.name, colorHex: col.hex,
        qty: qty, price: p.price, mrp: p.mrp, lineTotal: p.price * qty
      });
      mrp += p.mrp * qty;
      subtotal += p.price * qty;
    }
    if (!items.length) return null;

    /* Larger baskets skew prepaid, the way they do in the real thing. */
    var pay = subtotal > 2400 ? D.pick(rnd, ['upi', 'card', 'card', 'netbanking'])
      : D.pick(rnd, ['upi', 'upi', 'cod', 'cod', 'card', 'netbanking']);
    var shippingFee = subtotal >= 999 ? 0 : 79;
    var codFee = pay === 'cod' ? 39 : 0;
    var ageDays = Math.floor((now() - created) / 86400000);
    var status = seedStatus(rnd, ageDays);
    var paid = pay === 'cod'
      ? (status === 'delivered' ? 'Paid on delivery' : 'Pending — pay on delivery')
      : (status === 'refunded' ? 'Refunded' : 'Paid');

    return {
      id: seedOrderId(created, seq),
      created: created, updated: created,
      status: status,
      payment: pay,
      paymentLabel: ({ upi: 'UPI', card: 'Card', netbanking: 'Net banking', cod: 'Cash on delivery' })[pay],
      paymentDetail: pay === 'upi' ? buyer.name.split(' ')[0].toLowerCase() + '@okaxis'
        : pay === 'card' ? '•••• ' + D.intBetween(rnd, 1000, 9999) : '',
      paymentStatus: paid,
      paymentRef: pay === 'cod' ? null : 'TXN' + String(created).slice(-9),
      address: buyer,
      shipping: { name: 'Standard', fee: 0, days: D.intBetween(rnd, 3, 6) },
      items: items,
      mrp: mrp, subtotal: subtotal, coupon: null, couponAmount: 0,
      shippingFee: shippingFee, codFee: codFee,
      total: subtotal + shippingFee + codFee,
      saving: mrp - subtotal,
      eta: created + D.intBetween(rnd, 3, 6) * 86400000,
      timeline: seedTimeline(created, status),
      /* Historical records: settled, and not for the live tracker to re-drive. */
      seeded: true, managed: true
    };
  }

  function seedTrading(force) {
    var NK = w.NK;
    if (!NK || !NK.importOrders || !NK.orders) return 0;
    if (!force) {
      if ((NK.orders() || []).length) return 0;
      if (rawRead(SEEDED_KEY)) return 0;
    }
    var products = adminProducts().filter(function (p) { return p.status === 'active' && p.price > 0; });
    if (!products.length) return 0;

    var rnd = D.seeded('nukkad-trading-history-v1');
    var DAY = 86400000;
    var midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    var today = midnight.getTime();
    var list = [];
    /* Thirteen months back, so the year, three-month, thirty-day, seven-day and
       today ranges every one of them lands on real data. */
    for (var back = 395; back >= 0; back--) {
      var dayStart = today - back * DAY;
      var dow = new Date(dayStart).getDay();
      var weekend = dow === 0 || dow === 6;
      /* A gentle upward trend so the growth charts have a story, plus a
         weekend lift. Quiet days are left genuinely quiet. */
      var trend = 0.42 + (395 - back) / 395 * 0.34 + (weekend ? 0.14 : 0);
      if (rnd() > trend) continue;
      var count = 1 + (rnd() < (weekend ? 0.5 : 0.3) ? 1 : 0) + (rnd() < 0.12 ? 1 : 0);
      for (var i = 0; i < count; i++) {
        var o = seedOrder(rnd, products, dayStart, i + 1);
        if (o) list.push(o);
      }
    }

    var added = NK.importOrders(list);
    if (added) {
      rawWrite(SEEDED_KEY, '1');
      logActivity('Sample trading history added',
        added + ' back-dated orders so the reports have something to show', 'System');
      emit('orders', {});
    }
    return added;
  }

  /* ---------- theme ------------------------------------------------------- */
  function themePresets() { return THEME_PRESETS; }

  function themes() {
    var built = Object.keys(THEME_PRESETS).map(function (k) {
      return { id: k, name: THEME_PRESETS[k].name, builtin: true,
        /* The themes screen shows a version beside every theme. Built-ins ship
           at 1.0 and only move if the preset itself is revised. */
        version: THEME_PRESETS[k].version || '1.0',
        config: THEME_PRESETS[k], created: DB.installed, modified: DB.installed };
    });
    return built.concat(DB.themes || []);
  }
  function themeById(id) {
    var list = themes();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function duplicateTheme(id, name) {
    var t = themeById(id);
    if (!t) return null;
    var copy = { id: uid('thm'), name: name || (t.name + ' copy'), builtin: false,
      config: clone(t.config), created: now(), modified: now() };
    DB.themes.push(copy);
    persist();
    logActivity('Theme duplicated', t.name + ' → ' + copy.name);
    emit('themes', {});
    return copy;
  }
  function renameTheme(id, name) {
    var t = themeById(id);
    if (!t || t.builtin) return false;
    t.name = name; t.modified = now();
    persist();
    logActivity('Theme renamed', name);
    emit('themes', {});
    return true;
  }
  function deleteTheme(id) {
    var t = themeById(id);
    if (!t || t.builtin) return false;
    DB.themes = DB.themes.filter(function (x) { return x.id !== id; });
    persist();
    logActivity('Theme deleted', t.name);
    emit('themes', {});
    return true;
  }
  function applyTheme(id) {
    var t = themeById(id);
    if (!t) return false;
    draft().theme = clone(t.config);
    draft().themeId = id;
    touch('Theme applied', t.name);
    return true;
  }
  function saveThemeConfig(patch) {
    var th = draft().theme;
    Object.keys(patch).forEach(function (group) {
      if (typeof patch[group] === 'object' && !Array.isArray(patch[group])) {
        th[group] = th[group] || {};
        Object.keys(patch[group]).forEach(function (k) { th[group][k] = patch[group][k]; });
      } else th[group] = patch[group];
    });
    /* A saved theme keeps its own record so Themes and Customize agree. */
    var t = themeById(draft().themeId);
    if (t && !t.builtin) { t.config = clone(th); t.modified = now(); }
    touch('Theme changed', Object.keys(patch).join(', '));
    return th;
  }

  /* Turns the theme document into the CSS custom properties the stylesheet
     already uses. Nothing in styles.css had to change: the same --bottle and
     --marigold names are simply reassigned. */
  function themeCss(doc) {
    var d = doc || live();
    var t = d.theme || THEME_PRESETS.default;
    var c = t.colors, ty = t.type, r = t.radius, b = t.buttons, cd = t.cards, ly = t.layout;
    function alpha(hex, a) {
      return hex + a;
    }
    var shadow = {
      none: 'none',
      soft: '0 4px 14px #1015120f, 0 14px 40px #10151212',
      hard: '0 3px 0 ' + c.ink,
      deep: '0 18px 60px #1015121f'
    }[cd.shadow] || 'none';

    return ':root{' +
      '--bottle:' + c.primary + ';--bottle-d:' + c.primaryDark + ';--bottle-l:' + c.primaryLight + ';' +
      '--bottle-t:' + alpha(c.primary, '14') + ';' +
      '--marigold:' + c.secondary + ';--marigold-d:' + c.secondaryDark + ';' +
      '--verm:' + c.accent + ';--verm-t:' + alpha(c.accent, '14') + ';' +
      '--ink:' + c.ink + ';--muted:' + c.muted + ';' +
      '--paper:' + c.paper + ';--wash:' + c.wash + ';--wash-2:' + c.wash2 + ';' +
      '--line:' + c.line + ';--line-2:' + c.line2 + ';' +
      '--ok:' + c.ok + ';--warn:' + c.warn + ';' +
      '--dsp:' + ty.display + ';--ui:' + ty.body + ';' +
      '--r-s:' + r.s + 'px;--r:' + r.base + 'px;--r-l:' + r.l + 'px;--r-xl:' + r.xl + 'px;' +
      '--wrap:' + ly.width + 'px;' +
      '--nk-btn-r:' + b.radius + 'px;--nk-btn-w:' + b.weight + ';' +
      '--nk-btn-py:' + b.padY + 'px;--nk-btn-px:' + b.padX + 'px;' +
      '--nk-card-r:' + cd.radius + 'px;--nk-card-ratio:' + cd.ratio + ';--nk-card-sh:' + shadow + ';' +
      '--nk-head-w:' + ty.headingWeight + ';--nk-body-w:' + ty.bodyWeight + ';' +
      '--nk-lh:' + ty.lineHeight + ';--nk-head-ls:' + ty.headingSpacing + 'em;' +
      '--nk-hdr-bg:' + c.header + ';--nk-ftr-bg:' + c.footer + ';--nk-card-bg:' + c.card + ';' +
      '--nk-btn-bg:' + c.button + ';--nk-btn-hover:' + c.buttonHover + ';--nk-btn-fg:' + c.buttonText + ';' +
      '}' +
      'html{font-size:' + Math.round(ty.baseSize * ty.scale) + 'px}' +
      'body{line-height:var(--nk-lh);font-weight:var(--nk-body-w)}' +
      'h1,h2,h3,.sec__t{font-weight:var(--nk-head-w);letter-spacing:var(--nk-head-ls)}' +
      '.btn{border-radius:var(--nk-btn-r);font-weight:var(--nk-btn-w);' +
      'padding:var(--nk-btn-py) var(--nk-btn-px)}' +
      '.btn--pri{background:var(--nk-btn-bg);color:var(--nk-btn-fg)}' +
      '.btn--pri:hover{background:var(--nk-btn-hover)}' +
      '.card{border-radius:var(--nk-card-r);background:var(--nk-card-bg);box-shadow:var(--nk-card-sh)}' +
      '.card__media{aspect-ratio:var(--nk-card-ratio)}' +
      '.hdr{background:var(--nk-hdr-bg)}' +
      '.ftr{background:var(--nk-ftr-bg)}' +
      (cd.showBadge ? '' : '.card .tag{display:none}') +
      (cd.showWishlist ? '' : '.card__wish{display:none}') +
      (cd.showQuick ? '' : '.card__quick{display:none}') +
      (cd.showSwatches ? '' : '.card__swatches{display:none}') +
      (cd.showRating ? '' : '.card .rate{display:none}') +
      (b.uppercase ? '.btn{text-transform:uppercase;letter-spacing:.04em}' : '') +
      (b.hover === 'lift' ? '.btn:hover{transform:translateY(-2px)}' : '') +
      (b.hover === 'glow' ? '.btn:hover{box-shadow:0 0 0 4px ' + alpha(c.primary, '22') + '}' : '') +
      (b.hover === 'fade' ? '.btn:hover{opacity:.86}' : '');
  }

  /* Writes the theme into the page. The storefront calls this on boot and again
     whenever the admin publishes, which is what makes a colour change appear
     without a reload. */
  function injectTheme(targetDoc) {
    var doc = targetDoc || w.document;
    if (!doc || !doc.head) return;
    var el = doc.getElementById('nk-theme-vars');
    if (!el) {
      el = doc.createElement('style');
      el.id = 'nk-theme-vars';
      doc.head.appendChild(el);
    }
    el.textContent = themeCss();
  }

  /* Branding touches the document itself — title, description, favicon and the
     wordmark in the header — so renaming the store really does rename it. */
  /* Requirement 11: the store name is one value. It is also *embedded* in text
     the operator wrote earlier — the SEO title, the meta description, an
     announcement. Setting branding.siteName alone would leave the old name
     sitting in the browser tab, which is exactly the stale-copy problem the
     single-source-of-truth rule exists to prevent.

     So a rename is a substring replacement across a small, explicit list of
     text fields. The list is deliberately enumerated rather than a deep walk:
     a blind walk would also rewrite product copy, customer names and order
     history, which are records rather than site design. */
  /* Every path here exists in the document. An invented path would be worse
     than useless: the rename would silently skip it and the screen would still
     claim the name had been changed everywhere. */
  var RENAME_PATHS = [
    'branding.storeName', 'branding.tagline', 'branding.description',
    'branding.email', 'seo.title', 'seo.description', 'seo.keywords'
  ];
  function renameStore(next, label) {
    var name = String(next == null ? '' : next).trim();
    var prev = (DB.draft.branding || {}).siteName || '';
    if (!name || name === prev) return false;

    function at(path) {
      var bits = path.split('.'), o = DB.draft;
      for (var i = 0; i < bits.length - 1; i++) {
        if (!o || typeof o !== 'object') return null;
        o = o[bits[i]];
      }
      return (o && typeof o === 'object') ? { obj: o, key: bits[bits.length - 1] } : null;
    }

    /* Case matters here. "NUKKAD" appears as a headline, but the same word also
       sits inside help@nukkad.example, and rewriting that to help@GALLI.example
       would be a bug rather than a rename. So the match ignores case and the
       replacement copies the case of whatever it found. */
    var rx = new RegExp(prev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    function swap(str) {
      return str.replace(rx, function (hit) {
        if (hit === hit.toLowerCase()) return name.toLowerCase();
        if (hit === hit.toUpperCase()) return name.toUpperCase();
        return name;
      });
    }

    var touched = [];
    DB.draft.branding.siteName = name;
    if (prev) {
      RENAME_PATHS.forEach(function (path) {
        var ref = at(path);
        if (!ref || typeof ref.obj[ref.key] !== 'string') return;
        var was = ref.obj[ref.key];
        var got = swap(was);
        if (got === was) return;
        ref.obj[ref.key] = got;
        touched.push(path);
      });
      /* Announcements and banner copy are lists, so they need their own pass. */
      (DB.draft.announcements || []).forEach(function (a, i) {
        if (a && typeof a.text === 'string' && swap(a.text) !== a.text) {
          a.text = swap(a.text);
          touched.push('announcements.' + i + '.text');
        }
      });
      (DB.draft.banners || []).forEach(function (b, i) {
        ['title', 'subtitle', 'cta'].forEach(function (f) {
          if (b && typeof b[f] === 'string' && swap(b[f]) !== b[f]) {
            b[f] = swap(b[f]);
            touched.push('banners.' + i + '.' + f);
          }
        });
      });
    }

    DB.dirty = true;
    persist();
    logActivity(label || 'Store renamed',
      prev + ' renamed to ' + name +
      (touched.length ? ' (' + touched.length + ' other field' +
        (touched.length === 1 ? '' : 's') + ' updated)' : ''));
    emit('draft', { path: 'branding.siteName' });
    return { from: prev, to: name, touched: touched };
  }

  function applyBranding(targetDoc) {
    var doc = targetDoc || w.document;
    if (!doc) return;
    var d = live(), b = d.branding, seo = d.seo;
    if (doc.title !== undefined) doc.title = seo.title || (b.siteName + ' — ' + b.tagline);
    var meta = doc.querySelector && doc.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', seo.description || b.description);
    var icon = doc.querySelector && doc.querySelector('link[rel="icon"]');
    var fav = b.favicon || b.logo || defaultLogo(b.siteName, d.theme.colors.primary, d.theme.colors.secondary);
    if (icon) icon.setAttribute('href', fav);
    if (doc.querySelectorAll) {
      Array.prototype.forEach.call(doc.querySelectorAll('.brand__word'), function (n) {
        n.textContent = b.siteName;
      });
      Array.prototype.forEach.call(doc.querySelectorAll('[data-brand-name]'), function (n) {
        n.textContent = b.siteName;
      });
      Array.prototype.forEach.call(doc.querySelectorAll('[data-brand-tag]'), function (n) {
        n.textContent = b.tagline;
      });
      /* The header mark ships as inline SVG. Once an admin uploads a logo it
         becomes an <img>, and stays one — swapping the markup back would throw
         away the upload the next time branding is applied. */
      Array.prototype.forEach.call(doc.querySelectorAll('.brand__mark'), function (n) {
        var src = b.logo || defaultLogo(b.siteName, d.theme.colors.primary, d.theme.colors.secondary);
        if (!b.logo && !n.getAttribute('data-logo')) return;
        if (n.getAttribute('data-logo') === src) return;
        n.setAttribute('data-logo', src);
        n.innerHTML = "<img src='" + src + "' alt='' width='30' height='30'>";
      });
    }
  }

  /* ---------- generic document setters ------------------------------------ */
  function setDoc(path, value, label) {
    var parts = path.split('.'), o = draft();
    for (var i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] === undefined || o[parts[i]] === null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
    touch(label || 'Settings changed', path);
    return value;
  }
  function getDoc(path, fallback) {
    var parts = path.split('.'), o = draft();
    for (var i = 0; i < parts.length; i++) {
      if (o === undefined || o === null) return fallback;
      o = o[parts[i]];
    }
    return o === undefined ? fallback : o;
  }

  /* ---------- cross-tab sync ----------------------------------------------
     The admin and the storefront are usually two tabs of the same browser.
     A storage event in one is the only signal the other gets, so publishing in
     the admin repaints the shop without either tab polling. */
  if (w.addEventListener) {
    w.addEventListener('storage', function (e) {
      if (e.key !== KEY) return;
      load();
      applyOverlay();
      injectTheme();
      applyBranding();
      emit('sync', {});
      emit('publish', {});
    });
  }

  /* ---------- remote sync (Firebase Realtime Database) --------------------
     The comment under `repo` below predicted this: every read and write in this
     file already funnels through persist() and load(), so connecting a real
     database meant hooking those two and nothing else. No screen, no view and
     no event name changed.

     Direction of travel matters. localStorage is written first and stays the
     copy the UI paints from, because cms.js is read synchronously at boot by
     code that has no loading state. Firebase is then brought up to match. That
     ordering is the whole reason the interface behaves exactly as it did.

     Writes are path-level, not whole-document. Editing a coupon sends the
     coupons branch, not all 65 KB, so two people on different admin screens do
     not overwrite each other's work. */
  var FB_BRANCHES = ['published', 'draft', 'snapshots', 'staff', 'themes',
                     'customers', 'orderMeta', 'stockLog', 'dirty', 'installed'];

  /* What the last mirror sent, per branch. Comparing against it is what makes
     the write path-level: only branches that actually changed are sent. */
  var mirrored = {};
  var mirrorTimer = null;
  var hydrating = false;

  function fb() { return w.NK_FB && w.NK_FB.ok() ? w.NK_FB : null; }

  function mirror() {
    /* While hydrating, this document *came from* Firebase. Echoing it back
       would be a write loop: our update() fires onValue, which writes again. */
    if (hydrating || !fb()) return;
    /* Coalesced. Publishing touches several branches in a row and the theme
       customizer calls setDoc() on every slider drag; without this each one
       would be its own round trip. */
    if (mirrorTimer) return;
    mirrorTimer = w.setTimeout(function () {
      mirrorTimer = null;
      sendChanged();
    }, 120);
  }

  /* Which branches are keyed maps of records rather than lists or documents.
     The distinction decides whether a deletion needs remove(): update() merges,
     so a record dropped from a map would otherwise sit in Firebase forever
     after the admin deleted it. That was a real bug in the first version of
     this file, and it is invisible from the admin side — the screen shows the
     record gone while the database still has it. */
  var FB_MAPS = { customers: 1, orderMeta: 1 };
  /* Documents whose top-level keys are written individually, so that editing
     the theme sends the theme and not the whole 18 KB document. */
  var FB_DOCS = { published: 1, draft: 1 };

  function sendChanged() {
    var F = fb();
    if (!F) return;
    var writes = [];

    FB_BRANCHES.forEach(function (b) {
      var val = DB[b] === undefined ? null : DB[b];
      var json = JSON.stringify(val);
      if (mirrored[b] === json) return;
      var was = mirrored[b] ? JSON.parse(mirrored[b]) : null;
      mirrored[b] = json;
      var base = F.PATHS.cms + '/' + b;

      if (FB_DOCS[b] && val && was) {
        /* update() names each changed key, so Firebase replaces exactly those
           and leaves the rest of the document alone. A key that disappeared is
           sent as null, which is how update() spells a delete. */
        var patch = {}, n = 0;
        Object.keys(val).forEach(function (k) {
          if (JSON.stringify(was[k]) === JSON.stringify(val[k])) return;
          patch[k] = F.clean(val[k]); n++;
        });
        Object.keys(was).forEach(function (k) {
          if (!(k in val)) { patch[k] = null; n++; }
        });
        if (n) writes.push(['update', base, patch]);
        return;
      }

      if (FB_MAPS[b] && was) {
        /* A record that vanished from the map gets a real remove() on its own
           node — the only thing that actually deletes it. */
        Object.keys(was).forEach(function (k) {
          if (!val || !(k in val)) writes.push(['remove', base + '/' + k, null]);
        });
        var mp = {}, m = 0;
        Object.keys(val || {}).forEach(function (k) {
          if (JSON.stringify(was[k]) === JSON.stringify(val[k])) return;
          mp[k] = F.clean(val[k]); m++;
        });
        if (m) writes.push(['update', base, mp]);
        return;
      }

      /* Lists and scalars: snapshots, staff, themes, stockLog, dirty, installed.
         An array cannot be merged key-by-key without leaving orphans behind, so
         the whole branch is set(). */
      writes.push(['set', base, F.clean(val)]);
    });

    if (!writes.length) return;
    writes.forEach(function (job) {
      var op = job[0], path = job[1], payload = job[2];
      var call = op === 'remove' ? F.remove(path)
        : op === 'update' ? F.update(path, payload)
        : F.set(path, payload);
      call.catch(function (e) {
        console.warn('[nukkad] admin save did not reach Firebase (' + op + ' ' + path + '): ' + e.message);
        /* Forget what we claimed to have sent, so the next persist() retries. */
        var branch = path.split('/')[1];
        if (branch) delete mirrored[branch];
      });
    });
  }

  /* Applying a document that arrived from the database. Same merge that load()
     does for an older localStorage copy, so a branch the remote is missing
     falls back to this build's default rather than becoming undefined. */
  function adoptRemote(remote, why) {
    if (!remote || typeof remote !== 'object') return false;
    var base = freshDB();
    Object.keys(base).forEach(function (k) {
      if (remote[k] === undefined || remote[k] === null) remote[k] = base[k];
    });
    ['published', 'draft'].forEach(function (side) {
      var doc = remote[side] || {}, bd = base[side];
      Object.keys(bd).forEach(function (k) {
        if (doc[k] === undefined || doc[k] === null) doc[k] = clone(bd[k]);
      });
      remote[side] = doc;
    });

    /* The session lives in sessionStorage, not in the document, so adopting a
       remote copy cannot sign the operator out. */
    hydrating = true;
    DB = remote;
    rawWrite(KEY, JSON.stringify(DB));
    FB_BRANCHES.forEach(function (b) {
      mirrored[b] = JSON.stringify(DB[b] === undefined ? null : DB[b]);
    });
    hydrating = false;

    /* Exactly what the cross-tab storage listener below already did, so the
       screens repaint through the paths they always used. */
    applyOverlay();
    injectTheme();
    applyBranding();
    emit('sync', { from: why });
    emit('publish', {});
    return true;
  }

  /* One realtime listener on the whole cms branch. It fires once on connect
     with the current value — that first call is the hydrate — and again on
     every remote change, which is what makes the admin and the shop agree
     across two devices rather than only across two tabs. */
  function watchRemote() {
    var F = fb();
    if (!F) return;
    var first = true;
    F.onValue(F.PATHS.cms, function (remote) {
      if (!remote) {
        /* Empty database: this browser's document becomes the seed. */
        if (first) { first = false; Object.keys(mirrored).forEach(function (k) { delete mirrored[k]; }); sendChanged(); }
        return;
      }
      /* Skip our own echo. Firebase calls back on local writes too, and
         re-adopting a document we just sent would repaint every screen mid-edit. */
      var same = FB_BRANCHES.every(function (b) {
        return mirrored[b] === JSON.stringify(remote[b] === undefined ? null : remote[b]);
      });
      if (same) { first = false; return; }
      adoptRemote(remote, first ? 'hydrate' : 'remote');
      first = false;
    });
    F.onValue(F.PATHS.activity, adoptActivity);
    /* Per-device baskets. These fill the wishlist count and the address list on
       the Customers screen — fields that already existed on every row but could
       only ever populate for the one shopper sitting at this browser, because
       there was no other basket to read. Nothing new is displayed. */
    F.onValue(F.PATHS.shoppers, function (all) {
      remoteBaskets = all || {};
      emit('customers', { from: 'remote' });
    });
  }

  /* Keyed by device id. Read by customers() below; never written from here —
     the storefront owns this branch. */
  var remoteBaskets = {};

  if (w.NK_FB) {
    w.NK_FB.ready.then(function (live) { if (live) watchRemote(); });
  } else {
    /* firebase.js is a module and so always executes after these classic
       scripts. Waiting for the event keeps the load order from mattering. */
    w.addEventListener('nk:firebase', function (e) {
      if (e.detail && e.detail.ok) watchRemote();
    }, { once: true });
  }

  /* ---------- repository --------------------------------------------------
     Every read and write above goes through these five functions. Swapping
     localStorage for an HTTP API means reimplementing this object and nothing
     else; the promise-returning shape is already what fetch would give.

     Firebase is now wired in above rather than in here, because persist() is a
     narrower seam: repo is the public API for callers, while persist() is the
     one place the document is actually written. */
  var repo = {
    read: function (key) { return Promise.resolve(JSON.parse(rawRead(key) || 'null')); },
    write: function (key, val) { rawWrite(key, JSON.stringify(val)); return Promise.resolve(val); },
    remove: function (key) {
      if (canStore) try { w.localStorage.removeItem(key); } catch (e) {}
      delete memory[key];
      return Promise.resolve(true);
    },
    all: function () { return Promise.resolve(clone(DB)); },
    replace: function (next) { DB = next; persist(); applyOverlay(); emit('sync', {}); return Promise.resolve(DB); }
  };

  function resetAll() {
    DB = freshDB();
    persist();
    clearSession();
    setPreview(false);
    applyOverlay();
    emit('reset', {});
    return true;
  }

  function exportJson() { return JSON.stringify(DB, null, 2); }
  function importJson(text) {
    try {
      var parsed = JSON.parse(text);
      if (!parsed || !parsed.published) return { ok: false, msg: 'That file is not a Nukkad backup.' };
      DB = parsed;
      persist();
      applyOverlay();
      injectTheme();
      applyBranding();
      emit('sync', {});
      logActivity('Data imported', 'Store restored from a backup file');
      return { ok: true };
    } catch (e) { return { ok: false, msg: 'That file could not be read.' }; }
  }

  /* ---------- boot --------------------------------------------------------- */
  applyOverlay();

  w.NK_CMS = {
    /* documents */
    live: live, draft: draft, published: published, isDirty: isDirty,
    publish: publish, discard: discard, touch: touch,
    setDoc: setDoc, getDoc: getDoc, draftChanges: draftChanges, diffDocs: diffDocs,
    /* preview */
    previewOn: previewOn, setPreview: setPreview,
    /* snapshots */
    snapshot: snapshot, snapshots: snapshots, snapshotById: snapshotById,
    restoreSnapshot: restoreSnapshot, deleteSnapshot: deleteSnapshot, publishSnapshot: publishSnapshot,
    /* products */
    adminProducts: adminProducts, adminProduct: adminProduct, saveProduct: saveProduct,
    createProduct: createProduct, duplicateProduct: duplicateProduct, deleteProduct: deleteProduct,
    setProductStatus: setProductStatus, bulkProduct: bulkProduct, applyOverlay: applyOverlay,
    isGenerated: isGenerated, derive: derive,
    /* stock */
    adjustStock: adjustStock, setStock: setStock, stockLog: stockLog,
    /* staff + auth */
    ROLES: ROLES, staff: staff, staffById: staffById, staffByEmail: staffByEmail,
    addStaff: addStaff, updateStaff: updateStaff, removeStaff: removeStaff,
    setStaffPassword: setStaffPassword, seedStaff: seedStaff,
    login: login, logout: logout, currentStaff: currentStaff, can: can,
    requestReset: requestReset, resetPassword: resetPassword, hashPassword: hashPassword,
    /* customers */
    customers: customers, customerByEmail: customerByEmail, setCustomerStatus: setCustomerStatus,
    /* orders */
    orderMeta: orderMeta, setOrderMeta: setOrderMeta, addOrderNote: addOrderNote,
    setOrderStatus: setOrderStatus, ADMIN_STATUS: ADMIN_STATUS, adminStatusMeta: adminStatusMeta,
    seedTrading: seedTrading,
    /* coupons */
    coupons: coupons, couponById: couponById, saveCoupon: saveCoupon,
    createCoupon: createCoupon, deleteCoupon: deleteCoupon,
    /* theme */
    THEME_PRESETS: THEME_PRESETS, themePresets: themePresets, themes: themes, themeById: themeById,
    duplicateTheme: duplicateTheme, renameTheme: renameTheme, deleteTheme: deleteTheme,
    applyTheme: applyTheme, saveThemeConfig: saveThemeConfig, renameStore: renameStore,
    themeCss: themeCss, injectTheme: injectTheme, applyBranding: applyBranding,
    defaultLogo: defaultLogo,
    /* activity */
    logActivity: logActivity, activity: activity, clearActivity: clearActivity,
    /* infra */
    /* Factory defaults, so a screen can offer "restore the original" without
       keeping a second copy of the layout it would restore to. */
    defaultHomepage: defaultHomepage, defaultBanners: defaultBanners,
    defaultNavigation: defaultNavigation, defaultSettings: defaultSettings,
    defaultSeo: defaultSeo,
    on: on, emit: emit, uid: uid, clone: clone, repo: repo, canStore: canStore,
    resetAll: resetAll, exportJson: exportJson, importJson: importJson,
    KEY: KEY
  };

})(typeof window !== 'undefined' ? window : this);
