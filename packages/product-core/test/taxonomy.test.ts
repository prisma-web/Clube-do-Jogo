import { test } from "node:test";
import assert from "node:assert/strict";
import {
  gamePlatformIds,
  platformId,
  genrePatterns,
} from "../../../apps/web/src/lib/catalog-taxonomy.ts";
test("native platform names resolve saved aliases without confusing generations", () => {
  assert.equal(platformId("Microsoft Windows"), 6);
  assert.equal(platformId("Xbox Series X/S"), 169);
  assert.equal(platformId("PlayStation 5"), 167);
  assert.equal(platformId("PlayStation 50"), undefined);
  assert.deepEqual(
    gamePlatformIds({ platforms: ["Windows", "Microsoft Windows", "macOS"] }),
    [6, 14],
  );
  assert.deepEqual(gamePlatformIds({ platforms: [], platform_ids: [130] }), [
    130,
  ]);
  assert.ok(genrePatterns("role-playing").includes("rpg"));
  assert.ok(genrePatterns("adventure").includes("aventura"));
});
