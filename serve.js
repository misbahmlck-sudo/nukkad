/* ==========================================================================
   NUKKAD — local dev server.

   Why this file exists: the Firebase v10 SDK you asked for is ES modules, and
   a browser refuses to import a module from a file:// page. Opening
   index.html by double-clicking it will still load the shop — it falls back
   to its local copy and warns in the console — but it will not reach the
   database. Served over http://localhost it does.

   Run:  node serve.js        then open http://localhost:5173
   ========================================================================== */
'use strict';
var http = require('http'), fs = require('fs'), path = require('path'), url = require('url');

var ROOT = __dirname;
var PORT = Number(process.argv[2] || process.env.PORT || 5173);

var TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

http.createServer(function (req, res) {
  var pathname = decodeURIComponent(url.parse(req.url).pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';

  /* Resolve, then confirm the result is still inside the project. Without this
     a request for /../../etc/passwd would be served happily. */
  var file = path.normalize(path.join(ROOT, pathname));
  if (file.indexOf(ROOT) !== 0) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }

  fs.readFile(file, function (err, buf) {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found: ' + pathname);
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      /* No caching: an edit should show up on refresh, not two refreshes later. */
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
}).listen(PORT, function () {
  console.log('NUKKAD is serving from ' + ROOT);
  console.log('  storefront   http://localhost:' + PORT + '/');
  console.log('  admin panel  http://localhost:' + PORT + '/admin/');
  console.log('\nStop with Ctrl+C.');
});
