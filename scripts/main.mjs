/**
 * [Grainserver] Quality of Life (until 0.4 "Condition Labels"; the id and file names keep the old name)
 * - Shows each status effect's name next to its icon in the Token HUD's "Assign Status Effects" palette (this file).
 * - Adds a button to window title bars that moves the window to its own browser window (detach.mjs, Foundry v14).
 *
 * The core icons stay in the DOM untouched (same classes, data-action and data-status-id), so core's toggle,
 * dnd5e's exhaustion and concentration handling and other modules' styling keep working. Each icon is wrapped in
 * a row with its name; a click or right-click anywhere on the row is passed on to the icon. A search box above the
 * list hides the conditions whose names don't match what is typed.
 */
import { canDetachWindows, decorateAll, decorateWindow } from "./detach.mjs";
import { findStatus, gridShape, labelFor, matchesQuery, orderEntries } from "./labels.mjs";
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
  game.settings.register(MOD, "search", {
    name: "GSCL.Settings.Search.Name", hint: "GSCL.Settings.Search.Hint",
    scope: "client", config: true, type: Boolean, default: true, onChange: rerender
  });
  game.settings.register(MOD, "sort", {
    name: "GSCL.Settings.Sort.Name", hint: "GSCL.Settings.Sort.Hint",
    scope: "client", config: true, type: Boolean, default: true, onChange: rerender
  });
  // Foundry v13 can't move windows out, so there is nothing to turn on or off.
  if ( canDetachWindows() ) {
    game.settings.register(MOD, "detachButton", {
      name: "GSCL.Settings.Detach.Name", hint: "GSCL.Settings.Detach.Hint",
      scope: "client", config: true, type: Boolean, default: true, onChange: decorateAll
    });
    Hooks.on("renderApplicationV2", app => {
      try {
        decorateWindow(app, game.settings.get(MOD, "detachButton"));
      } catch(err) {
        console.error(`${MOD} | could not add the detach button`, err);
      }
    });
  }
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

  const list = document.createElement("div");
  list.className = "gscl-list";
  for ( const { img, id, label } of ordered ) {
    const row = document.createElement("div");
    row.className = "gscl-row";
    row.dataset.statusId = id;
    row.dataset.gsclLabel = label;
    row.classList.toggle("active", img.classList.contains("active"));
    row.classList.toggle("overlay", img.classList.contains("overlay"));
    const name = document.createElement("span");
    name.className = "gscl-name";
    name.textContent = label;
    row.append(img, name);
    // Foundry takes a right-click from "contextmenu" in v13 and from "auxclick" in v14, never both.
    for ( const type of ["click", "contextmenu", "auxclick"] ) row.addEventListener(type, ev => forward(ev, img));
    list.append(row);
  }
  const tokenId = app?.object?.id ?? app?.object?.document?.id ?? null;
  const search = game.settings.get(MOD, "search") ? searchBox(palette, list, tokenId) : null;
  palette.append(list);

  const { columns, rows } = gridShape(ordered.length, game.settings.get(MOD, "columns"));
  palette.style.setProperty("--gscl-columns", String(columns));
  palette.style.setProperty("--gscl-rows", String(rows));
  palette.classList.add("gscl");
  palette.dataset.gsclColumns = String(columns);
  palette.dataset.gsclCount = String(ordered.length);
  // Fit only once the panel is open and the HUD has been placed next to the token (after this render).
  let wasOpen = false;
  const fitWhenOpen = () => {
    const open = palette.classList.contains("active");
    if ( open && !wasOpen ) {
      search?.opened();
      afterLayout(() => fit(palette));
    }
    else if ( !open && wasOpen ) search?.closed();
    wasOpen = open;
  };
  fitWhenOpen();
  new MutationObserver(fitWhenOpen).observe(palette, { attributes: true, attributeFilter: ["class"] });
  return true;
}

/**
 * What is typed in the search box, so it survives the HUD drawing itself again while the panel is open (it does after
 * every condition toggled, and when the token or actor changes). Forgotten when the panel or the HUD closes, so
 * opening it again starts with an empty box.
 */
let lastSearch = { tokenId: null, query: "" };
const forgetSearch = () => { lastSearch = { tokenId: null, query: "" }; };
Hooks.on("closeTokenHUD", forgetSearch);

