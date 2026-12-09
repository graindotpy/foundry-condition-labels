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
  fit(palette);
  new MutationObserver(() => { if ( palette.classList.contains("active") ) fit(palette); })
    .observe(palette, { attributes: true, attributeFilter: ["class"] });
  return true;
}

const MARGIN = 8;

/**
 * Keep the labelled palette inside the window. Bigger icons (e.g. Token HUD Scaler) and long condition lists can
 * make it taller than the space around the token: first add columns (up to 4), then nudge it up or down.
 * @param {HTMLElement} palette
 */
export function fit(palette) {
  if ( !palette?.isConnected || !palette.classList.contains("gscl") ) return;
  palette.style.removeProperty("margin-top");
  const count = Number(palette.dataset.gsclCount) || 1;
  const available = window.innerHeight - (2 * MARGIN);
  let columns = Number(palette.dataset.gsclColumns) || 2;
  const base = gridShape(count, columns);
  palette.style.setProperty("--gscl-columns", String(base.columns));
  palette.style.setProperty("--gscl-rows", String(base.rows));
  let rect = palette.getBoundingClientRect();
  while ( (rect.height > available) && (columns < 4) && (columns < count) ) {
    columns += 1;
    const shape = gridShape(count, columns);
    palette.style.setProperty("--gscl-columns", String(shape.columns));
    palette.style.setProperty("--gscl-rows", String(shape.rows));
    rect = palette.getBoundingClientRect();
  }
  if ( !rect.height ) return;
  let shift = 0;
  if ( rect.top < MARGIN ) shift = MARGIN - rect.top;
  else if ( rect.bottom > (window.innerHeight - MARGIN) ) {
    shift = Math.max((window.innerHeight - MARGIN) - rect.bottom, MARGIN - rect.top);
  }
  if ( !shift ) return;
  // The HUD may be scaled (canvas zoom, Token HUD Scaler): convert screen pixels to the palette's own pixels.
  const scale = (palette.offsetHeight > 0) ? (rect.height / palette.offsetHeight) : 1;
  const current = parseFloat(getComputedStyle(palette).marginTop) || 0;
  palette.style.marginTop = `${current + (shift / (scale || 1))}px`;
}

/** Re-fit an open palette when the view moves or the window is resized. */
const refit = () => {
  const palette = canvas?.tokens?.hud?.element?.querySelector?.(".palette.status-effects.gscl.active");
  if ( palette ) requestAnimationFrame(() => fit(palette));
};
Hooks.on("canvasPan", refit);
window.addEventListener("resize", refit);
