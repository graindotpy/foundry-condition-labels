# [Grainserver] Condition Labels

A Foundry VTT module (v13 and v14) that shows each status effect's name next to its icon in the Token HUD's
"Assign Status Effects" palette, as a sortable, multi-column list. The GM-facing guide is [GUIDE.md](GUIDE.md).

## Install

Manifest URL:

```
https://github.com/graindotpy/foundry-condition-labels/releases/latest/download/module.json
```

Foundry v13 and v14, from the same release. Works with any game system; tested on 14.371 with dnd5e 6.1.2 and on
13.351 with dnd5e 5.3.3, including dnd5e's exhaustion levels, and on v13 alongside Illandril's Token HUD Scaler 4.0.0
(which has no v14 version).

## How it works

On `renderTokenHUD` it wraps each core `img.effect-control` in a `.gscl-row` with a `.gscl-name` label. The icons
keep their classes, `data-action="effect"` and `data-status-id`, so core's toggle handler, dnd5e's
`onClickTokenHUD` (exhaustion, concentration) and other modules' CSS still see them. A click or right-click
anywhere else on a row is re-dispatched to the icon (`click`, plus `contextmenu` for v13 and `auxclick` for v14, which
each version uses for right-clicks). Nothing is stored on documents.

The rows sit in a `.gscl-list` grid under an `input.gscl-search`. Typing hides rows whose label doesn't contain every
word typed (`matchesQuery()`, case and accent blind); Enter clicks the first visible icon, Shift+Enter sends it a
right-click, Escape clears. Key events stop at the input so Foundry's keybindings don't fire. `fit()` measures the
palette with every row shown and then pins `min-width`/`min-height`, so filtering never moves or shrinks it. The HUD
re-renders after each toggle; a redraw for the same token keeps the query until the palette or the HUD
closes, and the box takes focus only when nothing outside the HUD has it.

`CONFIG.statusEffects` is a list in v13 and an object keyed by status id in v14; `findStatus()` (`scripts/labels.mjs`)
reads both. v14 also caps the palette at 8 rows with a scrollbar; the stylesheet lifts that cap for the labelled list.

Placement: two animation frames after the palette opens (and on `canvasPan`, window resize, `collapseSidebar`,
`changeSidebarTab` and `renderHotbar`), `fit()` adds columns if the palette is taller than the window, then
`placeFor()` measures the visible `#sidebar`, `#hotbar`, `#scene-controls`, `#players`, `#scene-navigation` and
`#camera-views` (these sit above `#hud`) and picks a spot with `choosePlacement()` (`scripts/placement.mjs`): core's
spot right of the token or its mirror left of it, slid as little as needed to stay in the window and off those
panels; covering the token's own HUD columns costs less than covering a panel. The move is applied with the CSS
`translate` property and the chosen side is in `data-gscl-side`.

Client settings: `enabled` (true), `search` (true), `columns` (1-4, default 2), `sort` (true). API: `game.modules.get("grainserver-condition-labels").api.decorate(app, html)`.

## Development

- `npm test` runs the unit tests (`tests/*.test.mjs`, pure helpers in `scripts/labels.mjs` and `scripts/placement.mjs`).
- `node tests/live/run-live.mjs [instance]` runs the live test on a private Foundry instance with FoundryKeeper's
  `fk-live` tool (Adam-PC). It links `../illandril-token-hud-scale` in when that folder exists and repeats the key
  checks with it active. Screenshots go to `condition-labels-shots`.

## Releases

Every merge to `main` publishes a GitHub release (`.github/workflows/release.yml`): version = MAJOR.MINOR from
`module.json` plus the workflow run number, and the zip + `module.json` are attached so the manifest URL above
always points at the latest build.
