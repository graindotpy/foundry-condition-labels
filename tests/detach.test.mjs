import test from "node:test";
import assert from "node:assert/strict";
import { controlFor } from "../scripts/detach.mjs";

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
