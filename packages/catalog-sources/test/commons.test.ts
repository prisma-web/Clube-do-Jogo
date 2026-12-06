import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifyCommonsImage,
  commonsImageMatchesIdentity,
  discoverCommonsMedia,
} from "../src/commons.ts";
const page = (title: string, license = "CC BY-SA 4.0") => ({
  title,
  imageinfo: [
    {
      mime: "image/png",
      width: 1920,
      height: 1080,
      extmetadata: { LicenseShortName: { value: license } },
    },
  ],
});
test("Commons distinguishes branded fallback from unrelated images", () => {
  assert.equal(
    classifyCommonsImage(page("File:Hades cosplay screenshot.png"))?.role,
    "other",
  );
  assert.equal(
    classifyCommonsImage(page("File:Hades logo.png"))?.role,
    "branded_fallback_candidate",
  );
  assert.equal(
    classifyCommonsImage(page("File:Hades concept art.png"))?.role,
    "other",
  );
});
test("Commons accepts SVG logos while retaining the rasterized preview", () => {
  const candidate = classifyCommonsImage({
    ...page("File:Minecraft logo.svg"),
    imageinfo: [
      {
        ...page("File:Minecraft logo.svg").imageinfo[0],
        mime: "image/svg+xml",
        url: "https://upload.wikimedia.org/logo.svg",
        thumburl: "https://upload.wikimedia.org/logo-640.png",
      },
    ],
  });
  assert.equal(candidate?.role, "branded_fallback_candidate");
  assert.equal(candidate?.previewUrl.endsWith(".png"), true);
});
test("Commons never selects another game's logo from a broad category", () => {
  const wrong = classifyCommonsImage(page("File:Burning PacMan LOGO.jpg"));
  const right = classifyCommonsImage(page("File:Minecraft logo.svg"));
  assert.equal(commonsImageMatchesIdentity(wrong!, "Minecraft"), false);
  assert.equal(commonsImageMatchesIdentity(right!, "Minecraft"), true);
});
test("Commons records open licenses without publishing; unknown and NC remain unresolved", () => {
  assert.equal(
    classifyCommonsImage(page("File:Celeste cover.png"))?.rights,
    "open_license_reported",
  );
  assert.equal(
    classifyCommonsImage(page("File:Celeste cover.png"))?.publication,
    "not_published",
  );
  for (const license of ["", "CC BY-NC 4.0", "Fair use"])
    assert.equal(
      classifyCommonsImage(page("File:cover.png", license))?.rights,
      "unresolved",
    );
});
test("Commons rejects arbitrary IDs before making requests", async () => {
  await assert.rejects(
    discoverCommonsMedia({ id: "https://example.com", title: "game" }),
    /invalid_identity/,
  );
});
test("API failures remain visible instead of reporting an empty successful source", async () => {
  const result = await discoverCommonsMedia(
    { id: "Q1", title: "game" },
    async () => new Response('{"error":{"code":"badvalue"}}'),
  );
  assert.equal(result.completeCandidateSet, false);
  assert.ok(result.errors.every((e) => e.includes("badvalue")));
  assert.equal(result.errors.length, 2);
});
test("429 stops requests for the identity instead of continuing to other endpoints", async () => {
  let calls = 0;
  const result = await discoverCommonsMedia(
    { id: "Q1", title: "game" },
    async () => {
      calls++;
      return new Response("", { status: 429 });
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.rateLimited, true);
  assert.equal(result.completeCandidateSet, false);
});
