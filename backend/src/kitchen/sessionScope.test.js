import test from "node:test";
import assert from "node:assert/strict";
import { buildAuthUser } from "./middleware.js";
import { getEffectiveHouseholdId } from "./householdScope.js";
import { HouseholdOnboarding } from "./models/HouseholdOnboarding.js";

test("stale signed claims cannot restore revoked roles or former household access", () => {
  const claims = { householdId: "old", activeHouseholdId: "old", globalRole: "diod" };
  const user = buildAuthUser({ _id: "a", role: "member" }, claims);
  assert.equal(user.globalRole, null);
  assert.throws(() => getEffectiveHouseholdId(user), { code: "HOUSEHOLD_REQUIRED" });
  const admin = buildAuthUser({ _id: "a", globalRole: "diod" }, claims);
  assert.throws(() => getEffectiveHouseholdId(admin), { code: "DIOD_ACTIVE_HOUSEHOLD_REQUIRED" });
});

test("onboarding declares exactly one unique household index", () => {
  const indexes = HouseholdOnboarding.schema.indexes().filter(([key]) => key.householdId === 1);
  assert.equal(indexes.length, 1);
  assert.equal(indexes[0][1].unique, true);
});
