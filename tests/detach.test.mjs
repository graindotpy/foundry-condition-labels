import test from "node:test";
import assert from "node:assert/strict";
import { controlFor, lostItsX } from "../scripts/detach.mjs";

const app = (canDetach, canAttach) => ({ _canDetach: () => canDetach, _canAttach: () => canAttach });

test("a window in the main view offers to detach", () => {
  assert.equal(controlFor(app(true, false)).action, "detach");
});
test("a window in its own browser window offers to re-attach", () => {
  assert.equal(controlFor(app(false, true)).action, "attach");
});
test("a window that Foundry won't let out offers nothing", () => {
  assert.equal(controlFor(app(false, false)), null);
});

const withX = (hidden, windowId, cls = "") => ({ window: { windowId, close: { hidden, classList: { contains: c => c === cls } } } });

test("a blocked pop-up leaves a window in the main view without its X", () => {
  assert.equal(lostItsX(withX(true, undefined)), true);
  assert.equal(lostItsX(withX(false, undefined, "hidden")), true);
});
test("an X that shows, or is hidden in a separate window, is left alone", () => {
  assert.equal(lostItsX(withX(false, undefined)), false);
  assert.equal(lostItsX(withX(true, "sheet-1")), false);
  assert.equal(lostItsX({ window: {} }), false);
});
