/**
 * [Grainserver] Condition Labels
 * Shows each status effect's name next to its icon in the Token HUD's "Assign Status Effects" palette.
 *
 * The core icons stay in the DOM untouched (same classes, data-action and data-status-id), so core's toggle,
 * dnd5e's exhaustion and concentration handling and other modules' styling keep working. Each icon is wrapped in
 * a row with its name; a click or right-click anywhere on the row is passed on to the icon.
 */
import { gridShape, labelFor, orderEntries } from "./labels.mjs";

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
    const status = CONFIG.statusEffects.find(s => s.id === id);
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
    row.addEventListener("click", ev => forward(ev, img));
    row.addEventListener("contextmenu", ev => forward(ev, img));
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
 * Keep the labelled palette inside the window. Bigger icons (e.g. Token HUD Scaler) and long condition lists can
 * make it taller than the space around the token: first add columns (up to 4), then nudge it up or down.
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

  const shiftInto = (start, end, size) => {
    if ( start < MARGIN ) return MARGIN - start;
    if ( end > (size - MARGIN) ) return Math.max((size - MARGIN) - end, MARGIN - start);
    return 0;
  };
  // Nudge with the `translate` property: it composes with any transform the HUD or other modules use, and
  // (unlike margins) moves the panel by exactly the amount asked, however it is aligned. Measure again and correct
  // once more in case something scales the shift.
  let tx = 0;
  let ty = 0;
  for ( let i = 0; i < 3; i++ ) {
    const dy = shiftInto(rect.top, rect.bottom, window.innerHeight);
    const dx = shiftInto(rect.left, rect.right, window.innerWidth);
    if ( (Math.abs(dx) < 1) && (Math.abs(dy) < 1) ) break;
    tx += dx / scale;
    ty += dy / scale;
    palette.style.translate = `${tx}px ${ty}px`;
    rect = palette.getBoundingClientRect();
  }
}

/** Re-fit an open palette when the view moves or the window is resized. */
const refit = () => {
  const palette = canvas?.tokens?.hud?.element?.querySelector?.(".palette.status-effects.gscl.active");
  if ( palette ) afterLayout(() => fit(palette));
};
Hooks.on("canvasPan", refit);
window.addEventListener("resize", refit);
