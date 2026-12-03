import { test } from "node:test";
import assert from "node:assert/strict";
import { isApprovedReview } from "../src/index.ts";
test("publication requires an explicit clean review with checked source URLs", () => {
  assert.equal(
    isApprovedReview({
      approved: true,
      issues: [],
      checkedUrls: ["https://en.wikipedia.org/wiki/Hades_(video_game)"],
    }),
    true,
  );
  for (const value of [
    null,
    {},
    { approved: true },
    { approved: true, issues: [], checkedUrls: [] },
    {
      approved: true,
      issues: ["wrong edition"],
      checkedUrls: ["https://source.test"],
    },
    { approved: "true", issues: [], checkedUrls: ["https://source.test"] },
    {
      approved: true,
      issues: [],
      checkedUrls: ["https://user:secret@source.test"],
    },
  ])
    assert.equal(isApprovedReview(value), false);
});
