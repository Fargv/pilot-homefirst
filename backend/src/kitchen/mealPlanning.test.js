import test from "node:test";
import assert from "node:assert/strict";
import { canSuggest, dinersForAssignment, madridDay } from "./mealPlanning.js";
import { mergeShoppingIngredientContribution } from "./shoppingService.js";

test("la sugerencia respeta medianoche en Madrid, platos y sobras", () => {
  const today = madridDay(new Date("2026-07-01T22:15:00Z"));
  assert.equal(today, "2026-07-02");
  const day = { date: new Date(today) };
  assert.equal(canSuggest(day, today, false), true);
  assert.equal(canSuggest({ ...day, mainDishId: "a" }, today, false), false);
  assert.equal(canSuggest({ ...day, isLeftovers: true }, today, false), false);
  assert.equal(canSuggest({ date: new Date("2026-07-01") }, today, true), false);
});

test("recupera comensales habituales sin sustituir una selección ni invitados", () => {
  assert.deepEqual(dinersForAssignment({}, [], ["a", "b"]), ["a", "b"]);
  assert.deepEqual(dinersForAssignment({}, ["b"], ["a"]), ["b"]);
  assert.deepEqual(dinersForAssignment({ attendanceEdited: true }, [], ["a"]), []);
  assert.deepEqual(dinersForAssignment({ extraGuests: 1 }, [], ["a"]), []);
});

test("agrupa cebollas por nombre y unidad aunque una no tenga referencia", () => {
  const items = new Map();
  for (const [ingredientId, amount, unit] of [[null, 0.5, "unidad"], ["a", 6, "unidad"], ["b", 50, "g"]]) {
    mergeShoppingIngredientContribution(items, { displayName: "Cebolla", ingredientId, quantity: { amount, unit }, unit });
  }
  assert.equal(items.size, 2);
  const [onion] = items.values();
  assert.equal(onion.quantity.amount, 6.5);
  assert.equal(onion.ingredientId, "a");
});
