/**
 * Short freshness window for the HTML document.
 *
 * The application shell (the HTML boilerplate) was served with no
 * Cache-Control header at all, so every repeat visit paid a full document
 * round trip before anything could paint. The shell only carries the hashed
 * asset URLs and the runtime config, and hot code push updates running
 * clients over the live connection anyway, so a briefly stale document is
 * harmless: a returning visitor within the window boots straight from cache
 * and the hashed assets take care of correctness.
 *
 * Only GET/HEAD requests that will be answered with the application shell
 * get the header; API, file-serving and websocket paths are left alone.
 */

import { WebApp } from 'meteor/webapp';

const HTML_MAX_AGE_SECONDS = 60;

// Paths answered by dedicated handlers (REST API, file serving, DDP) — never
// give these a freshness window from here.
const EXCLUDED_PREFIXES = [
  '/api/',
  '/cdn/',
  '/cfs/',
  '/attachments/',
  '/avatars/',
  '/sockjs/',
  '/websocket',
];

function wantsHtmlDocument(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const pathname = (req.url || '').split('?')[0];
  // Static assets have file extensions; the app shell's routes do not.
  if (/\.[a-zA-Z0-9]+$/.test(pathname)) return false;
  for (const prefix of EXCLUDED_PREFIXES) {
    if (pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix)) return false;
  }
  const accept = String(req.headers.accept || '');
  return accept.includes('text/html');
}

WebApp.rawHandlers.use((req, res, next) => {
  if (wantsHtmlDocument(req)) {
    res.setHeader('Cache-Control', `private, max-age=${HTML_MAX_AGE_SECONDS}`);
  }
  next();
});
