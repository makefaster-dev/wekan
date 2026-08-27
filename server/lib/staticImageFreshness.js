/**
 * Freshness window for unhashed static images.
 *
 * Static assets whose URL carries a content hash are served immutable, but
 * plain-named images (the logo and the icon set) were served with max-age=0,
 * so every repeat visit paid a conditional-request round trip per image
 * before it could be shown from cache. These images change at most between
 * releases; an hour of freshness lets repeat visits paint them straight from
 * cache and still revalidates with the ETag afterwards.
 *
 * The built-in static handler sets its own Cache-Control, so this wraps the
 * response's setHeader for matching requests and substitutes the freshness
 * window when that header is written.
 */

import { WebApp, WebAppInternals } from 'meteor/webapp';

const IMAGE_MAX_AGE_SECONDS = 3600;
const IMAGE_EXTENSION = /\.(svg|png|ico|webp|jpe?g|gif|avif)$/i;

function isUnhashedStaticImage(pathname) {
  const byArch = WebAppInternals.staticFilesByArch || {};
  for (const arch of Object.keys(byArch)) {
    const item = byArch[arch][pathname];
    if (item) return !item.cacheable;
  }
  return false;
}

WebApp.rawHandlers.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const pathname = (req.url || '').split('?')[0];
  if (!IMAGE_EXTENSION.test(pathname) || !isUnhashedStaticImage(pathname)) return next();
  const originalSetHeader = res.setHeader;
  res.setHeader = function (name, value) {
    if (String(name).toLowerCase() === 'cache-control') {
      value = `public, max-age=${IMAGE_MAX_AGE_SECONDS}`;
    }
    return originalSetHeader.call(this, name, value);
  };
  next();
});
