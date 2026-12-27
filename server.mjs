import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const HOST = '0.0.0.0';
const PORT = Number.parseInt(process.env.PORT || '8080', 10);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function getContentType(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

async function resolveFile(urlPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPathname);
  } catch {
    return null;
  }

  const normalized = path.posix.normalize(decoded).replace(/^\/+/, '');
  const target = path.resolve(DIST_DIR, normalized || 'index.html');
  if (!target.startsWith(DIST_DIR + path.sep) && target !== DIST_DIR) {
    return null;
  }

  try {
    const stat = await fs.stat(target);
    if (stat.isFile()) {
      return { filePath: target, isHashedAsset: normalized.startsWith('assets/') };
    }
    if (stat.isDirectory()) {
      const idx = path.join(target, 'index.html');
      const idxStat = await fs.stat(idx);
      if (idxStat.isFile()) {
        return { filePath: idx, isHashedAsset: false };
      }
    }
  } catch {
    // Fall through to SPA fallback if no file extension
  }

  if (!path.extname(normalized)) {
    const fallback = path.join(DIST_DIR, 'index.html');
    try {
      const stat = await fs.stat(fallback);
      if (stat.isFile()) {
        return { filePath: fallback, isHashedAsset: false };
      }
    } catch {
      return null;
    }
  }

  return null;
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (parsedUrl.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(method === 'HEAD' ? '' : 'ok');
    return;
  }

  const resolved = await resolveFile(parsedUrl.pathname);
  if (!resolved) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(method === 'HEAD' ? '' : 'Not Found');
    return;
  }

  try {
    const body = await fs.readFile(resolved.filePath);
    const cacheControl = resolved.isHashedAsset
      ? 'public, max-age=31536000, immutable'
      : resolved.filePath.endsWith('.html')
        ? 'no-cache'
        : 'public, max-age=3600';

    res.writeHead(200, {
      'Content-Type': getContentType(resolved.filePath),
      'Content-Length': body.byteLength,
      'Cache-Control': cacheControl,
    });
    res.end(method === 'HEAD' ? '' : body);
  } catch (err) {
    console.error('Failed to serve file:', resolved.filePath, err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(method === 'HEAD' ? '' : 'Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`vsinger-songlist listening on http://${HOST}:${PORT}`);
});
