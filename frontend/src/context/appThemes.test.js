import test from "node:test";
import assert from "node:assert/strict";
import { APP_THEMES, DEFAULT_DARK_THEME_ID, DEFAULT_THEME_ID, getAppTheme, resolveThemeIdForAccess } from "./appThemes.js";

test("Lunchfy ofrece un único sistema visual con modo claro y oscuro", () => {
  assert.deepEqual(APP_THEMES.map(theme => theme.id), [DEFAULT_THEME_ID, DEFAULT_DARK_THEME_ID]);
  assert.deepEqual(APP_THEMES.map(theme => theme.mode), ["light", "dark"]);
  for (const theme of APP_THEMES) {
    assert.equal(theme.tokens["--card-shadow"], "var(--shadow-card)");
    assert.ok(theme.tokens["--hf-brand"]);
  }
});

test("los temas antiguos migran sin romper preferencias guardadas", () => {
  assert.equal(getAppTheme("tomato-cream").id, DEFAULT_THEME_ID);
  assert.equal(getAppTheme("blush-tomato").id, DEFAULT_THEME_ID);
  assert.equal(getAppTheme("warm-ember").id, DEFAULT_DARK_THEME_ID);
  assert.equal(resolveThemeIdForAccess("deep-ocean", false), DEFAULT_DARK_THEME_ID);
});

import { themeIdForPersistence } from "./appThemes.js";
import { isValidThemeId, isThemeAvailableForPlan } from "../../../backend/src/kitchen/themeService.js";
test("both visual modes persist through the existing API, including Basic households", () => {
  for (const theme of APP_THEMES) {
    const persisted=themeIdForPersistence(theme.id);
    assert.ok(isValidThemeId(persisted));
    assert.ok(isThemeAvailableForPlan(persisted,"basic"));
    assert.equal(getAppTheme(persisted).id,theme.id);
  }
});
