# [Grainserver] Condition Labels

A Foundry VTT v13 module that shows each status effect's name next to its icon in the Token HUD's
"Assign Status Effects" palette, as a sortable, multi-column list. The GM-facing guide is [GUIDE.md](GUIDE.md).

## Install

Manifest URL:

```
https://github.com/graindotpy/foundry-condition-labels/releases/latest/download/module.json
```

Foundry v13 (verified 13.351). Works with any game system; tested with dnd5e 5.3.3, including its exhaustion
levels and concentration handling, and alongside Illandril's Token HUD Scaler 4.0.0.

## How it works

On `renderTokenHUD` it wraps each core `img.effect-control` in a `.gscl-row` with a `.gscl-name` label. The icons
keep their classes, `data-action="effect"` and `data-status-id`, so core's toggle handler, dnd5e's
`onClickTokenHUD` (exhaustion, concentration) and other modules' CSS still see them. A click or right-click
anywhere else on a row is re-dispatched to the icon. Nothing is stored on documents.

Client settings: `enabled` (true), `columns` (1-4, default 2), `sort` (true). API: `game.modules.get("grainserver-condition-labels").api.decorate(app, html)`.

## Development

- `npm test` runs the unit tests (`tests/*.test.mjs`, pure helpers in `scripts/labels.mjs`).
- `node tests/live/run-live.mjs [instance]` runs the live test on a private Foundry instance with FoundryKeeper's
  `fk-live` tool (Adam-PC). It links `../illandril-token-hud-scale` in when that folder exists and repeats the key
  checks with it active. Screenshots go to `condition-labels-shots`.

## Releases

Every merge to `main` publishes a GitHub release (`.github/workflows/release.yml`): version = MAJOR.MINOR from
`module.json` plus the workflow run number, and the zip + `module.json` are attached so the manifest URL above
always points at the latest build.
