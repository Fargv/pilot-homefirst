import test from "node:test";
import assert from "node:assert/strict";
import { upsertVisibleById } from "./visibleItems.js";

test("personalizar sustituye la ficha base y conserva los clones independientes", () => {
  const base = { _id: "base", name: "Pollo" };
  const clone = { _id: "clone", name: "Pollo" };
  const custom = { _id: "home", masterId: "base", name: "Pollo de casa" };
  const result = upsertVisibleById([base, clone], custom);
  assert.deepEqual(result, [custom, clone]);
  assert.deepEqual(upsertVisibleById(result, custom), result);
  assert.deepEqual(upsertVisibleById(result, { ...custom, active: false }), [clone]);
});
