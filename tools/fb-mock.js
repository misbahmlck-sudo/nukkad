/* ==========================================================================
   An in-memory stand-in for the Realtime Database, implementing the wire
   semantics the real thing has — the ones that are easy to get wrong:

     set()     replaces the node outright, so keys not in the payload are gone
     update()  merges at the named children only; an absent key is left alone,
               and a key whose value is null is DELETED
     push()    appends under a new chronologically-sortable key
     remove()  deletes the node
     get()     one-shot read
     onValue() fires immediately with the current value, then on every change,
               including changes this same client made

   Those last two behaviours are what the sync code has to survive: update()
   not deleting by omission, and onValue() echoing your own writes back at you.
   Testing against a mock that got them wrong would prove nothing.
   Run: node tools/fb-mock.js  (self-test)
   ========================================================================== */
'use strict';

function Mock() {
  this.data = {};
  this.watchers = [];
  this.log = [];            /* every call, for asserting which method was used */
  this.fail = null;         /* set to a message to make writes reject */
  this._n = 0;
}

function split(p) { return String(p || '').split('/').filter(Boolean); }
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

Mock.prototype._node = function (parts, make) {
  var o = this.data;
  for (var i = 0; i < parts.length; i++) {
    if (o[parts[i]] === undefined || o[parts[i]] === null || typeof o[parts[i]] !== 'object') {
      if (!make) return undefined;
      o[parts[i]] = {};
    }
    o = o[parts[i]];
  }
  return o;
};

Mock.prototype.read = function (path) {
  var parts = split(path), o = this.data;
  for (var i = 0; i < parts.length; i++) {
    if (o === null || typeof o !== 'object') return null;
    o = o[parts[i]];
    if (o === undefined) return null;
  }
  return clone(o === undefined ? null : o);
};

Mock.prototype._write = function (path, value) {
  var parts = split(path);
  if (!parts.length) { this.data = value === null ? {} : clone(value); return; }
  var last = parts.pop();
  var parent = this._node(parts, true);
  if (value === null) delete parent[last];
  else parent[last] = clone(value);
};

/* Firebase rejects undefined anywhere in a payload. Reproducing that is the
   point: it is the single most common reason a real write fails. */
function checkDefined(v, path) {
  if (v === undefined) throw new Error('undefined in payload at ' + path);
  if (v === null || typeof v !== 'object') return;
  Object.keys(v).forEach(function (k) { checkDefined(v[k], path + '/' + k); });
}

Mock.prototype._done = function (op, path) {
  this.log.push(op + ' ' + path);
  if (this.fail) return Promise.reject(new Error(this.fail));
  this._fire();
  return Promise.resolve();
};

Mock.prototype.set = function (path, value) {
  if (this.fail) { this.log.push('set ' + path); return Promise.reject(new Error(this.fail)); }
  checkDefined(value, path);
  this._write(path, value);
  return this._done('set', path);
};

Mock.prototype.update = function (path, patch) {
  if (this.fail) { this.log.push('update ' + path); return Promise.reject(new Error(this.fail)); }
  checkDefined(patch, path);
  var self = this;
  Object.keys(patch || {}).forEach(function (k) {
    /* A key in an update patch may itself be a path — Firebase's multi-location
       update. And null means delete, which is the behaviour the cms mirror
       relies on to drop a key that disappeared from the document. */
    self._write(path + '/' + k, patch[k] === null ? null : patch[k]);
  });
  return this._done('update', path);
};

Mock.prototype.push = function (path, value) {
  if (this.fail) { this.log.push('push ' + path); return Promise.reject(new Error(this.fail)); }
  checkDefined(value, path);
  /* Monotonic and sortable, like a real push id. */
  var key = '-mock' + String(Date.now()).slice(-6) + String(this._n++).padStart(4, '0');
  this._write(path + '/' + key, value === undefined ? null : value);
  this.log.push('push ' + path);
  if (this.fail) return Promise.reject(new Error(this.fail));
  this._fire();
  return Promise.resolve(key);
};

Mock.prototype.remove = function (path) {
  this._write(path, null);
  return this._done('remove', path);
};

Mock.prototype.get = function (path) {
  this.log.push('get ' + path);
  return Promise.resolve(this.read(path));
};

