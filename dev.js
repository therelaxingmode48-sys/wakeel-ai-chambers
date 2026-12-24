// Local dev server: node dev.js  ->  http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
try { fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n').forEach(l => {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*([^#\n]*)/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}); } catch (e) {}
const handler = require('./api/index.js');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api')) return handler(req, res);
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  const f = path.join(__dirname, 'public', path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  fs.readFile(f, (e, d) => {
    if (e) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); res.end(d);
  });
}).listen(process.env.PORT || 3000, () => console.log('WakeelAI Chambers on http://localhost:' + (process.env.PORT || 3000)));
