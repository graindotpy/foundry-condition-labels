/**
 * [Grainserver] Condition Labels
 * Shows each status effect's name next to its icon in the Token HUD's "Assign Status Effects" palette.
 *
 * The core icons stay in the DOM untouched (same classes, data-action and data-status-id), so core's toggle,
 * dnd5e's exhaustion and concentration handling and other modules' styling keep working. Each icon is wrapped in
 * a row with its name; a click or right-click anywhere on the row is passed on to the icon.
 */
import { findStatus, gridShape, labelFor, orderEntries } from "./labels.mjs";
import { choosePlacement } from "./placement.mjs";

const MOD = "grainserver-condition-labels";

const rerender = () => {
  const hud = canvas?.tokens?.hud;
  if ( hud?.rendered && hud.object ) hud.render();
};

Hooks.once("init", () => {
  game.settings.register(MOD, "enabled", {
    name: "GSCL.Settings.Enabled.Name", hint: "GSCL.Settings.Enabled.Hint",
    scope: "client", config: true, type: Boolean, default: true, onChange: rerender
  });
  game.settings.register(MOD, "columns", {
    name: "GSCL.Settings.Columns.Name", hint: "GSCL.Settings.Columns.Hint",
    scope: "client", config: true, type: Number, range: { min: 1, max: 4, step: 1 }, default: 2, onChange: rerender
  });
  game.settings.register(MOD, "sort", {
    name: "GSCL.Settings.Sort.Name", hint: "GSCL.Settings.Sort.Hint",
    scope: "client", config: true, type: Boolean, default: true, onChange: rerender
  });
  const mod = game.modules.get(MOD);
  if ( mod ) mod.api = { decorate };
});

Hooks.on("renderTokenHUD", (app, html) => {
  try {
    decorate(app, html);
  } catch(err) {
    console.error(`${MOD} | could not label the status effects`, err);
  }
});

/** Copy a pointer event onto the icon so every listener sees the icon as the target. */
function forward(event, img) {
  if ( event.target === img ) return;
  event.preventDefault();
  event.stopPropagation();
  img.dispatchEvent(new MouseEvent(event.type, {
    bubbles: true, cancelable: true, composed: true, view: window,
    button: event.button, buttons: event.buttons, detail: event.detail,
    clientX: event.clientX, clientY: event.clientY, screenX: event.screenX, screenY: event.screenY,
    shiftKey: event.shiftKey, ctrlKey: event.ctrlKey, altKey: event.altKey, metaKey: event.metaKey
  }));
}

/** dnd5e exhaustion level for the HUD's actor, if any. */
function exhaustionLevel(actor) {
  const level = foundry.utils.getProperty(actor ?? {}, "system.attributes.exhaustion");
  return Number.isFinite(level) ? level : undefined;
}

/**
 * Turn the status palette of a rendered Token HUD into a labelled list.
 * @param {TokenHUD} app
 * @param {HTMLElement|jQuery} html
 * @returns {boolean} Whether the palette was labelled.
 */
export function decorate(app, html) {
  if ( !game.settings.get(MOD, "enabled") ) return false;
  const root = (html instanceof HTMLElement) ? html : (html?.[0] ?? app?.element);
  const palette = root?.querySelector?.(".palette.status-effects");
  if ( !palette || palette.classList.contains("gscl") ) return false;
  const icons = [...palette.querySelectorAll(":scope > .effect-control[data-status-id]")];
  if ( !icons.length ) return false;

  const actor = app?.actor ?? app?.object?.actor;
  const exhaustion = exhaustionLevel(actor);
  const entries = icons.map(img => {
    const id = img.dataset.statusId;
    const status = findStatus(CONFIG.statusEffects, id);
    const title = img.dataset.tooltipText || (status?.name ? game.i18n.localize(status.name) : "");
    const level = (id === "exhaustion") ? exhaustion : undefined;
    return { img, id, label: labelFor({ id, title, level }) };
  });
  const ordered = orderEntries(entries, game.settings.get(MOD, "sort"), game.i18n.lang);

  const frag = document.createDocumentFragment();
  for ( const { img, id, label } of ordered ) {
    const row = document.createElement("div");
    row.className = "gscl-row";
    row.dataset.statusId = id;
    row.classList.toggle("active", img.classList.contains("active"));
    row.classList.toggle("overlay", img.classList.contains("overlay"));
    const name = document.createElement("span");
    name.className = "gscl-name";
    name.textContent = label;
    row.append(img, name);
    // Foundry takes a right-click from "contextmenu" in v13 and from "auxclick" in v14, never both.
    for ( const type of ["click", "contextmenu", "auxclick"] ) row.addEventListener(type, ev => forward(ev, img));
    frag.append(row);
  }
  palette.append(frag);

  const { columns, rows } = gridShape(ordered.length, game.settings.get(MOD, "columns"));
  palette.style.setProperty("--gscl-columns", String(columns));
  palette.style.setProperty("--gscl-rows", String(rows));
  palette.classList.add("gscl");
  palette.dataset.gsclColumns = String(columns);
  palette.dataset.gsclCount = String(ordered.length);
  // Fit only once the panel is open and the HUD has been placed next to the token (after this render).
  const fitWhenOpen = () => { if ( palette.classList.contains("active") ) afterLayout(() => fit(palette)); };
  fitWhenOpen();
  new MutationObserver(fitWhenOpen).observe(palette, { attributes: true, attributeFilter: ["class"] });
  return true;
}

const MARGIN = 8;

/** Run after the browser has laid out the current frame (two animation frames). */
const afterLayout = fn => requestAnimationFrame(() => requestAnimationFrame(fn));

