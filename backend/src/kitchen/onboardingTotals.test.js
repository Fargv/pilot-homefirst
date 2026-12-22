import test from "node:test";
import assert from "node:assert/strict";
import { onboardingTotals } from "./onboardingEngine.js";
import { STARTER_MASTER_DISHES } from "./bootstrap/masterDishes.js";
import { ONBOARDING_RECIPE_NAME } from "./guidedTourService.js";

test("configured challenges determine the available Bites and progress ignores retired keys", () => {
  assert.equal(onboardingTotals().totalBitesAvailable, 105);
  const active = [{ key: "a", rewardBites: 80 }, { key: "old", active: false, rewardBites: 5 }];
  assert.deepEqual(onboardingTotals(active, new Set(["old", "a", "removed"])), {
    totalBitesAvailable: 100, totalRewardBites: 80, completedCount: 1, progressPercent: 100
  });
});

test("a fresh kitchen has a guided recipe with persistent timer metadata", () => {
  const dish = STARTER_MASTER_DISHES.find(d => d.name === ONBOARDING_RECIPE_NAME);
  assert.ok(dish.recipe.steps.some(step => step.hasTimer && step.durationSeconds > 0));
  for (const ingredient of dish.ingredients) assert.ok(dish.recipe.ingredients.some(i => i.name === ingredient));
});
