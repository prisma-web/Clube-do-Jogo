import "server-only";
import { resolve } from "node:path";
import sharp, { type Sharp } from "sharp";
import { coverAspectParam, coverFit, croppedImageArea, SHARE_IMAGE_SIZE, type AvatarCrop, type FrameSize } from "@clube-do-jogo/domain";
import { SHARE_FONTS, type ShareFace } from "./fonts";
import type { SourceImage } from "./images";
import type { CoverArt, EmbeddedImage } from "./svg";

export const SHARE_JPEG_MAX_BYTES = 290_000;
const QUALITIES = [86, 78, 68, 56] as const;
const FONTS = Object.fromEntries(
  Object.entries(SHARE_FONTS).map(([face, font]) => [face, { name: font.name, file: resolve(/*turbopackIgnore: true*/ process.cwd(), "src/fonts", font.file) }]),
) as Record<ShareFace, { name: string; file: string }>;
const DRAWABLE = /[^\p{Script=Latin}\p{Script=Common}]|\p{Extended_Pictographic}/gu;
const MAX_PIXELS = 10_000_000;

const open = (image: SourceImage) => sharp(image.bytes, { limitInputPixels: MAX_PIXELS });

async function embed(work: Sharp): Promise<EmbeddedImage> {
  const { data, info } = await work.jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
  return { uri: `data:image/jpeg;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}

export function fill(image: SourceImage, size: FrameSize, position: string = "centre"): Promise<EmbeddedImage> {
  return embed(
    open(image)
      .rotate()
      .flatten({ background: "#15151b" })
      .resize(Math.ceil(size.width), Math.ceil(size.height), { fit: "cover", position }),
  );
}

export async function whole(image: SourceImage, width: number): Promise<EmbeddedImage> {
  return embed(open(image).rotate().flatten({ background: "#15151b" }).resize({ width: Math.ceil(width) }));
}

export async function cropped(image: SourceImage, crop: AvatarCrop | null, size: FrameSize): Promise<EmbeddedImage> {
  const area = croppedImageArea(crop, size, image);
  const left = Math.max(0, Math.floor(area.x));
  const top = Math.max(0, Math.floor(area.y));
  return embed(
    open(image)
      .extract({ left, top, width: Math.max(1, Math.min(image.width - left, Math.round(area.width))), height: Math.max(1, Math.min(image.height - top, Math.round(area.height))) })
      .flatten({ background: "#15151b" })
      .resize(size.width, size.height, { fit: "fill" }),
  );
}

export async function grayTone(image: SourceImage, size: FrameSize): Promise<Buffer> {
  return open(image).flatten({ background: "#15151b" }).resize(size.width, size.height, { fit: "fill" }).ensureAlpha().raw().toBuffer();
}

const escapeMarkup = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function drawText(value: string, size: number, color: string, width?: number, face: ShareFace = "text"): Promise<EmbeddedImage | null> {
  const text = value.normalize("NFC").replace(DRAWABLE, "").trim();
  if (!text) return null;
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}">${escapeMarkup(text)}</span>`,
      font: `${FONTS[face].name} ${size}`,
      fontfile: FONTS[face].file,
      rgba: true,
      dpi: 72,
      align: "centre",
      ...(width ? { width, wrap: "word-char" as const } : {}),
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { uri: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}

const hueOf = (title: string) => [...title].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 0);

export async function coverArt(title: string, image: SourceImage | null, size: FrameSize, detail = 1.5): Promise<CoverArt> {
  const aspect = image && Number(coverAspectParam(image.width, image.height));
  if (image && aspect) {
    try {
      const large = { width: size.width * detail, height: size.height * detail };
      return { kind: "image", aspect, image: coverFit(aspect) === "contain" ? await whole(image, large.width) : await fill(image, large) };
    } catch {
      return { kind: "blank", hue: hueOf(title), title: null };
    }
  }
  return { kind: "blank", hue: hueOf(title), title: await drawText(title, size.width * 0.105, "#ececf1", Math.round(size.width * 0.8)) };
}

export async function lightOf(images: readonly SourceImage[], brightness: number): Promise<EmbeddedImage | null> {
  if (!images.length) return null;
  const { width, height } = SHARE_IMAGE_SIZE;
  const small = { width: 120, height: 63 };
  const slice = Math.ceil(small.width / images.length);
  const slices = await Promise.all(
    images.map(async (image, index) => ({
      input: await open(image).rotate().flatten({ background: "#15151b" }).resize(slice, small.height, { fit: "cover" }).png().toBuffer(),
      left: index * slice,
      top: 0,
    })),
  );
  const strip = await sharp({ create: { width: slice * images.length, height: small.height, channels: 3, background: "#15151b" } })
    .composite(slices)
    .png()
    .toBuffer();
  const glow = await sharp(strip).blur(9).modulate({ saturation: 1.9, brightness }).png().toBuffer();
  return embed(sharp(glow).extract({ left: 0, top: 6, width: small.width, height: small.height - 12 }).resize(width, height, { fit: "fill", kernel: "cubic" }).blur(12));
}

export async function toJpeg(svg: string): Promise<Buffer> {
  const pixels = await sharp(Buffer.from(svg), { unlimited: true }).flatten({ background: "#0a0a0e" }).raw().toBuffer({ resolveWithObject: true });
  const raw = { width: pixels.info.width, height: pixels.info.height, channels: pixels.info.channels };
  let result = Buffer.alloc(0);
  for (const quality of QUALITIES) {
    result = await sharp(pixels.data, { raw }).jpeg({ quality, mozjpeg: true, chromaSubsampling: quality > 80 ? "4:4:4" : "4:2:0" }).toBuffer();
    if (result.byteLength <= SHARE_JPEG_MAX_BYTES) break;
  }
  return result;
}
