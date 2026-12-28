/**
 * Live test of [Grainserver] Quality of Life on a private Foundry instance managed by FoundryKeeper's fk-live tool
 * (Adam-PC: ~/Documents/FoundryKeeper/live-test). Needs no LegendKeeper access.
 *
 *   node tests/live/run-live.mjs [instance=cl1]
 *
 * Creates the instance on first use (a copy of the test world, with the FoundryKeeper module removed so nothing
 * talks to LegendKeeper), links this checkout in as the grainserver-condition-labels module (and
 * ../illandril-token-hud-scale, when it's there, to check the two together), holds the instance's test lock,
 * runs the checks in a headless Chrome as GM user claude2 with real mouse clicks, then stops the server again.
 *
 * Env: FK_LIVE_HOME, FOUNDRY_USER (default claude2), HEADED=1, KEEP_UP=1 (leave the server running),
 *      SHOTS (screenshot folder, default <FK_LIVE_HOME>/condition-labels-shots).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = resolve(HERE, "../..");
const HOME = resolve(process.env.FK_LIVE_HOME ?? join(homedir(), "Documents/FoundryKeeper/live-test"));
const FK = join(HOME, "repo/tools/live/fk-live.mjs");
const NAME = process.argv[2] ?? "cl1";
const INST = join(HOME, "instances", NAME);
const SHOTS = resolve(process.env.SHOTS ?? join(HOME, "condition-labels-shots"));
const USER = process.env.FOUNDRY_USER ?? "claude2";
const MOD = "grainserver-condition-labels";
const SCALER = "illandril-token-hud-scale";
const NOTES = "grainserver-monster-notes";
const win = process.platform === "win32";

const fk = (...args) => {
  const r = spawnSync(process.execPath, [FK, ...args], { stdio: "inherit", env: process.env });
  if (r.status !== 0) throw new Error(`fk-live ${args.join(" ")} failed (${r.status})`);
};
function link(target, at) {
  try { if (lstatSync(at)) rmSync(at, { recursive: false, force: true }); } catch {}
  symlinkSync(resolve(target), at, win ? "junction" : "dir");
}

// 1. Instance: create once, swap FoundryKeeper out for this module.
if ( !existsSync(join(INST, "instance.json")) ) fk("init", NAME);
const fkLink = join(INST, "Data/modules/foundrykeeper");
try { if (lstatSync(fkLink)) rmSync(fkLink, { recursive: false, force: true }); } catch {}
link(MODULE_DIR, join(INST, "Data/modules", MOD));
const SCALER_DIR = join(HOME, SCALER);
const haveScaler = existsSync(join(SCALER_DIR, "module.json"));
if ( haveScaler ) link(SCALER_DIR, join(INST, "Data/modules", SCALER));
const NOTES_DIR = join(HOME, "monster-notes-git");
const haveNotes = existsSync(join(NOTES_DIR, "module.json"));
if ( haveNotes ) link(NOTES_DIR, join(INST, "Data/modules", NOTES));
const meta = JSON.parse(readFileSync(join(INST, "instance.json"), "utf8"));
const URL_ = `http://127.0.0.1:${meta.port}`;

// 2. Lock (same format as fk-live, so `fk-live down` and the idle timer respect it).
const lockFile = join(INST, "test.lock");
const lockText = () => `condition labels live test pid ${process.pid} ${new Date().toISOString()}\n`;
try { writeFileSync(lockFile, lockText(), { flag: "wx" }); }
catch (e) {
  if (e.code !== "EEXIST") throw e;
  const pid = Number(/pid (\d+)/.exec(readFileSync(lockFile, "utf8"))?.[1]);
  let alive = false; try { process.kill(pid, 0); alive = true; } catch {}
  if (alive) { console.error(`instance ${NAME} is in use: ${readFileSync(lockFile, "utf8")}`); process.exit(1); }
  writeFileSync(lockFile, lockText());
}
let cleaned = false;
const cleanUp = () => {
  if ( cleaned ) return; cleaned = true;
  rmSync(lockFile, { force: true });
  if ( process.env.KEEP_UP ) { console.log(`KEEP_UP set: server left running (stop with fk-live stop ${NAME})`); return; }
  try { fk("stop", NAME); } catch (e) { console.error(e.message); }
};
process.on("exit", cleanUp);
process.on("SIGINT", () => process.exit(130));

// 3. Run.
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};

let browser;
try {
  fk("start", NAME);
  mkdirSync(SHOTS, { recursive: true });
  const { chromium } = await import(pathToFileURL(join(HOME, "node_modules/playwright-core/index.mjs")).href);
  browser = await chromium.launch({ channel: "chrome", headless: !process.env.HEADED,
    args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  const deprecations = new Set();
  let phase = "login";
  page.on("pageerror", e => errors.push(`[${phase}] ${e.stack ?? e}`));
  page.on("console", m => { if ( (m.type() === "error") && /grainserver|condition-labels|gscl/i.test(m.text()) ) errors.push(m.text()); });
  // Foundry logs a use of an outdated API as a warning whose stack names the file that made the call.
  page.on("console", m => { if ( (m.type() === "warning") && /deprecat|Backwards-compatible/i.test(m.text()) && m.text().includes(`modules/${MOD}/`) ) deprecations.add(m.text().slice(0, 400)); });

  const login = async () => {
    await page.goto(`${URL_}/join`);
    // The user field is "userid" in Foundry v13 and "userId" in v14.
    await page.selectOption('select[name="userid"], select[name="userId"]', { label: USER });
    await page.click('button[name="join"]');
    await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 120000 });
  };
  await login();

  // Phase A runs without Token HUD Scaler, phase B with it (when it's available).
  const setModules = async (scaler, notes = false) => {
    const needsReload = await page.evaluate(async ({ MOD, SCALER, NOTES, scaler, notes }) => {
      const conf = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
      const want = { [MOD]: true, foundrykeeper: false, [SCALER]: scaler, [NOTES]: notes };
      if ( Object.entries(want).every(([k, v]) => !!conf[k] === v) ) return false;
      await game.settings.set("core", "moduleConfiguration", { ...conf, ...want });
      return true;
    }, { MOD, SCALER, NOTES, scaler, notes });
    if ( needsReload ) { await page.waitForTimeout(1000); await login(); }
  };
  await setModules(false);

  const versions = await page.evaluate(MOD => ({
    foundry: game.version, dnd5e: game.system.version, active: game.modules.get(MOD)?.active,
    api: !!game.modules.get(MOD)?.api, title: game.modules.get(MOD)?.title,
    modules: game.modules.filter(m => m.active).map(m => m.id)
  }), MOD);
  console.log("versions", JSON.stringify(versions));
  // Token HUD Scaler stops at Foundry v13: only run the combined checks where Foundry will load it.
  const scalerMax = haveScaler ? parseInt(JSON.parse(readFileSync(join(SCALER_DIR, "module.json"), "utf8")).compatibility?.maximum) : NaN;
  const testScaler = haveScaler && !(parseInt(versions.foundry) > scalerMax);
  const gpu = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown";
  });
  console.log("graphics", gpu);
  // Foundry's interface panels, so a new or renamed one that the module doesn't know to avoid shows up in the log.
  console.log("panels", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("#interface [id]")]
    .map(el => ({ id: el.id, r: el.getBoundingClientRect() })).filter(({ r }) => (r.width > 40) && (r.height > 20))
    .map(({ id, r }) => `${id} ${[r.left, r.top, r.width, r.height].map(Math.round).join(",")}`))));
  check("module active with API", versions.active && versions.api);
  check("title has the [Grainserver] prefix", versions.title === "[Grainserver] Quality of Life", versions.title);

  // Fixture: a scene with one goblin, viewed at 1:1 with the goblin in the middle-left of the screen.
  const fixture = async () => {
    await page.evaluate(async MOD => {
      for ( const s of game.scenes.filter(s => s.name === "Condition Labels Test") ) await s.delete();
      for ( const a of game.actors.filter(a => a.name.startsWith("CL ")) ) await a.delete();
      await game.settings.set(MOD, "enabled", true);
      await game.settings.set(MOD, "columns", 2);
      await game.settings.set(MOD, "sort", true);
      await game.settings.set(MOD, "search", true);
      const actor = await Actor.create({ name: "CL Goblin", type: "npc", img: "icons/svg/mystery-man.svg",
        system: { attributes: { hp: { value: 7, max: 7 } } }, prototypeToken: { actorLink: true, name: "CL Goblin" } });
      const scene = await Scene.create({ name: "Condition Labels Test", width: 2000, height: 1400, grid: { size: 100 } });
      const drawn = new Promise(r => Hooks.on("canvasReady", c => { if ( c.scene?.id === scene.id ) r(); }));
      await scene.activate();
      if ( canvas.scene?.id !== scene.id ) await scene.view();
      await Promise.race([drawn, new Promise(r => setTimeout(r, 15000))]);
      await canvas.scene.createEmbeddedDocuments("Token", [{ ...actor.prototypeToken.toObject(), actorId: actor.id, x: 500, y: 500 }]);
    }, MOD);
    await page.waitForFunction(() => canvas.ready && canvas.scene?.name === "Condition Labels Test" && canvas.tokens.placeables.length === 1, null, { timeout: 30000 });
    await page.evaluate(async () => {
      const t = canvas.tokens.placeables[0];
      await canvas.animatePan({ x: t.center.x + 500, y: t.center.y + 150, scale: 1, duration: 0 });
      window.cl = {
        token: () => canvas.tokens.placeables[0],
        open: async () => {
          const t = canvas.tokens.placeables[0];
          t.control({ releaseOthers: true });
          await canvas.tokens.hud.bind(t);
          await new Promise(r => setTimeout(r, 300));
          canvas.tokens.hud.togglePalette("effects", true);
          await new Promise(r => setTimeout(r, 200));
        },
        settle: () => new Promise(r => setTimeout(r, 800)),
        statuses: () => [...canvas.tokens.placeables[0].actor.statuses],
        // Foundry panels drawn over the HUD that the panel overlaps (by more than a pixel).
        covers: r => ["#sidebar", "#hotbar", "#scene-controls", "#players", "#scene-navigation"].filter(sel => {
          const el = document.querySelector(sel);
          const o = el?.getBoundingClientRect();
          if ( !o?.width || !o.height || getComputedStyle(el).visibility === "hidden" ) return false;
          const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
          const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
          return (w > 1) && (h > 1);
        }),
        // Put the token at a screen position (x, y in pixels) and open its conditions panel.
        openAt: async (x, y, scale = 1) => {
          const t = canvas.tokens.placeables[0];
          await canvas.animatePan({ x: t.center.x + ((innerWidth / 2) - x) / scale, y: t.center.y + ((innerHeight / 2) - y) / scale, scale, duration: 0 });
          await cl.open();
          await new Promise(r => setTimeout(r, 100));
          return cl.palette();
        },
        home: async () => {
          const t = canvas.tokens.placeables[0];
          await canvas.animatePan({ x: t.center.x + 500, y: t.center.y + 150, scale: 1, duration: 0 });
        },
        palette: () => {
          const p = document.querySelector("#token-hud .palette.status-effects");
          if ( !p ) return null;
          const rows = [...p.querySelectorAll(".gscl-row")];
          const r = p.getBoundingClientRect();
          const grid = p.querySelector(".gscl-list") ?? p;
          const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
          const search = p.querySelector("input.gscl-search");
          return {
            labelled: p.classList.contains("gscl"), active: p.classList.contains("active"),
            icons: p.querySelectorAll(".effect-control[data-status-id]").length,
            rows: rows.length, names: rows.map(x => x.querySelector(".gscl-name")?.textContent ?? ""),
            activeRows: rows.filter(x => x.classList.contains("active")).map(x => x.dataset.statusId),
            iconSize: Math.round(p.querySelector(".effect-control")?.getBoundingClientRect().width ?? 0),
            cols, clipped: Math.max(0, p.scrollHeight - p.clientHeight), rect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
            inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
            side: p.dataset.gsclSide ?? "",
            search: !!search, focused: !!search && (document.activeElement === search), query: search?.value ?? null,
            shown: rows.filter(x => getComputedStyle(x).display !== "none").map(x => x.dataset.statusId),
            noMatch: !!p.querySelector(".gscl-empty") && !p.querySelector(".gscl-empty").hidden
              && getComputedStyle(p.querySelector(".gscl-empty")).display !== "none",
            covers: cl.covers(r)
          };
        }
      };
    });
  };
  phase = "fixture";
  await fixture();

  phase = "labels";
  await page.evaluate(() => cl.open());
  const p1 = await page.evaluate(() => cl.palette());
  // CONFIG.statusEffects is a list in v13 and keyed by id in v14; `hud` can limit a status to some actor types.
  const expected = await page.evaluate(() => Object.values(CONFIG.statusEffects).filter(s =>
    (s.hud !== false) && (s.hud?.actorTypes?.includes(cl.token().actor.type) ?? true)).length);
  check("the conditions panel is labelled and open", p1?.labelled && p1?.active, JSON.stringify(p1?.rect));
  check("every condition icon has a row with a name", p1.rows === p1.icons && p1.rows === expected && p1.names.every(n => n.trim().length > 1),
    `${p1.rows} rows / ${p1.icons} icons / ${expected} expected`);
  check("names include Blinded, Prone and Exhaustion", ["Blinded", "Prone", "Exhaustion"].every(n => p1.names.includes(n)), p1.names.join(", "));
  const sorted = [...p1.names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true }));
  check("names are sorted A to Z", JSON.stringify(sorted) === JSON.stringify(p1.names), p1.names.slice(0, 6).join(", "));
  check("two columns by default", p1.cols === 2, `cols=${p1.cols}`);
  check("the panel fits on screen", p1.inView, JSON.stringify(p1.rect));
  check("every row shows without scrolling", p1.clipped <= 1, `hidden=${p1.clipped}px`);
  await page.screenshot({ path: join(SHOTS, "1-labelled.png") });

  phase = "click";
  const row = id => `#token-hud .palette.status-effects .gscl-row[data-status-id="${id}"]`;
  await page.click(`${row("blinded")} .gscl-name`);
  await page.evaluate(() => cl.settle());
  const afterOn = await page.evaluate(() => ({ s: cl.statuses(), p: cl.palette() }));
  check("clicking the name Blinded applies Blinded", afterOn.s.includes("blinded"), JSON.stringify(afterOn.s));
  check("the panel stays open and the Blinded row shows as active", afterOn.p?.active && afterOn.p?.labelled && afterOn.p.activeRows.includes("blinded"),
    JSON.stringify(afterOn.p?.activeRows));
  await page.screenshot({ path: join(SHOTS, "2-blinded.png") });
  await page.click(`${row("blinded")} .gscl-name`);
  await page.evaluate(() => cl.settle());
  const afterOff = await page.evaluate(() => cl.statuses());
  check("clicking it again removes Blinded", !afterOff.includes("blinded"), JSON.stringify(afterOff));

  await page.click(`${row("prone")} img.effect-control`);
  await page.evaluate(() => cl.settle());
  const iconClick = await page.evaluate(() => cl.statuses());
  check("clicking the icon itself still works (Prone)", iconClick.includes("prone"), JSON.stringify(iconClick));
  // The row's right-hand padding (not the icon, not the name) toggles it too.
  const box = await page.locator(row("prone")).boundingBox();
  await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2);
  await page.evaluate(() => cl.settle());
  const proneOff = await page.evaluate(() => cl.statuses());
  check("clicking the row's empty edge toggles it too (Prone off)", !proneOff.includes("prone"), JSON.stringify(proneOff));

  await page.click(`${row("restrained")} .gscl-name`, { button: "right" });
  await page.evaluate(() => cl.settle());
  const overlay = await page.evaluate(() => {
    const e = cl.token().actor.effects.find(e => e.statuses.has("restrained"));
    return { has: !!e, overlay: !!e?.getFlag("core", "overlay") };
  });
  check("right-clicking a name applies it as the big overlay, like the icon", overlay.has && overlay.overlay, JSON.stringify(overlay));
  await page.click(`${row("restrained")} .gscl-name`, { button: "right" });
  await page.evaluate(() => cl.settle());

  phase = "exhaustion";
  await page.click(`${row("exhaustion")} .gscl-name`);
  await page.evaluate(() => cl.settle());
  await page.click(`${row("exhaustion")} .gscl-name`);
  await page.evaluate(() => cl.settle());
  const ex2 = await page.evaluate(() => ({ level: cl.token().actor.system.attributes.exhaustion,
    label: document.querySelector('#token-hud .gscl-row[data-status-id="exhaustion"] .gscl-name')?.textContent }));
  check("two clicks on Exhaustion raise it to level 2 (dnd5e's levels still work)", ex2.level === 2, JSON.stringify(ex2));
  check("the label shows the level: Exhaustion 2", ex2.label === "Exhaustion 2", JSON.stringify(ex2));
  await page.click(`${row("exhaustion")} .gscl-name`, { button: "right" });
  await page.evaluate(() => cl.settle());
  const ex1 = await page.evaluate(() => cl.token().actor.system.attributes.exhaustion);
  check("right-clicking Exhaustion lowers it to 1", ex1 === 1, `level=${ex1}`);
  await page.screenshot({ path: join(SHOTS, "3-exhaustion.png") });
  await page.evaluate(() => cl.token().actor.update({ "system.attributes.exhaustion": 0 }));
  await page.evaluate(() => cl.settle());

  phase = "search";
  await page.evaluate(() => cl.open());
  const s0 = await page.evaluate(() => cl.palette());
  check("the panel has a search box, ready to type in when it opens", s0.search && s0.focused && s0.query === "", JSON.stringify({ search: s0.search, focused: s0.focused }));
  const pivot = () => page.evaluate(() => ({ x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y) }));
  const before = await pivot();
  await page.keyboard.type("fri", { delay: 40 });
  await page.waitForTimeout(150);
  const s1 = await page.evaluate(() => cl.palette());
  const after = await pivot();
  check("typing \"fri\" leaves only Frightened in the list", JSON.stringify(s1.shown) === JSON.stringify(["frightened"]), JSON.stringify(s1.shown));
  check("while searching the panel keeps its size and place, on screen",
    s1.active && s1.inView && (s1.rect.left === s0.rect.left) && (s1.rect.top === s0.rect.top) && (Math.abs(s1.rect.width - s0.rect.width) <= 1) && (Math.abs(s1.rect.height - s0.rect.height) <= 1),
    JSON.stringify({ before: s0.rect, after: s1.rect }));
  check("typing in the search box doesn't trigger Foundry's shortcuts (the view didn't move)", (before.x === after.x) && (before.y === after.y), JSON.stringify({ before, after }));
  await page.screenshot({ path: join(SHOTS, "3b-search.png") });
  await page.keyboard.press("Enter");
  await page.evaluate(() => cl.settle());
  const s2 = await page.evaluate(() => ({ s: cl.statuses(), p: cl.palette() }));
  check("Enter applies the first match (Frightened)", s2.s.includes("frightened"), JSON.stringify(s2.s));
  check("after applying, the panel stays open with the search kept and still ready to type",
    s2.p?.active && s2.p.query === "fri" && s2.p.focused && JSON.stringify(s2.p.shown) === JSON.stringify(["frightened"]) && s2.p.activeRows.includes("frightened"),
    JSON.stringify({ query: s2.p?.query, focused: s2.p?.focused, shown: s2.p?.shown }));
  await page.click(`${row("frightened")} .gscl-name`);
  await page.evaluate(() => cl.settle());
  const s3a = await page.evaluate(() => ({ s: cl.statuses(), p: cl.palette() }));
  check("clicking the match removes it again, and the search is still there", !s3a.s.includes("frightened") && s3a.p?.query === "fri",
    JSON.stringify({ s: s3a.s, query: s3a.p?.query }));
  await page.focus("#token-hud input.gscl-search");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const s4 = await page.evaluate(() => cl.palette());
  check("Escape clears the search and shows every condition again, panel still open", s4.active && s4.query === "" && s4.shown.length === s4.rows, `${s4.shown.length}/${s4.rows}`);
  await page.keyboard.type("zzq");
  await page.waitForTimeout(150);
  const s5 = await page.evaluate(() => cl.palette());
  check("a search with no match says so", s5.shown.length === 0 && s5.noMatch, JSON.stringify({ shown: s5.shown.length, noMatch: s5.noMatch }));
  const noMatchBefore = await page.evaluate(() => cl.statuses());
  await page.keyboard.press("Enter");
  await page.evaluate(() => cl.settle());
  const noMatchAfter = await page.evaluate(() => cl.statuses());
  check("Enter with no match does nothing", JSON.stringify(noMatchAfter) === JSON.stringify(noMatchBefore), JSON.stringify(noMatchAfter));
  await page.evaluate(async () => { const i = document.querySelector("#token-hud input.gscl-search"); i.value = ""; i.dispatchEvent(new Event("input")); });
  await page.keyboard.type("restr");
  await page.keyboard.press("Shift+Enter");
  await page.evaluate(() => cl.settle());
  const ov = await page.evaluate(() => {
    const e = cl.token().actor.effects.find(e => e.statuses.has("restrained"));
    return { has: !!e, overlay: !!e?.getFlag("core", "overlay") };
  });
  check("Shift+Enter applies the match as the big overlay, like a right-click", ov.has && ov.overlay, JSON.stringify(ov));
  await page.focus("#token-hud input.gscl-search");
  await page.keyboard.press("Shift+Enter");
  await page.evaluate(() => cl.settle());
  check("Shift+Enter again removes it", !(await page.evaluate(() => cl.statuses())).includes("restrained"));
  // The HUD redraws for other reasons too (here: hit points change): it must not take the keyboard from the chat box.
  // The chat box is a textarea in v13 and an editor in v14, where the typing happens in an editable area inside it.
  const steal = await page.evaluate(async () => {
    const box = document.querySelector("#chat-message");
    const field = box?.matches("textarea") ? box : box?.querySelector("[contenteditable='true']");
    field?.focus();
    const typing = !!field && (document.activeElement === field);
    const palette = document.querySelector("#token-hud .palette.status-effects");
    await cl.token().actor.update({ "system.attributes.hp.value": 6 });
    await canvas.tokens.hud.render();
    await new Promise(r => setTimeout(r, 800));
    const redrawn = document.querySelector("#token-hud .palette.status-effects") !== palette;
    const kept = document.activeElement === field;
    field?.blur();
    await cl.token().actor.update({ "system.attributes.hp.value": 7 });
    return { typing, redrawn, kept, open: cl.palette()?.active, focus: document.activeElement?.tagName };
  });
  check("a HUD redraw while typing in the chat box doesn't move the keyboard into the search box",
    steal.typing && steal.redrawn && steal.open && steal.kept, JSON.stringify(steal));
  // A search survives a redraw for an outside reason, however long ago it was typed.
  const kept = await page.evaluate(async () => {
    const i = document.querySelector("#token-hud input.gscl-search");
    i.focus(); i.value = "grap"; i.dispatchEvent(new Event("input"));
    await new Promise(r => setTimeout(r, 3500));
    await cl.token().actor.update({ "system.attributes.hp.value": 5 });
    await canvas.tokens.hud.render();
    await new Promise(r => setTimeout(r, 800));
    const p = cl.palette();
    await cl.token().actor.update({ "system.attributes.hp.value": 7 });
    await new Promise(r => setTimeout(r, 500));
    return { query: p?.query, shown: p?.shown };
  });
  check("a search typed a while ago survives a HUD redraw (hit points changed)", kept.query === "grap" && JSON.stringify(kept.shown) === JSON.stringify(["grappled"]), JSON.stringify(kept));
  // Close the panel and open it again straight away: a fresh, empty search.
  await page.evaluate(async () => {
    canvas.tokens.hud.togglePalette("effects", false);
    await new Promise(r => setTimeout(r, 200));
    canvas.tokens.hud.togglePalette("effects", true);
    await new Promise(r => setTimeout(r, 300));
  });
  const s6 = await page.evaluate(() => cl.palette());
  check("closing and reopening the panel at once starts with an empty search and every condition", s6.active && s6.query === "" && s6.shown.length === s6.rows && s6.focused,
    JSON.stringify({ query: s6.query, shown: s6.shown.length, focused: s6.focused }));
  // Same after the HUD itself closes (clicking away from the token) and opens again on the same token.
  const s6b = await page.evaluate(async () => {
    const i = document.querySelector("#token-hud input.gscl-search");
    i.focus(); i.value = "pois"; i.dispatchEvent(new Event("input"));
    canvas.tokens.hud.clear();
    await new Promise(r => setTimeout(r, 300));
    await cl.open();
    return cl.palette();
  });
  check("closing the HUD and opening it again starts with an empty search", s6b?.active && s6b.query === "" && s6b.shown.length === s6b.rows,
    JSON.stringify({ query: s6b?.query, shown: s6b?.shown.length }));
  await page.evaluate(async MOD => { await game.settings.set(MOD, "search", false); await cl.settle(); await cl.open(); }, MOD);
  const s7 = await page.evaluate(() => cl.palette());
  check("with Search box off there is no search box, and the names still show", s7.labelled && !s7.search && s7.rows === s7.icons, JSON.stringify({ search: s7.search, rows: s7.rows }));
  await page.evaluate(async MOD => { await game.settings.set(MOD, "search", true); await cl.settle(); await cl.open(); }, MOD);

  phase = "right-edge";
  // A token near the right edge of the screen: the panel (which opens to the right) is pulled back into view.
  const edge = await page.evaluate(async () => {
    const t = cl.token();
    await canvas.animatePan({ x: t.center.x - 650, y: t.center.y, scale: 1, duration: 0 });
    await cl.open();
    const p = cl.palette();
    await canvas.animatePan({ x: t.center.x + 500, y: t.center.y + 150, scale: 1, duration: 0 });
    await cl.open();
    return p;
  });
  check("with the token at the right edge, the panel stays on screen", edge?.labelled && edge.inView, JSON.stringify(edge?.rect));

  phase = "panels";
  // Foundry's own panels sit on top of the HUD: the panel must stay clear of them, opening to the left of the token
  // when the right is taken.
  const sb = await page.evaluate(async () => {
    ui.sidebar.expand();
    await new Promise(r => setTimeout(r, 600));
    const left = document.querySelector("#sidebar").getBoundingClientRect().left;
    // Close enough that the open sidebar is in the way, far enough that the collapsed one isn't (v14 opens the panel
    // 15px further from the token than v13).
    const p = await cl.openAt(left - 150, innerHeight / 2 - 100);
    return { p, sidebarLeft: Math.round(left) };
  });
  check("token beside the open chat sidebar: the panel opens on the left, clear of the sidebar",
    sb.p?.labelled && sb.p.side === "left" && !sb.p.covers.length && sb.p.inView, JSON.stringify(sb));
  await page.screenshot({ path: join(SHOTS, "2b-beside-sidebar.png") });
  const collapsed = await page.evaluate(async () => {
    ui.sidebar.collapse();
    await new Promise(r => setTimeout(r, 900));
    return cl.palette();
  });
  check("collapsing the sidebar while it's open moves the panel back to the right",
    collapsed?.active && collapsed.side === "right" && !collapsed.covers.length && collapsed.inView, JSON.stringify(collapsed));
  const hb = await page.evaluate(async () => {
    const bar = document.querySelector("#hotbar").getBoundingClientRect();
    return { p: await cl.openAt(bar.left + 150, bar.top - 40), bar: { left: Math.round(bar.left), top: Math.round(bar.top) } };
  });
  check("token just above the macro bar: the panel stays clear of it", hb.p?.labelled && !hb.p.covers.length && hb.p.inView, JSON.stringify(hb));
  await page.screenshot({ path: join(SHOTS, "2c-above-macro-bar.png") });
  const tl = await page.evaluate(async () => { const p = await cl.openAt(140, 120); await cl.home(); return p; });
  check("token in the top-left corner: the panel stays clear of the scene controls and scene list", tl?.labelled && !tl.covers.length && tl.inView, JSON.stringify(tl));

  phase = "ui-scale";
  // Interface scaled up to 125% (Configure Settings > User Interface), with the chat sidebar open.
  const scaled = await page.evaluate(async () => {
    const before = foundry.utils.deepClone(game.settings.get("core", "uiConfig"));
    await game.settings.set("core", "uiConfig", { ...before, uiScale: 1.25 });
    ui.sidebar.expand();
    await new Promise(r => setTimeout(r, 800));
    const left = document.querySelector("#sidebar").getBoundingClientRect().left;
    const out = { nearSidebar: await cl.openAt(left - 120, innerHeight / 2 - 100) };
    const bar = document.querySelector("#hotbar").getBoundingClientRect();
    out.nearBar = await cl.openAt(bar.left + 150, bar.top - 40);
    out.bottomRight = await cl.openAt(left - 60, innerHeight - 60);
    await game.settings.set("core", "uiConfig", before);
    ui.sidebar.collapse();
    await new Promise(r => setTimeout(r, 600));
    await cl.home();
    return out;
  });
  check("at 125% interface scale beside the sidebar: clear of it and on screen",
    scaled.nearSidebar?.labelled && !scaled.nearSidebar.covers.length && scaled.nearSidebar.inView, JSON.stringify(scaled.nearSidebar));
  check("at 125% interface scale above the macro bar: clear of it and on screen",
    scaled.nearBar?.labelled && !scaled.nearBar.covers.length && scaled.nearBar.inView, JSON.stringify(scaled.nearBar));
  check("at 125% interface scale in the bottom-right corner: clear of the panels and on screen",
    scaled.bottomRight?.labelled && !scaled.bottomRight.covers.length && scaled.bottomRight.inView, JSON.stringify(scaled.bottomRight));

  phase = "settings";
  const s3 = await page.evaluate(async MOD => {
    await game.settings.set(MOD, "columns", 3);
    await cl.settle(); await cl.open();
    const p = cl.palette();
    await game.settings.set(MOD, "sort", false);
    await cl.settle(); await cl.open();
    const unsorted = cl.palette().names;
    const rowOrder = [...document.querySelectorAll("#token-hud .gscl-row")].map(r => r.dataset.statusId);
    // The order to keep is the one Foundry's own icon grid shows: read it off the screen with the names turned off.
    await game.settings.set(MOD, "enabled", false);
    await cl.settle(); await cl.open();
    const systemOrder = [...document.querySelectorAll("#token-hud .palette.status-effects .effect-control[data-status-id]")]
      .map(el => ({ id: el.dataset.statusId, r: el.getBoundingClientRect() }))
      .sort((a, b) => (Math.round(a.r.top - b.r.top) || (a.r.left - b.r.left))).map(e => e.id);
    await game.settings.set(MOD, "enabled", true);
    return { cols: p.cols, inView: p.inView, rect: p.rect, same: (rowOrder.length > 0) && (JSON.stringify(systemOrder) === JSON.stringify(rowOrder)), unsorted: unsorted.slice(0, 4) };
  }, MOD);
  check("Columns = 3 shows three columns", s3.cols === 3 && s3.inView, JSON.stringify(s3));
  await page.screenshot({ path: join(SHOTS, "4-three-columns.png") });
  check("with Sort A to Z off, the system's own order is kept", s3.same, JSON.stringify(s3.unsorted));
  const off = await page.evaluate(async MOD => {
    await game.settings.set(MOD, "enabled", false);
    await cl.settle(); await cl.open();
    const p = cl.palette();
    await game.settings.set(MOD, "enabled", true);
    await game.settings.set(MOD, "sort", true);
    await game.settings.set(MOD, "columns", 2);
    return { labelled: p.labelled, rows: p.rows, icons: p.icons };
  }, MOD);
  check("with Show condition names off, the panel is the plain icon grid", !off.labelled && off.rows === 0 && off.icons > 0, JSON.stringify(off));

  if ( testScaler ) {
    phase = "scaler";
    await setModules(true);
    const scalerOn = await page.evaluate(S => game.modules.get(S)?.active, SCALER);
    check("Token HUD Scaler is active for the combined check", !!scalerOn);
    await fixture();
    await page.evaluate(() => cl.open());
    const ps = await page.evaluate(() => ({ p: cl.palette(), body: document.body.className }));
    check("with Token HUD Scaler: the panel is still labelled and fits on screen", ps.p?.labelled && ps.p.rows === ps.p.icons && ps.p.inView,
      JSON.stringify({ rect: ps.p?.rect, cols: ps.p?.cols }));
    check("with Token HUD Scaler: its bigger icons are kept", ps.p.iconSize >= 30, `icon=${ps.p.iconSize}px, body=${ps.body}`);
    await page.screenshot({ path: join(SHOTS, "5-with-scaler.png") });
    await page.click(`${row("poisoned")} .gscl-name`);
    await page.evaluate(() => cl.settle());
    const pz = await page.evaluate(() => cl.statuses());
    check("with Token HUD Scaler: clicking a name applies it (Poisoned)", pz.includes("poisoned"), JSON.stringify(pz));
    // Zoomed out, the scaler keeps the HUD at a fixed size; the panel should still be usable.
    await page.evaluate(async () => { const t = cl.token(); await canvas.animatePan({ x: t.center.x + 900, y: t.center.y + 300, scale: 0.4, duration: 0 }); });
    await page.evaluate(() => cl.open());
    const pzoom = await page.evaluate(() => cl.palette());
    check("with Token HUD Scaler, zoomed out: the labelled panel is readable and on screen", pzoom?.labelled && pzoom.inView && pzoom.iconSize >= 30,
      JSON.stringify({ rect: pzoom?.rect, icon: pzoom?.iconSize }));
    await page.screenshot({ path: join(SHOTS, "6-scaler-zoomed-out.png") });
    // A short window (a 1366x768 laptop height; Foundry warns below 768): the panel adds columns rather than running off the screen.
    await page.setViewportSize({ width: 1600, height: 768 });
    await page.waitForTimeout(500);
    await page.evaluate(() => cl.open());
    const pshort = await page.evaluate(() => cl.palette());
    check("with Token HUD Scaler in a short window: the panel adds columns and stays on screen", pshort?.labelled && pshort.inView && pshort.cols > 2,
      JSON.stringify({ rect: pshort?.rect, cols: pshort?.cols }));
    await page.screenshot({ path: join(SHOTS, "7-scaler-short-window.png") });
    await page.click(`${row("blinded")} .gscl-name`);
    await page.evaluate(() => cl.settle());
    const bs = await page.evaluate(() => ({ s: cl.statuses(), p: cl.palette() }));
    check("in the short window the top row is clickable and the panel stays on screen after re-render", bs.s.includes("blinded") && bs.p?.inView,
      JSON.stringify({ s: bs.s, rect: bs.p?.rect }));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(500);
    const ss = await page.evaluate(async () => {
      ui.sidebar.expand();
      await new Promise(r => setTimeout(r, 600));
      const left = document.querySelector("#sidebar").getBoundingClientRect().left;
      const out = { nearSidebar: await cl.openAt(left - 120, innerHeight / 2 - 100) };
      const bar = document.querySelector("#hotbar").getBoundingClientRect();
      out.nearBar = await cl.openAt(bar.left + 150, bar.top - 40);
      ui.sidebar.collapse();
      await new Promise(r => setTimeout(r, 600));
      return out;
    });
    check("with Token HUD Scaler beside the sidebar: clear of it and on screen",
      ss.nearSidebar?.labelled && !ss.nearSidebar.covers.length && ss.nearSidebar.inView, JSON.stringify(ss.nearSidebar));
    check("with Token HUD Scaler above the macro bar: clear of it and on screen",
      ss.nearBar?.labelled && !ss.nearBar.covers.length && ss.nearBar.inView, JSON.stringify(ss.nearBar));
    await page.screenshot({ path: join(SHOTS, "8-scaler-beside-sidebar.png") });
    await setModules(false);
  } else console.log(`SKIP  Token HUD Scaler checks (${haveScaler ? "it doesn't support this Foundry version" : `no ${SCALER} folder in the live-test folder`})`);

  if ( parseInt(versions.foundry) >= 14 ) await detachChecks();
  else {
    const v13 = await page.evaluate(async MOD => {
      const sheet = game.actors.getName("CL Goblin").sheet;
      await sheet.render({ force: true });
      const out = { setting: game.settings.settings.has(`${MOD}.detachButton`), buttons: document.querySelectorAll(".gsql-detach").length };
      await sheet.close();
      return out;
    }, MOD);
    check("on Foundry v13 there is no detach button and no setting for it", !v13.setting && !v13.buttons, JSON.stringify(v13));
  }

  /** The detach button (Foundry v14), with real clicks and real browser windows. */
  async function detachChecks() {
    phase = "detach";
    await setModules(false, haveNotes);
    await fixture();
    const wait = (ms = 800) => page.waitForTimeout(ms);
    const names = await page.evaluate(async () => {
      const goblin = game.actors.getName("CL Goblin");
      await goblin.createEmbeddedDocuments("Item", [{ name: "CL Sword", type: "weapon", img: "icons/svg/sword.svg" }]);
      await Actor.create({ name: "CL Hero", type: "character", img: "icons/svg/mystery-man.svg", system: { abilities: { str: { value: 14 } } } });
      for ( const j of game.journal.filter(j => j.name.startsWith("CL ")) ) await j.delete();
      await JournalEntry.create({ name: "CL Journal", pages: [{ name: "CL Page", type: "text", text: { content: "<p>Hello</p>" } }] });
      window.ql = {
        sheets: { hero: () => game.actors.getName("CL Hero").sheet, goblin: () => game.actors.getName("CL Goblin").sheet,
          sword: () => game.actors.getName("CL Goblin").items.getName("CL Sword").sheet, journal: () => game.journal.getName("CL Journal").sheet },
        look: name => {
          const app = ql.sheets[name]();
          const header = app.element?.querySelector(":scope > .window-header");
          const b = header?.querySelectorAll(":scope > .gsql-detach") ?? [];
          const box = e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
          const shown = [...header?.querySelectorAll(":scope > button") ?? []].filter(e => e.getBoundingClientRect().width > 0);
          return { count: b.length, action: b[0]?.dataset.action, label: b[0]?.getAttribute("aria-label"), visible: !!b[0] && b[0].getBoundingClientRect().width > 0,
            next: b[0]?.nextElementSibling?.dataset.action, order: shown.map(e => e.dataset.action || e.className), boxes: shown.map(box),
            overlap: shown.some((e, i) => i && box(e).l < box(shown[i - 1]).r - 1), inHeader: shown.every(e => box(e).r <= box(header).r + 1),
            out: app.element?.ownerDocument !== document, minimized: app.minimized, x: (header?.querySelector('[data-action="close"]')?.getBoundingClientRect().width ?? 0) > 0 };
        }
      };
      return Object.keys(ql.sheets);
    });
    const look = name => page.evaluate(n => ql.look(n), name);
    const selector = name => page.evaluate(n => `[id="${ql.sheets[n]().element.id}"] > .window-header > .gsql-detach`, name);
    const openSheet = async name => { await page.evaluate(n => ql.sheets[n]().render({ force: true }), name); await wait(); };
    const closeSheet = async name => { await page.evaluate(n => ql.sheets[n]().close(), name); await wait(); };

    for ( const name of names ) {
      await openSheet(name);
      const s = await look(name);
      check(`${name}: one detach button beside the menu, clear of the other title bar buttons`,
        s.count === 1 && s.visible && s.action === "detach" && s.label === "Detach Window" && s.next === "toggleControls" && !s.overlap && s.inHeader, JSON.stringify(s));
      await page.screenshot({ path: join(SHOTS, `9-detach-${name}.png`) });
      const [pop] = await Promise.all([page.waitForEvent("popup", { timeout: 15000 }), page.click(await selector(name))]);
      await wait(1500);
      const o = await look(name);
      check(`${name}: one click opens it in its own window, where the button re-attaches`, o.out && o.count === 1 && o.visible && o.action === "attach" && o.label === "Re-attach Window", JSON.stringify(o));
      await pop.screenshot({ path: join(SHOTS, `10-detached-${name}.png`) });
      if ( name === "hero" ) {
        const icon = await pop.evaluate(() => { const b = document.querySelector(".gsql-detach"); return { font: getComputedStyle(b, "::before").fontFamily, content: getComputedStyle(b, "::before").content }; });
        check("the button's icon is drawn in the separate window", /Awesome/i.test(icon.font) && icon.content !== "none", JSON.stringify(icon));
        await pop.hover('.window-header [data-action="toggleControls"]');
        await wait();
        check("in its own window the sheet has no X of its own, as Foundry intends", !(await look("hero")).x);
        await page.evaluate(() => ql.sheets.hero().render());
        await wait();
        check("a redraw of the sheet while detached keeps one button", (await look("hero")).count === 1);
      }
      const gone = pop.waitForEvent("close", { timeout: 15000 }).then(() => true, () => false);
      await pop.click(await selector(name));
      const closed = await gone;
      await wait();
      const b = await look(name);
      check(`${name}: a click there brings it back and closes the extra window`, closed && !b.out && b.count === 1 && b.action === "detach", JSON.stringify({ closed, ...b }));
      await closeSheet(name);
    }

    await openSheet("hero");
    const ids = await page.evaluate(() => { const h = ql.sheets.hero(); return { id: h.element.id, book: !!h.element.querySelector(".gsmn-button") }; });
    if ( haveNotes ) check("Monster Notes' book is in the same title bar", ids.book, JSON.stringify(await look("hero")));
    else console.log("SKIP  Monster Notes check (no monster-notes-git folder)");
    // Foundry's own menu entry still works, and the button follows it.
    const [pop2] = await Promise.all([page.waitForEvent("popup"), page.evaluate(() => { ql.sheets.hero().detachWindow(); })]);
    await wait(1500);
    const viaMenu = await look("hero");
    await page.evaluate(() => ql.sheets.hero().attachWindow());
    await wait(1500);
    const back = await look("hero");
    check("moving a window out and back without the button keeps the button right", viaMenu.action === "attach" && back.action === "detach" && pop2.isClosed(), JSON.stringify([viaMenu.action, back.action]));

    // A window opened from a detached one lands in the same browser window and can still get its own.
    const [host] = await Promise.all([page.waitForEvent("popup"), page.click(await selector("hero"))]);
    await wait(1500);
    const child = await page.evaluate(async () => {
      class CLChild extends foundry.applications.api.ApplicationV2 { async _renderHTML() { return ""; } _replaceHTML() {} }
      const app = new CLChild({ id: "cl-child", window: { title: "CL Child" } });
      await ql.sheets.hero().renderChild(app);
      await new Promise(r => setTimeout(r, 1000));
      const b = app.element.querySelector(".gsql-detach");
      const out = { hosted: app.element.ownerDocument === ql.sheets.hero().element.ownerDocument, action: b?.dataset.action, canDetach: app._canDetach() };
      await app.close();
      return out;
    });
    check("a window opened inside a detached sheet offers to detach, like its menu", child.hosted && child.canDetach && child.action === "detach", JSON.stringify(child));
    await page.evaluate(() => ql.sheets.hero().attachWindow());
    await wait(1500);
    check("the sheet's browser window closed again", host.isClosed());

    // Minimised: Foundry hides everything but the X.
    await page.evaluate(() => ql.sheets.hero().minimize());
    await wait();
    const mini = await look("hero");
    await page.evaluate(() => ql.sheets.hero().maximize());
    await wait();
    const maxi = await look("hero");
    check("the button hides on a minimised sheet and returns", mini.minimized && !mini.visible && maxi.visible, JSON.stringify([mini.order, maxi.order]));

    // The setting, on open windows.
    const off = await page.evaluate(async MOD => {
      await game.settings.set(MOD, "detachButton", false);
      const open = ql.look("hero").count;
      await ql.sheets.hero().close(); await ql.sheets.hero().render({ force: true });
      const opened = ql.look("hero").count;
      await game.settings.set(MOD, "detachButton", true);
      return { open, opened, on: ql.look("hero").count };
    }, MOD);
    check("turning the setting off removes the button at once, and turning it on brings it back", off.open === 0 && off.opened === 0 && off.on === 1, JSON.stringify(off));

    const dialog = await page.evaluate(async () => {
      const d = new foundry.applications.api.DialogV2({ window: { title: "CL Dialog" }, content: "?", buttons: [{ action: "ok", label: "OK", default: true }] });
      await d.render({ force: true });
      const n = d.element.querySelectorAll(".gsql-detach").length;
      await d.close();
      return n;
    });
    check("a yes/no style dialog gets no button", dialog === 0, `${dialog}`);

    // A blocked pop-up: Foundry says so, and the sheet stays usable where it is.
    phase = "blocked";
    const kept = errors.length;
    await page.evaluate(() => { window.realOpen = window.open; window.open = () => null; });
    await page.click(await selector("hero"));
    await wait(1500);
    const blocked = await page.evaluate(() => { window.open = window.realOpen; return { ...ql.look("hero"), warned: [...document.querySelectorAll("#notifications .notification")].map(n => n.textContent.trim()).join(" | ") }; });
    // Foundry reports the refusal as an uncaught error of its own.
    const own = errors.splice(kept).filter(e => /condition-labels/.test(e));
    errors.push(...own);
    check("with pop-ups blocked the sheet stays put, Foundry says why, and the button is unchanged", !blocked.out && blocked.action === "detach" && /popup|pop-up/i.test(blocked.warned) && !own.length, JSON.stringify(blocked));
    // Foundry leaves the X hidden; it is back by the time the pointer has moved along the title bar.
    const sweep = async () => {
      await page.mouse.move(5, 500);
      await page.hover(await selector("hero"));
      await wait(2200);
      return look("hero");
    };
    const mended = await sweep();
    check("after a blocked pop-up the sheet gets its X back", mended.x && mended.count === 1, JSON.stringify({ before: blocked.order, after: mended.order }));
    const kept2 = errors.length;
    await page.mouse.move(5, 500);
    await page.evaluate(async () => { window.open = () => null; await ql.sheets.hero().detachWindow().catch(() => {}); });
    await wait(1500);
    const missing = await page.evaluate(() => { window.open = window.realOpen; return ql.look("hero"); });
    errors.push(...errors.splice(kept2).filter(e => /condition-labels/.test(e)));
    const mended2 = await sweep();
    check("the same when the window was sent out without the button", !missing.x && mended2.x, JSON.stringify([missing.order, mended2.order]));
    await page.evaluate(() => {
      const header = ql.sheets.hero().element.querySelector(".window-header");
      window.race = { hidden: false };
      const nudge = () => {
        header.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
        const x = header.querySelector('[data-action="close"]');
        if ( header.ownerDocument === document && !x.getBoundingClientRect().width ) window.race.hidden = true;
      };
      new MutationObserver(nudge).observe(header, { attributes: true, subtree: true });
    });
    const [again] = await Promise.all([page.waitForEvent("popup"), page.click(await selector("hero"))]);
    await wait(2500);
    const out = await look("hero");
    await page.evaluate(() => ql.sheets.hero().attachWindow());
    await wait(1500);
    const home = await look("hero");
    const raced = await page.evaluate(() => window.race.hidden);
    check("once pop-ups are allowed the button works again", out.out && home.x && again.isClosed(), JSON.stringify([out.action, home.order]));
    check("moving the pointer while the window is on its way out doesn't give it a second X", !out.x, JSON.stringify({ raced, x: out.x }));
    await closeSheet("hero");
    await page.evaluate(async () => { for ( const j of game.journal.filter(j => j.name.startsWith("CL ")) ) await j.delete(); });
    await setModules(false);
  }

  check("no deprecated Foundry API used by the module", deprecations.size === 0, [...deprecations].join("\n"));
  check("no page errors", errors.length === 0, errors.join("\n"));

  await page.evaluate(async () => {
    for ( const s of game.scenes.filter(s => s.name === "Condition Labels Test") ) await s.delete();
    for ( const a of game.actors.filter(a => a.name.startsWith("CL ")) ) await a.delete();
  });
  await page.evaluate(() => game.logOut()).catch(() => {});
} catch (e) {
  console.error(e);
  check("run completed", false, e.message);
} finally {
  await browser?.close();
}

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${SHOTS}`);
process.exitCode = failed.length ? 1 : 0;
