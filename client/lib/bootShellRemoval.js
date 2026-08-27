/**
 * Remove the static boot shell once the app has painted its own UI.
 *
 * The server injects a static copy of the sign-in logo into the HTML
 * document so the page paints its largest element before the client bundle
 * arrives (see server/lib/bootShell.js). As soon as the app renders real
 * content into the body, that static copy is redundant; this hook waits for
 * the first application element to appear and then removes the shell. It is
 * absolutely positioned, so removal cannot shift layout.
 */

import { Meteor } from 'meteor/meteor';

const MAX_WAIT_MS = 15 * 1000;

Meteor.startup(() => {
  const shell = document.getElementById('wekan-boot-shell');
  if (!shell) return;
  const startedAt = Date.now();
  const tick = () => {
    const appPainted = document.querySelector(
      '.auth-layout, #header, .board-wrapper, #content, .setting-content',
    );
    if (appPainted || Date.now() - startedAt > MAX_WAIT_MS) {
      shell.remove();
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
