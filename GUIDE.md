---
category: Around the table
audience: GM and players
---

# Quality of Life

Small improvements to Foundry's own screens: condition names and a search box when you right-click a token, and a one-click button that moves a window to another monitor.

This module used to be called Condition Labels.

## What it's for

**Named conditions.** Foundry's conditions panel (right-click a token, then the conditions button) is a grid of small pictures. Unless you've memorised them, it's hard to tell Charmed from Frightened or Restrained from Grappled without hovering over each one. With this module each icon has its name written beside it, in a tidy list sorted A to Z, and a search box at the top finds the one you want in a couple of key presses.

**Detach button.** Foundry v14 can move a sheet, journal or other window out into its own browser window, but hides the option in the window's ⋮ menu among everything else. This module puts it in the title bar, one click away.

## When to use it

Turn it on in any world, on Foundry v13 or v14 (the detach button needs v14). It works for GMs and players.

It only changes how the conditions panel looks: applying, removing and the conditions themselves work exactly as before. It works for players too, on the tokens they control.

On Foundry v13 it works alongside Illandril's Token HUD Scaler (which has no v14 version): if you use that module's bigger icons or fixed-size HUD, the names sit beside the bigger icons.

Use the detach button when you have a second monitor, or when a sheet is covering the map.

## How it plays at the table

### Conditions

- Right-click a token and click the conditions button, as usual. The panel now lists every condition with its name.
- Click a condition (its name, its icon or anywhere on its row) to apply it. Click again to remove it.
- **Search:** the search box at the top is ready to type in as soon as the panel opens. Type part of a name ("fri", "grap") and the list shrinks to the matches; type two words to narrow it further. Press **Enter** to apply (or remove) the first match, or **Shift+Enter** to apply it as the big overlay picture. The search stays while you apply conditions, so you can toggle several matches in a row. **Escape** clears it; opening the panel again starts with an empty box. While you type, Foundry's keyboard shortcuts are paused, so letters don't move the map.
- Applied conditions are highlighted with an orange outline and a bold name.
- Right-click a condition to apply it as the big overlay picture across the token, just like right-clicking the icon did before.
- The panel keeps clear of Foundry's own panels: the chat sidebar, the macro bar, the scene controls, the players list and the scene list. If the token is too close to the chat sidebar or the right edge of the screen, the panel opens on the left of the token instead; near the macro bar or the top or bottom of the screen it slides up or down just enough. Opening or closing the sidebar while the panel is open moves it to match. This works at any interface scale.
- **Exhaustion** works as it always has in D&D 5e: click to add a level, right-click to remove one. The name shows the current level, for example "Exhaustion 2".

### Moving a window to another monitor

- Click the **box with an arrow pointing out**, just left of the ⋮ button at the top of the window. The window opens in a browser window of its own, which you can drag to another monitor. It keeps working as before, and rolls still go to chat.
- To bring it back, click the same button in that window (now an arrow pointing down into a box).
- The button is on every window that Foundry can move out: character and item sheets, journals, and so on. Quick questions such as "Are you sure?" don't get one.
- The first time, your browser may block the new window. Allow pop-ups for your Foundry address and click again. If the X is missing after that, move the mouse along the top of the window and it comes back.
- The **Detach Window** entry in the ⋮ menu is still there and does the same thing.

## Settings

These are personal settings: each person (GM and players) can choose their own in **Configure Settings**.

- **Show condition names** (on): turn off to go back to Foundry's plain icon grid.
- **Search box** (on): the search box at the top of the panel. Turn off for the plain list of names.
- **Columns** (2): how many columns of named conditions the panel shows, from 1 to 4. More columns make the panel wider and shorter. If the panel would be too tall for your screen (for example with Token HUD Scaler's bigger icons on a laptop), it adds columns by itself and stays on screen.
- **Sort A to Z** (on): list conditions alphabetically. Turn off to keep the order D&D 5e uses.
- **Detach button on windows** (on, Foundry v14 only): the button that moves a window into its own browser window. Turn off to use only the ⋮ menu.