Mock.prototype.onValue = function (path, cb) {
  var wt = { path: path, cb: cb, last: ' ' };
  this.watchers.push(wt);
  this.log.push('onValue ' + path);
  var self = this;
  /* Real onValue delivers the current value asynchronously on attach. */
  Promise.resolve().then(function () { self._one(wt); });
  return function () {
    var i = self.watchers.indexOf(wt);
    if (i > -1) self.watchers.splice(i, 1);
  };
};

Mock.prototype._one = function (wt) {
  var v = this.read(wt.path);
  var json = JSON.stringify(v === undefined ? null : v);
  if (json === wt.last) return;
  wt.last = json;
  try { wt.cb(v); } catch (e) { console.warn('watcher threw: ' + e.message); }
};

Mock.prototype._fire = function () {
  var self = this;
  this.watchers.slice().forEach(function (wt) { self._one(wt); });
};

function strip(v) {
  if (v === undefined || typeof v === 'function') return null;
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(strip);
  var out = {};
  Object.keys(v).forEach(function (k) { out[k] = strip(v[k]); });
  return out;
}

/* The shape the project's own bridge exposes, so app code cannot tell the
   difference between this and firebase.js. */
Mock.prototype.bridge = function (paths) {
  var m = this;
  return {
    ready: Promise.resolve(true),
    ok: function () { return true; },
    why: function () { return null; },
    PATHS: paths,
    set: function (p, v) { return m.set(p, v); },
    push: function (p, v) { return m.push(p, v); },
    update: function (p, v) { return m.update(p, v); },
    remove: function (p) { return m.remove(p); },
    get: function (p) { return m.get(p); },
    onValue: function (p, cb) { return m.onValue(p, cb); },
    clean: function (v) { return strip(v); },
    serverTime: function () { return Date.now(); }
  };
};

module.exports = Mock;

/* ---------- self-test: the mock has to be right, or nothing built on it is -- */
if (require.main === module) {
  var f = [], ran = 0;
  function ck(n, c) { ran++; if (!c) f.push(n); }
  var m = new Mock();
  m.set('a/b', { x: 1, y: 2 });
  ck('set writes', JSON.stringify(m.read('a/b')) === '{"x":1,"y":2}');
  m.set('a/b', { x: 9 });
  ck('set replaces, dropping absent keys', JSON.stringify(m.read('a/b')) === '{"x":9}');
  m.update('a/b', { z: 3 });
  ck('update merges', JSON.stringify(m.read('a/b')) === '{"x":9,"z":3}');
  m.update('a/b', { x: null });
  ck('update with null deletes the key', JSON.stringify(m.read('a/b')) === '{"z":3}');
  m.update('a', { 'deep/nested': 7 });
  ck('update handles multi-location paths', m.read('a/deep/nested') === 7);
  m.remove('a/b');
  ck('remove deletes the node', m.read('a/b') === null);
  var seen = [];
  m.onValue('live', function (v) { seen.push(JSON.stringify(v)); });
  m.set('live', { n: 1 });
  m.set('live', { n: 2 });
  Promise.resolve().then(function () {
    return m.push('list', { hi: 1 });
  }).then(function (key) {
    ck('push returns a key', typeof key === 'string' && key.length > 4);
    ck('push stores under that key', m.read('list/' + key).hi === 1);
    return m.push('list', { hi: 2 });
  }).then(function (k2) {
    ck('two pushes do not collide', Object.keys(m.read('list')).length === 2 && !!k2);
    ck('onValue fired for each distinct change, including own writes', seen.length >= 2);
    ck('onValue delivers the latest value', seen[seen.length - 1].indexOf('"n":2') > -1);
    return m.get('live');
  }).then(function (v) {
    ck('get reads back', v && v.n === 2);
    var threw = false;
    try { m.set('bad', { a: undefined }); } catch (e) { threw = true; }
    ck('undefined in a payload is rejected, as Firebase does', threw);
    m.fail = 'permission denied';
    return m.set('nope', 1).then(function () { ck('a failing write rejects', false); },
                                 function () { ck('a failing write rejects', true); });
  }).then(function () {
    console.log(f.length ? 'MOCK FAIL (' + f.length + '/' + ran + '):\n  ' + f.join('\n  ')
      : 'fb-mock is faithful — ' + ran + ' checks');
    if (f.length) process.exitCode = 1;
  });
}
