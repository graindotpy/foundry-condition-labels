import { test } from "node:test";
import assert from "node:assert/strict";
import { choosePlacement, overlapArea } from "../scripts/placement.mjs";

const view = { width: 1600, height: 1000 };
const size = { width: 300, height: 400 };
const sidebar = { left: 1250, top: 0, right: 1600, bottom: 1000 };
const hotbar = { left: 500, top: 930, right: 1100, bottom: 990 };
const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });

test("overlapArea", () => {
  assert.equal(overlapArea(rect(0, 0, 10, 10), rect(5, 5, 10, 10)), 25);
  assert.equal(overlapArea(rect(0, 0, 10, 10), rect(10, 0, 10, 10)), 0);
});

test("stays where Foundry put it when nothing is in the way", () => {
  const p = choosePlacement({ size, view, anchors: [{ side: "right", left: 400, top: 200 }, { side: "left", left: 0, top: 200 }],
    obstacles: [sidebar, hotbar] });
  assert.deepEqual([p.side, p.left, p.top, p.covered], ["right", 400, 200, 0]);
});

test("flips to the left when the sidebar covers the right-hand spot", () => {
  const p = choosePlacement({ size, view, anchors: [{ side: "right", left: 1100, top: 200 }, { side: "left", left: 700, top: 200 }],
    obstacles: [sidebar], soft: [rect(1010, 150, 80, 300)] });
  assert.deepEqual([p.side, p.left, p.top, p.covered], ["left", 700, 200, 0]);
});

test("slides up off the macro bar rather than flipping when both sides would need it", () => {
  const wideBar = { left: 300, top: 930, right: 1250, bottom: 990 };
  const p = choosePlacement({ size, view, anchors: [{ side: "right", left: 600, top: 600 }, { side: "left", left: 400, top: 600 }],
    obstacles: [sidebar, wideBar] });
  assert.equal(p.side, "right");
  assert.equal(p.left, 600);
  assert.equal(p.top, wideBar.top - 8 - size.height);
  assert.equal(p.covered, 0);
});

test("left side only used when it moves less", () => {
  // Right spot is just past the window's bottom; the left spot is too: same shift, so it stays on the right.
  const p = choosePlacement({ size, view, anchors: [{ side: "right", left: 300, top: 700 }, { side: "left", left: 0, top: 700 }] });
  assert.deepEqual([p.side, p.top], ["right", 1000 - 8 - 400]);
});

test("keeps inside the window when the left spot is off screen", () => {
  const p = choosePlacement({ size, view, anchors: [{ side: "right", left: 1400, top: 100 }, { side: "left", left: -200, top: 100 }],
    obstacles: [] });
  assert.ok(p.left >= 8 && p.left + size.width <= view.width - 8, JSON.stringify(p));
});

test("prefers covering the token's buttons over the sidebar", () => {
  // No clear spot: the box must cover something; the soft HUD loses to the sidebar.
  const tiny = { width: 700, height: 1000 };
  const big = { width: 400, height: 984 };
  const p = choosePlacement({ size: big, view: tiny, anchors: [{ side: "right", left: 300, top: 8 }],
    obstacles: [rect(450, 0, 250, 1000)], soft: [rect(0, 0, 300, 1000)] });
  assert.ok(p.left + big.width <= 450 - 8 || p.left < 300, JSON.stringify(p));
  assert.equal(p.side, "right");
});
