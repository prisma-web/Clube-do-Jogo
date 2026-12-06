import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_THEME, getSelectableThemes, isThemeId, resolveTheme, REWARD_THEME_IDS, themes } from "./themes";

test("keeps the six brand-neutral theme ids", () => {
  assert.deepEqual(
    themes.map((theme) => theme.id),
    ["original", "deluxe", "retro-tech", "peaceful-island", "luminous-grove", "cosmic-campfire"],
  );
  assert.equal(DEFAULT_THEME, "original");
});

test("selectable themes expose public entries and only confirmed rewards", () => {
  assert.deepEqual(getSelectableThemes([]).map((theme) => theme.id), ["original", "deluxe", "retro-tech", "peaceful-island"]);
  assert.deepEqual(
    getSelectableThemes(["luminous-grove", "luminous-grove"]).map((theme) => theme.id),
    ["original", "deluxe", "retro-tech", "peaceful-island", "luminous-grove"],
  );
  assert.deepEqual(getSelectableThemes(["crossing"]), getSelectableThemes([]));
  assert.deepEqual(REWARD_THEME_IDS, ["luminous-grove", "cosmic-campfire"]);
  assert.equal(isThemeId("peaceful-island"), true);
  assert.equal(isThemeId("missing"), false);
  assert.equal(isThemeId(null), false);
  assert.equal(isThemeId(42), false);
});

test("legacy theme ids resolve to their renamed themes", () => {
  assert.equal(resolveTheme("ori"), "luminous-grove");
  assert.equal(resolveTheme("zelda"), "deluxe");
  assert.equal(resolveTheme("cosmic-campfire"), "cosmic-campfire");
  assert.equal(resolveTheme("missing"), null);
  assert.deepEqual(getSelectableThemes(["ori"]).map((theme) => theme.id).at(-1), "luminous-grove");
});

test("retro-tech and peaceful-island are the only light themes", () => {
  assert.deepEqual(themes.filter((theme) => theme.scheme === "light").map((theme) => theme.id), ["retro-tech", "peaceful-island"]);
});
