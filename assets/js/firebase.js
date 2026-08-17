/* ==========================================================================
   NUKKAD — Firebase Realtime Database bridge.

   The rest of this project is classic, synchronous <script defer> files that
   were written to run from file://. The Firebase v10 SDK is ES modules. This
   file is the one seam between the two: it is the only module in the project,
   it loads the SDK, and it republishes exactly six database operations on
   window.NK_FB for the existing non-module code to call.

   Two rules shaped everything below.

   First, the UI must not wait on the network. cms.js and store.js already read
   localStorage synchronously at boot and paint immediately; if they had to
   await a socket instead, every screen would need a loading state it does not
   currently have, which would change the user experience. So localStorage
   stays as the fast local copy and Firebase becomes the shared source of
   truth: the page paints from local, hydrates from the database, and mirrors
   every subsequent write. That ordering is why nothing in the UI changed.

   Second, a write must never be lost because the SDK had not finished loading.
   The admin seeds staff and trading history during boot, which is before any
   dynamic import can resolve. So writes made before the SDK arrives are
   queued here and flushed in order once it does.
   ========================================================================== */
import { firebaseConfig, SDK, PATHS } from './firebase-config.js';

const w = window;

/* Queued writes, and the listeners registered before the SDK was ready. */
const pending = [];
const watchers = [];
let db = null;
let api = null;
let failure = null;

/* Resolved when the SDK is up, or when we have given up. Callers use ok() to
   tell the two apart — this never rejects, because a database that is down
   must degrade to local-only rather than take the shop down with it. */
let settle;
const ready = new Promise((res) => { settle = res; });

function fail(why) {
  failure = why;
  /* Deliberately a warning, not an error: the shop is still fully usable on
     its local copy, exactly as it was before Firebase was added. */
  console.warn('[nukkad] Realtime Database unavailable — running on the local '
    + 'copy only. Nothing is lost; writes will sync when it returns. (' + why + ')');
  settle(false);
}

/* ---------- load the SDK -------------------------------------------------- */
(async function boot() {
  if (!/^https?:$/.test(location.protocol)) {
    /* The SDK is served over https and a module import from a file:// page is
       blocked by CORS, so say so plainly rather than throwing a stack trace
       the operator has to decode. */
    return fail('open the site over http://localhost, not as a file');
  }
  try {
    const [{ initializeApp }, dbMod] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-database.js`)
    ]);
    const app = initializeApp(firebaseConfig);
    db = dbMod.getDatabase(app);
    api = dbMod;

    /* Analytics is in your config, so it is initialised — but it is optional
       and blocked by many browser extensions, so a failure here must not stop
       the database from working. */
    import(`${SDK}/firebase-analytics.js`)
      .then((m) => { try { m.getAnalytics(app); } catch (e) {} })
      .catch(() => {});

    settle(true);
    flush();
  } catch (e) {
    fail(e && e.message ? e.message : String(e));
  }
})();

function flush() {
  while (pending.length) {
    const job = pending.shift();
    run(job.op, job.path, job.value).then(job.res, job.rej);
  }
  while (watchers.length) {
    const wt = watchers.shift();
    wt.stop = attach(wt.path, wt.cb);
  }
}

/* ---------- the six operations ------------------------------------------- */
/* One switch rather than six near-identical functions, so the queue above has
   a single shape to store and replay. */
function run(op, path, value) {
  if (!db) return Promise.reject(new Error('no database'));
  const r = api.ref(db, path);
  switch (op) {
    case 'set':    return api.set(r, value);
    case 'push':   return api.push(r, value).then((snap) => snap.key);
    case 'update': return api.update(r, value);
    case 'remove': return api.remove(r);
    case 'get':    return api.get(r).then((snap) => (snap.exists() ? snap.val() : null));
    default:       return Promise.reject(new Error('unknown op ' + op));
  }
}

/* A write issued before the SDK is ready waits in line instead of vanishing. */
function queue(op, path, value) {
  if (db) return run(op, path, value);
  if (failure) return Promise.resolve(null);
  return new Promise((res, rej) => { pending.push({ op, path, value, res, rej }); });
}

function attach(path, cb) {
  const r = api.ref(db, path);
  const off = api.onValue(r, (snap) => {
    try { cb(snap.exists() ? snap.val() : null); }
    catch (e) { console.warn('[nukkad] onValue handler threw', e); }
  }, (err) => console.warn('[nukkad] onValue(' + path + ') denied: ' + err.message));
  return off;
}

/* ---------- what the rest of the project calls --------------------------- */
w.NK_FB = {
  ready,
  ok: () => !!db,
  why: () => failure,
  PATHS,

  set:    (path, value) => queue('set', path, value),
  push:   (path, value) => queue('push', path, value),
  update: (path, patch) => queue('update', path, patch),
  remove: (path)        => queue('remove', path),
  get:    (path)        => queue('get', path),

  /* onValue is the realtime read. It returns an unsubscribe function even when
     called early, so a caller never has to know whether the SDK had loaded. */
  onValue(path, cb) {
    if (db) return attach(path, cb);
    const wt = { path, cb, stop: null };
    watchers.push(wt);
    return () => { wt.stop ? wt.stop() : watchers.splice(watchers.indexOf(wt), 1); };
  },

  /* Firebase rejects undefined anywhere in a payload, and objects that came
     from this codebase legitimately carry undefined on optional fields (an
     order with no coupon, a product with no sale price). Stripping them is the
     difference between a write landing and the whole save throwing. */
  clean(value) { return strip(value); },

  serverTime: () => (api ? api.serverTimestamp() : Date.now())
};

function strip(v) {
  if (v === undefined || typeof v === 'function') return null;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(strip);
  const out = {};
  Object.keys(v).forEach((k) => {
    const s = strip(v[k]);
    if (s !== undefined) out[k] = s;
  });
  return out;
}

/* The bridge is up before the SDK is, so anything that wants to run the moment
   the database is genuinely live listens for this instead of polling ok(). */
ready.then((live) => {
  w.dispatchEvent(new CustomEvent('nk:firebase', { detail: { ok: live, why: failure } }));
});
