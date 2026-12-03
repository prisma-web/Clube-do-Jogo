import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { acceptGallery } from "./gallery-assets.mjs";

test("gallery rejects bad files, deduplicates encodings including alpha, preserves existing assets and caps five", async () => {
  const pixels = Buffer.alloc(320 * 240 * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 7) % 255;
  const png = await sharp(pixels, { raw: { width: 320, height: 240, channels: 3 } }).png().toBuffer();
  const alpha = await sharp(png).ensureAlpha().webp({ lossless: true }).toBuffer();
  const game = { screenshot_urls: ["/existing"], provenance: { gallery: [] } };
  let published = 0;
  const result = await acceptGallery(game, ["bad", "first", "duplicate"].map(url => ({ url, source: "https://example.org/game" })), {
    get: async url => ({ bytes: url === "bad" ? Buffer.from("Not an image") : url === "first" ? png : alpha }),
    publishScreenshot: async (asset) => { published++; assert.equal(asset.perceptualHash.length, 64); return "/" + asset.sha256; },
  });
  assert.equal(result.added, 1);
  assert.equal(result.duplicates, 1);
  assert.equal(result.issues.length, 1);
  assert.equal(game.screenshot_urls[0], "/existing");
  assert.equal(published, 1);
  game.screenshot_urls = Array(5).fill("/old");
  await acceptGallery(game, [{ url: "never" }], { get: () => { throw Error("must not fetch"); } });
});
