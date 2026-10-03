// A static server for the browser tests: one root, a free port.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.gz': 'application/gzip', '.txt': 'text/plain; charset=utf-8',
};

export function serve(root, port = 0) {
  const base = path.resolve(root);
  const answer = (res, code, text) => { if (!res.headersSent) res.writeHead(code); res.end(text); };
  // No request may throw out of here: an uncaught throw would end the test process.
  const server = http.createServer((req, res) => {
    try {
      let name;
      try { name = decodeURIComponent(req.url.split('?')[0]); } catch { answer(res, 400, 'Bad request'); return; }
      if (name.includes('\0')) { answer(res, 400, 'Bad request'); return; }
      let file = path.join(base, name);
      if (file !== base && !file.startsWith(base + path.sep)) { answer(res, 403, 'Forbidden'); return; }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      fs.readFile(file, (err, data) => {
        // Chrome asks for /favicon.ico by itself on a page that names no icon (the text
        // page open() clears storage on): no content, so only the page's own 404s are errors.
        if (err) { if (name === '/favicon.ico') answer(res, 204); else answer(res, 404, 'Not found'); return; }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(data);
      });
    } catch { answer(res, 500, 'Server error'); }
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}/`,
      close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }),
    }));
  });
}
