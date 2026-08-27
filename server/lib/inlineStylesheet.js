/**
 * Inline the merged stylesheet into the HTML document.
 *
 * With the build merging every stylesheet into a single minified file, the
 * page's whole CSS is small enough to ship inside the document itself: one
 * fewer render-blocking round trip before first paint, at the cost of a
 * modestly larger (still compressed) document. The hashed stylesheet URL
 * stays available for hot code push and for clients that already cached it.
 *
 * The CSS content is read from the static-file manifest once per server
 * start and re-read when hot code push swaps the bundle (the manifest and
 * hash change together, so the hash is the cache key).
 */

import { Meteor } from 'meteor/meteor';
import { WebAppInternals } from 'meteor/webapp';
import fs from 'fs';

// hash -> inline <style> markup
const inlineCssByHash = new Map();

function inlineStyleFor(cssItem) {
  const hash = cssItem.url || '';
  if (inlineCssByHash.has(hash)) return inlineCssByHash.get(hash);
  let markup = null;
  try {
    const pathname = String(cssItem.url || '').split('?')[0];
    const byArch = WebAppInternals.staticFilesByArch || {};
    for (const arch of Object.keys(byArch)) {
      const item = byArch[arch][pathname];
      if (item && item.type === 'css') {
        const css = item.content != null
          ? String(item.content)
          : fs.readFileSync(item.absolutePath, 'utf8');
        // A stylesheet cannot contain a literal </style> safely; bail out to
        // the plain link if one ever appears.
        if (!css.includes('</style')) {
          markup = `<style class="__meteor-css__">${css}</style>`;
        }
        break;
      }
    }
  } catch (e) {
    markup = null;
  }
  inlineCssByHash.set(hash, markup);
  return markup;
}

Meteor.startup(() => {
  WebAppInternals.registerBoilerplateDataCallback('wekan-inline-stylesheet', (request, data) => {
    try {
      const css = Array.isArray(data.css) ? data.css : [];
      // Only worth it when the build has merged CSS into a single file.
      if (css.length !== 1) return false;
      const markup = inlineStyleFor(css[0]);
      if (!markup) return false;
      data.css = [];
      data.dynamicHead = (data.dynamicHead || '') + markup;
      return true;
    } catch (e) {
      // Styling delivery is an optimization; never break the document.
      return false;
    }
  });
});
