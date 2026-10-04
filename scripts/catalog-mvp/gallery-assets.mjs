import sharp from "sharp";
import { createHash } from "node:crypto";

export const GALLERY_TARGET = 5;
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function similarFingerprint(a, b) {
  if (!a || !b || a.length !== 64 || b.length !== 64) return false;
  const left = Buffer.from(a, "hex"), right = Buffer.from(b, "hex");
  return left.reduce((sum, pixel, i) => sum + Math.abs(pixel - right[i]), 0) / left.length < 3;
}

// Encodes one image at a time. Existing accepted images and their order are retained.
export async function acceptGallery(game, candidates, io) {
  game.screenshot_urls ||= [];
  game.provenance.gallery ||= [];
  const report = { added: 0, duplicates: 0, issues: [] };
  for (const candidate of candidates.slice(0, 12)) {
    if (game.screenshot_urls.length >= GALLERY_TARGET) break;
    if (game.provenance.gallery.some((old) => old.url === candidate.url)) continue;
    try {
      const response = await io.get(candidate.url, 8_000_000);
      const decoder = sharp(response.bytes, { limitInputPixels: 24_000_000 });
      const metadata = await decoder.metadata();
      if (!metadata.width || !metadata.height || metadata.width < 240 || metadata.height < 160)
        throw Error("Screenshot too small");
      // Tiny grayscale samples catch the same screenshot at different sizes/encodings.
      const fingerprint = (await decoder.clone().rotate().resize(8, 4, { fit: "fill" }).removeAlpha().greyscale().raw().toBuffer()).toString("hex");
      const bytes = await decoder.rotate().resize({ width: 1280, height: 960, fit: "inside", withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
      const sha256 = digest(bytes);
      if (game.provenance.gallery.some((old) => old.sha256 === sha256 || similarFingerprint(old.perceptualHash, fingerprint))) {
        report.duplicates++;
        continue;
      }
      const asset = { ...candidate, width: metadata.width, height: metadata.height, bytes: bytes.length, sha256, perceptualHash: fingerprint };
      const localUrl = await io.publishScreenshot(asset, bytes);
      game.provenance.gallery.push({ ...asset, localUrl });
      game.screenshot_urls.push(localUrl);
      report.added++;
    } catch (error) {
      report.issues.push(`Gallery: ${error.message}`);
      if (/budget|Deadline|Stopped|disk/i.test(error.message)) break;
    }
  }
  return report;
}
