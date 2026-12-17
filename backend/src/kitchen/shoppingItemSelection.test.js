import test from "node:test";
import assert from "node:assert/strict";
import { findShoppingItem } from "./shoppingItemSelection.js";

test("status and store changes target the exact row even when the ingredient is repeated", () => {
  const identity = { canonicalName: "tomate", ingredientId: "same" };
  const rows = [{ ...identity, itemId: "a", unit: "g" }, { ...identity, itemId: "b", unit: "unidad" }];
  assert.equal(findShoppingItem(rows, { ...identity, itemId: "b" }), rows[1]);
  assert.equal(findShoppingItem(rows, { ...identity, itemId: "old" }), undefined);
  assert.equal(findShoppingItem(rows, identity), rows[0]);
  assert.equal(findShoppingItem(rows, { canonicalName: "tomate" }), rows[0]);
});
