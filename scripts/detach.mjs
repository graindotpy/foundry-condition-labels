/**
 * [Grainserver] Quality of Life: a button in window title bars that moves the window into a browser window of its own
 * (for another monitor) and back. Foundry v14 has this built in, but only inside the window's ⋮ menu.
 *
 * The button carries Foundry's own "detach" / "attach" action, so Foundry's click handler does the work and the menu
 * entries stay as they are. Foundry globals are only touched inside functions, so the rules can be unit tested.
 */

const CONTROLS = {
  detach: { action: "detach", icon: "fa-arrow-up-right-from-square", label: "APPLICATION.ACTIONS.Detach" },
  attach: { action: "attach", icon: "fa-arrow-down-to-square", label: "APPLICATION.ACTIONS.Attach" }
};

/**
 * What the button should do for a window right now, by the same rules as the ⋮ menu.
 * @param {ApplicationV2} app
 * @returns {{action: string, icon: string, label: string}|null}  Null when the window can do neither.
 */
export function controlFor(app) {
  if ( app._canDetach() ) return CONTROLS.detach;
  if ( app._canAttach() ) return CONTROLS.attach;
  return null;
}

/** Whether this Foundry can move windows out at all (v14 and later). */
export const canDetachWindows = () => typeof foundry.applications.api.ApplicationV2.prototype.detachWindow === "function";

const headerOf = app => app.element?.querySelector(":scope > .window-header");

/** Make an existing button match the window's state. Runs on every drag step, so it writes only on a change. */
function sync(app) {
  const button = headerOf(app)?.querySelector(":scope > .gsql-detach");
  if ( !button ) return;
  const control = controlFor(app);
  button.hidden = !control;
  if ( !control || (button.dataset.action === control.action) ) return;
  // The icon is on the button itself: Foundry minimises the window on a double-click of anything without an action.
  button.className = `header-control icon fa-solid ${control.icon} gsql-detach`;
  button.dataset.action = control.action;
  button.setAttribute("aria-label", game.i18n.localize(control.label));
}

/** Windows and title bars already being listened to: a window that is closed and opened again gets a new title bar. */
const followed = new WeakSet();

/** Whether Foundry has hidden the window's X although the window is still in the main view. */
export function lostItsX(app) {
  const close = app.window.close;
  return !app.window.windowId && !!close && (close.hidden || close.classList.contains("hidden"));
}

/** Longer than a window takes to move out. */
const MOVE_TIME = 1500;
const repairing = new WeakSet();

/**
 * Foundry hides the X just before it moves a window out, and leaves it hidden when the browser blocks the pop-up
 * (14.371, from its own menu too; this can go once Foundry fixes it). Give a move that is still going on time to finish,
 * and if the window is still here, have Foundry work out its title bar again. The content is not redrawn.
 */
function restoreX(app) {
  if ( repairing.has(app) || !lostItsX(app) ) return;
  repairing.add(app);
  setTimeout(() => {
    repairing.delete(app);
    if ( !app.rendered || !lostItsX(app) ) return;
    try {
      app._updateFrame({ window: {} });
    } catch(err) {
      console.error("grainserver-condition-labels | could not bring back the window's X", err);
    }
  }, MOVE_TIME);
}

/**
 * Add the button to a window's title bar, or take it away when it's turned off.
 * @param {ApplicationV2} app
 * @param {boolean} enabled
 */
export function decorateWindow(app, enabled) {
  const header = headerOf(app);
  // Yes/no questions and the like are answered and gone: no button there.
  if ( !header || (app instanceof foundry.applications.api.DialogV2) ) return;
  const existing = header.querySelector(":scope > .gsql-detach");
  if ( !enabled ) { existing?.remove(); return; }
  if ( !existing ) {
    const button = header.ownerDocument.createElement("button");
    button.type = "button";
    button.className = "gsql-detach";
    button.dataset.tooltip = ""; // Foundry then shows the aria-label.
    const before = header.querySelector(':scope > [data-action="toggleControls"]') ?? header.querySelector(':scope > [data-action="close"]');
    if ( before ) before.before(button);
    else header.append(button);
  }
  if ( !followed.has(header) ) {
    followed.add(header);
    // Look again as the pointer moves over the title bar: a window adopted by another one reports its move a moment too
    // early, and a blocked pop-up isn't reported at all.
    header.addEventListener("pointerover", () => {
      if ( !header.querySelector(":scope > .gsql-detach") ) return;
      sync(app);
      restoreX(app);
    });
  }
  if ( !followed.has(app) ) {
    followed.add(app);
    // Foundry has no hook for a window moving out or back, but it always positions the window right after.
    app.addEventListener("position", () => sync(app));
  }
  sync(app);
}

/** Apply a change of the setting to every open window. */
export function decorateAll(enabled) {
  for ( const app of foundry.applications.instances.values() ) if ( app.rendered ) decorateWindow(app, enabled);
}
