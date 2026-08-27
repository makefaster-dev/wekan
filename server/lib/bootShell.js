/**
 * Static boot shell: paint the sign-in page's largest element from HTML.
 *
 * The client is a single-page app whose body is empty until the whole client
 * bundle has downloaded and executed, so the largest contentful paint of the
 * entry page (the logo above the sign-in form) waited for megabytes of
 * JavaScript. This injects a static copy of that logo into the HTML document
 * itself, absolutely positioned exactly where the app will render it, so the
 * page paints its largest element as soon as the document and image arrive.
 * When the app boots it renders the identical logo in the same place and a
 * tiny client hook removes the static copy (see
 * client/lib/bootShellRemoval.js) — same size and position, so there is no
 * layout shift and no repaint the eye can see.
 *
 * The shell respects the Admin Panel logo settings (hidden logo, custom
 * logo), reading them from a short-lived cache so the document response
 * never waits on the database. Visitors with a login-token cookie are
 * booting into the app, not the sign-in page, so they get no shell.
 */

import { Meteor } from 'meteor/meteor';
import { WebAppInternals } from 'meteor/webapp';
import Settings from '/models/settings';
import fs from 'fs';

const SETTINGS_TTL_MS = 30 * 1000;

let cached = { hideLogo: false, customLogoUrl: null };
let cachedAt = 0;
let refreshing = false;

function refreshLogoSettings() {
  if (refreshing) return;
  refreshing = true;
  Settings.findOneAsync({}, { fields: { hideLogo: 1, customLoginLogoImageUrl: 1 } })
    .then((s) => {
      cached = {
        hideLogo: !!(s && s.hideLogo),
        customLogoUrl: (s && s.customLoginLogoImageUrl) || null,
      };
      cachedAt = Date.now();
      refreshing = false;
    })
    .catch(() => {
      cachedAt = Date.now();
      refreshing = false;
    });
}

function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function hasLoginCookie(request) {
  const cookies = String((request.headers && request.headers.cookie) || '');
  return /(?:^|;\s*)(?:meteor_login_token|wekan_login_token)=[^;\s]/.test(cookies);
}

function logoPath() {
  try {
    const prefix = (__meteor_runtime_config__ && __meteor_runtime_config__.ROOT_URL_PATH_PREFIX) || '';
    return `${prefix}/wekan-logo.svg`;
  } catch (e) {
    return '/wekan-logo.svg';
  }
}

// The default logo inlined as a data URI, so painting the page's largest
// element needs no extra request: together with the inlined stylesheet the
// document alone carries everything first paint needs. Falls back to the
// URL when the file cannot be found.
let inlineLogoSrc = null;

function loadInlineLogo() {
  try {
    const byArch = WebAppInternals.staticFilesByArch || {};
    for (const arch of Object.keys(byArch)) {
      const item = byArch[arch]['/wekan-logo.svg'];
      if (item && item.absolutePath) {
        const svg = fs.readFileSync(item.absolutePath);
        inlineLogoSrc = `data:image/svg+xml;base64,${svg.toString('base64')}`;
        return;
      }
    }
  } catch (e) {
    inlineLogoSrc = null;
  }
}

Meteor.startup(() => {
  refreshLogoSettings();
  loadInlineLogo();

  WebAppInternals.registerBoilerplateDataCallback('wekan-boot-shell', (request, data) => {
    try {
      if (Date.now() - cachedAt > SETTINGS_TTL_MS) refreshLogoSettings();
      if (cached.hideLogo) return false;
      if (hasLoginCookie(request)) return false;
      const src = cached.customLogoUrl
        ? escapeAttribute(cached.customLogoUrl)
        : (inlineLogoSrc || logoPath());
      // Same geometry as the logo the sign-in layout renders (300px wide,
      // horizontally centered, 76px from the top); absolutely positioned so
      // removing it cannot shift layout.
      const shell =
        '<div id="wekan-boot-shell" aria-hidden="true" style="position:absolute;top:76px;left:50%;transform:translateX(-50%);width:300px;pointer-events:none;">' +
        `<img src="${src}" alt="" width="300" height="209" style="width:300px;height:auto;">` +
        '</div>';
      data.dynamicBody = (data.dynamicBody || '') + shell;
      return true;
    } catch (e) {
      // The shell is cosmetic; never let it break the document response.
      return false;
    }
  });
});
