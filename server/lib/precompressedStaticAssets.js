/**
 * Precompressed static assets.
 *
 * Meteor's webapp compresses every static JS/CSS response with gzip at
 * runtime, on every request, at the default zlib level. The client bundle
 * is by far the largest thing on the first-load critical path, so both the
 * codec and the compression level matter: Brotli at its maximum quality is
 * roughly 20-25% smaller than runtime gzip for the same JavaScript, and
 * because the hashed asset names make each file immutable, the expensive
 * compression only ever has to happen once per file per server start.
 *
 * At startup this module walks the static-file manifest of every web arch,
 * pre-generates Brotli (quality 11) and gzip (level 9) siblings for the
 * cacheable text assets (JS/CSS), and keeps them in memory. A raw handler
 * (registered before webapp's own static middleware) then serves the best
 * encoding the client accepts, with the same immutable cache headers the
 * runtime path uses. Anything it does not recognize falls through to
 * Meteor's own static file serving unchanged.
 */

import { Meteor } from 'meteor/meteor';
import { WebApp, WebAppInternals } from 'meteor/webapp';
import zlib from 'zlib';
import fs from 'fs';

const COMPRESSIBLE_TYPES = { js: 'application/javascript; charset=UTF-8', css: 'text/css; charset=UTF-8' };
const MIN_BYTES = 1024;

// pathname -> { br, gzip, contentType, hash }
const precompressed = new Map();

function precompressStaticAssets() {
  const byArch = WebAppInternals.staticFilesByArch || {};
  for (const arch of Object.keys(byArch)) {
    const files = byArch[arch];
    for (const pathname of Object.keys(files)) {
      const item = files[pathname];
      if (!item || !item.cacheable || !COMPRESSIBLE_TYPES[item.type]) continue;
      if (precompressed.has(pathname)) continue;
      let raw;
      try {
        if (typeof item.content === 'string') {
          raw = Buffer.from(item.content, 'utf8');
        } else if (item.absolutePath) {
          raw = fs.readFileSync(item.absolutePath);
        } else {
          continue;
        }
      } catch (e) {
        continue;
      }
      if (raw.length < MIN_BYTES) continue;
      const br = zlib.brotliCompressSync(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      });
      const gzip = zlib.gzipSync(raw, { level: 9 });
      precompressed.set(pathname, {
        br,
        gzip,
        contentType: COMPRESSIBLE_TYPES[item.type],
        hash: item.hash || null,
      });
    }
  }
}

function acceptedEncodings(req) {
  const header = req.headers['accept-encoding'] || '';
  return String(header).toLowerCase();
}

WebApp.rawHandlers.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.headers.range) return next();
  const pathname = (req.url || '').split('?')[0];
  const entry = precompressed.get(pathname);
  if (!entry) return next();

  const accepted = acceptedEncodings(req);
  let body = null;
  let encoding = null;
  if (accepted.includes('br')) {
    body = entry.br;
    encoding = 'br';
  } else if (accepted.includes('gzip')) {
    body = entry.gzip;
    encoding = 'gzip';
  } else {
    return next();
  }

  if (entry.hash && req.headers['if-none-match'] === `"${entry.hash}"`) {
    res.writeHead(304);
    res.end();
    return;
  }

  res.setHeader('Content-Type', entry.contentType);
  res.setHeader('Content-Encoding', encoding);
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (entry.hash) res.setHeader('ETag', `"${entry.hash}"`);
  res.setHeader('Content-Length', body.length);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
});

Meteor.startup(() => {
  try {
    precompressStaticAssets();
  } catch (e) {
    // Precompression is an optimization; never let it break startup.
    console.error('Precompressing static assets failed:', e);
  }
});