/**
 * Keep the labelled palette inside the window and clear of Foundry's panels. Bigger icons (e.g. Token HUD Scaler)
 * and long condition lists can make it taller than the window: first add columns (up to 4), then place it beside
 * the token on the right or left, sliding it as little as needed.
 * @param {HTMLElement} palette
 */
export function fit(palette) {
  if ( !palette?.isConnected || !palette.classList.contains("gscl") || !palette.classList.contains("active") ) return;
  for ( const prop of ["translate", "max-height", "overflow-y"] ) palette.style.removeProperty(prop);
  const count = Number(palette.dataset.gsclCount) || 1;
  const availH = window.innerHeight - (2 * MARGIN);
  const availW = window.innerWidth - (2 * MARGIN);
  const setShape = cols => {
    const shape = gridShape(count, cols);
    palette.style.setProperty("--gscl-columns", String(shape.columns));
    palette.style.setProperty("--gscl-rows", String(shape.rows));
    return palette.getBoundingClientRect();
  };
  let columns = Number(palette.dataset.gsclColumns) || 2;
  let rect = setShape(columns);
  if ( !rect.height ) return;

  // Too tall: add columns while the panel still fits across the window.
  while ( (rect.height > availH) && (columns < 4) && (columns < count) ) {
    const wider = setShape(columns + 1);
    if ( wider.width > availW ) { rect = setShape(columns); break; }
    columns += 1;
    rect = wider;
  }

  // The HUD may be scaled (canvas zoom, Token HUD Scaler): convert screen pixels to the palette's own pixels.
  const scale = ((palette.offsetHeight > 0) ? (rect.height / palette.offsetHeight) : 1) || 1;

  // Still too tall (very short window): cap the height and let it scroll.
  if ( rect.height > availH ) {
    palette.style.maxHeight = `${availH / scale}px`;
    palette.style.overflowY = "auto";
    rect = palette.getBoundingClientRect();
  }

  // Pick a spot: beside the token on the right (Foundry's place for it) or, if that is cramped, on the left,
  // sliding only as far as needed to stay inside the window and clear of the sidebar, macro bar and other panels.
  const target = placeFor(palette, rect);
  palette.dataset.gsclSide = target?.side ?? "right";
  if ( !target ) return;

  // Move with the `translate` property: it composes with any transform the HUD or other modules use, and
  // (unlike margins) moves the panel by exactly the amount asked, however it is aligned. Measure again and correct
  // in case something scales the shift.
  let tx = 0;
  let ty = 0;
  for ( let i = 0; i < 3; i++ ) {
    const dx = target.left - rect.left;
    const dy = target.top - rect.top;
    if ( (Math.abs(dx) < 1) && (Math.abs(dy) < 1) ) break;
    tx += dx / scale;
    ty += dy / scale;
    palette.style.translate = `${tx}px ${ty}px`;
    rect = palette.getBoundingClientRect();
  }
}

/** Foundry's interface panels drawn on top of the token HUD. */
const PANELS = ["#sidebar", "#hotbar", "#scene-controls", "#players", "#scene-navigation", "#camera-views"];

/** Screen rectangles of the visible elements matching the selectors. */
function visibleRects(selectors, root = document) {
  const out = [];
  for ( const sel of selectors ) {
    for ( const el of root.querySelectorAll(sel) ) {
      const r = el.getBoundingClientRect();
      if ( (r.width < 1) || (r.height < 1) ) continue;
      const style = getComputedStyle(el);
      if ( (style.visibility === "hidden") || (style.display === "none") || (Number(style.opacity) === 0) ) continue;
      out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }
  return out;
}

/**
 * Work out where the open palette should go.
 * @param {HTMLElement} palette
 * @param {DOMRect} rect  Where the palette is now, at Foundry's own spot to the right of the token.
 */
export function placeFor(palette, rect) {
  const hud = palette.closest("#token-hud");
  const right = { side: "right", left: rect.left, top: rect.top };
  const anchors = [right];
  // The mirror spot on the left: the same gap from the left column of buttons as Foundry leaves on the right.
  const colL = hud?.querySelector(":scope > .col.left")?.getBoundingClientRect();
  const colR = hud?.querySelector(":scope > .col.right")?.getBoundingClientRect();
  if ( colL?.width && colR?.width ) {
    const gap = Math.max(0, rect.left - colR.right);
    anchors.push({ side: "left", left: colL.left - gap - rect.width, top: rect.top });
  }
  // The token and its HUD buttons: better not covered, but they matter less than the sidebar or macro bar.
  const soft = hud ? visibleRects([":scope > .col"], hud) : [];
  const own = hud?.getBoundingClientRect();
  if ( own?.width ) soft.push({ left: own.left, top: own.top, right: own.right, bottom: own.bottom });
  return choosePlacement({
    size: { width: rect.width, height: rect.height },
    anchors,
    view: { width: window.innerWidth, height: window.innerHeight },
    obstacles: visibleRects(PANELS),
    soft,
    margin: MARGIN
  });
}

/** Re-fit an open palette when the view moves or the window is resized. */
const refit = () => {
  const palette = canvas?.tokens?.hud?.element?.querySelector?.(".palette.status-effects.gscl.active");
  if ( palette ) afterLayout(() => fit(palette));
};
Hooks.on("canvasPan", refit);
window.addEventListener("resize", refit);
// The sidebar and macro bar slide open and shut: place the panel again once they have settled.
const refitLater = () => { refit(); setTimeout(refit, 400); };
Hooks.on("collapseSidebar", refitLater);
Hooks.on("changeSidebarTab", refitLater);
Hooks.on("renderHotbar", refitLater);
