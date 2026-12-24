import { test } from "node:test";
import assert from "node:assert/strict";
import { findStatus, foldText, gridShape, humanize, labelFor, matchesQuery, orderEntries } from "../scripts/labels.mjs";

test("labelFor uses the status name", () => {
  assert.equal(labelFor({ id: "blinded", title: "Blinded" }), "Blinded");
});

test("labelFor falls back to a readable id", () => {
  assert.equal(labelFor({ id: "half-cover", title: "" }), "Half Cover");
  assert.equal(labelFor({ id: "dead" }), "Dead");
  assert.equal(humanize("three_quarter cover"), "Three Quarter Cover");
});

test("labelFor shows an exhaustion level above zero", () => {
  assert.equal(labelFor({ id: "exhaustion", title: "Exhaustion", level: 3 }), "Exhaustion 3");
  assert.equal(labelFor({ id: "exhaustion", title: "Exhaustion", level: 0 }), "Exhaustion");
  assert.equal(labelFor({ id: "exhaustion", title: "Exhaustion" }), "Exhaustion");
});

test("orderEntries sorts A to Z without touching the input", () => {
  const input = [{ label: "Prone" }, { label: "bleeding" }, { label: "Blinded" }, { label: "Exhaustion 2" }];
  const out = orderEntries(input, true, "en");
  assert.deepEqual(out.map(e => e.label), ["bleeding", "Blinded", "Exhaustion 2", "Prone"]);
  assert.equal(input[0].label, "Prone");
});

test("orderEntries keeps the original order when sorting is off", () => {
  const input = [{ label: "Dead" }, { label: "Bleeding" }];
  assert.deepEqual(orderEntries(input, false).map(e => e.label), ["Dead", "Bleeding"]);
});

test("gridShape clamps columns and counts rows", () => {
  assert.deepEqual(gridShape(25, 2), { columns: 2, rows: 13 });
  assert.deepEqual(gridShape(25, 9), { columns: 4, rows: 7 });
  assert.deepEqual(gridShape(25, 0), { columns: 2, rows: 13 });
  assert.deepEqual(gridShape(1, 3), { columns: 1, rows: 1 });
  assert.deepEqual(gridShape(0, 3), { columns: 1, rows: 1 });
});

test("findStatus reads Foundry v13's list and v14's id-keyed object", () => {
  const prone = { id: "prone", name: "Prone" };
  const dead = { id: "dead", name: "Dead" };
  for ( const config of [[dead, prone], { dead, prone }] ) {
    assert.equal(findStatus(config, "prone"), prone);
    assert.equal(findStatus(config, "missing"), undefined);
  }
  assert.equal(findStatus({ dead }, "constructor"), undefined);
  assert.equal(findStatus(undefined, "prone"), undefined);
});

test("matchesQuery finds part of a name in any case", () => {
  assert.equal(matchesQuery("Frightened", "fri"), true);
  assert.equal(matchesQuery("Frightened", "TEN"), true);
  assert.equal(matchesQuery("Frightened", "charm"), false);
});

test("matchesQuery needs every word typed, in any order", () => {
  assert.equal(matchesQuery("Half Cover", "cov half"), true);
  assert.equal(matchesQuery("Half Cover", "half total"), false);
  assert.equal(matchesQuery("Exhaustion 2", "exh 2"), true);
});

test("matchesQuery matches everything for an empty or blank search", () => {
  assert.equal(matchesQuery("Prone", ""), true);
  assert.equal(matchesQuery("Prone", "   "), true);
  assert.equal(matchesQuery("Prone", undefined), true);
});

test("matchesQuery ignores accents", () => {
  assert.equal(foldText("Étourdi"), "etourdi");
  assert.equal(matchesQuery("Étourdi", "etour"), true);
  assert.equal(matchesQuery("Etourdi", "étour"), true);
});