/**
 * Add the search box above the list.
 * @param {HTMLElement} palette
 * @param {HTMLElement} list     The rows.
 * @param {string|null} tokenId  The token the HUD is for.
 * @returns {{opened: Function, closed: Function}}  Called when the panel opens and closes.
 */
function searchBox(palette, list, tokenId) {
  const input = document.createElement("input");
  input.type = "search";
  input.className = "gscl-search";
  input.placeholder = game.i18n.localize("GSCL.Search.Placeholder");
  input.setAttribute("aria-label", input.placeholder);
  input.autocomplete = "off";
  input.spellcheck = false;
  const empty = document.createElement("div");
  empty.className = "gscl-empty";
  empty.textContent = game.i18n.localize("GSCL.Search.NoMatch");
  empty.hidden = true;
  palette.append(input, empty);
  palette.classList.add("gscl-searchable");

  const rows = () => [...list.querySelectorAll(":scope > .gscl-row")];
  const apply = () => {
    const query = input.value;
    let shown = 0;
    for ( const row of rows() ) {
      const match = matchesQuery(row.dataset.gsclLabel ?? "", query);
      row.classList.toggle("gscl-hidden", !match);
      if ( match ) shown += 1;
    }
    empty.hidden = shown > 0;
    palette.classList.toggle("gscl-filtered", !!query.trim());
  };
  const remember = () => { lastSearch = { tokenId, query: input.value }; };
  const firstMatch = () => rows().find(r => !r.classList.contains("gscl-hidden"));

  input.addEventListener("input", () => { apply(); remember(); });
  input.addEventListener("keydown", event => {
    // Typing here must not reach Foundry's shortcuts (moving the view, deleting the token...).
    if ( event.key === "Escape" ) {
      if ( !input.value ) { input.blur(); return; }
      input.value = "";
      apply();
      remember();
    }
    else if ( event.key === "Enter" ) {
      event.preventDefault();
      remember();
      // Apply (or remove) the first condition still listed; Shift+Enter is the right-click (the big overlay).
      const img = firstMatch()?.querySelector(".effect-control");
      if ( img ) {
        // Foundry takes a right-click from "contextmenu" in v13 and from "auxclick" in v14: send both, like the rows.
        const clicks = event.shiftKey ? [["contextmenu", 2], ["auxclick", 2]] : [["click", 0]];
        for ( const [type, button] of clicks ) {
          img.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, button }));
        }
      }
    }
    event.stopPropagation();
  });
  input.addEventListener("keyup", event => { if ( event.key !== "Escape" ) event.stopPropagation(); });
  input.addEventListener("keypress", event => event.stopPropagation());

  // Take the keyboard only when nobody else has it: the HUD also redraws for reasons of its own (someone else moves the
  // token, hit points change), and must not pull focus out of the chat box or a sheet the user is typing in.
  const focus = () => afterLayout(() => {
    if ( !input.isConnected || !palette.classList.contains("active") ) return;
    const ae = document.activeElement;
    if ( !ae || (ae === document.body) || ae.closest?.("#token-hud") ) input.focus({ preventScroll: true });
  });
  return {
    opened() {
      // Same token, drawn again while open (a condition was toggled): keep the search. A fresh open starts empty.
      input.value = (lastSearch.tokenId === tokenId) ? lastSearch.query : "";
      apply();
      focus();
    },
    closed() {
      // A palette replaced by a redraw is detached, not closed: only a live one closing ends the search.
      if ( palette.isConnected ) forgetSearch();
      input.value = "";
      apply();
      if ( document.activeElement === input ) input.blur();
    }
  };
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
  // Measure with every condition shown, then hold that size, so a search doesn't shrink or move the panel.
  palette.classList.add("gscl-measuring");
  try {
    placeAll(palette);
  } finally {
    palette.style.minWidth = `${palette.offsetWidth}px`;
    palette.style.minHeight = `${palette.offsetHeight}px`;
    palette.classList.remove("gscl-measuring");
  }
}

function placeAll(palette) {
  for ( const prop of ["translate", "max-height", "overflow-y", "min-width", "min-height"] ) palette.style.removeProperty(prop);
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
