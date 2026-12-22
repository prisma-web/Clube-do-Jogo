import "server-only";
import {
  backdropCoverRect,
  backdropBackRect,
  backdropLeans,
  backdropLeavesGaps,
  backdropPanelFrame,
  backdropPanelOutline,
  backdropToneColor,
  backdropWholeRect,
  BRAND_INK,
  BRAND_SLOT_COLORS,
  BACKDROP_GAPS_BLUR,
  BACKDROP_GAPS_DIM,
  clubArtSvg,
  COVER_SAMPLE_READ,
  coverColorMatrix,
  coverFit,
  coverGrade,
  coverPalette,
  coverToneOfPixels,
  initials,
  shareSearchPhrase,
  SHARE_IMAGE_SIZE,
} from "@clube-do-jogo/domain";
import type { PublicClubCard } from "@clube-do-jogo/data";
import { LANDING_HEADLINE, LANDING_INK } from "@/lib/landing";
import { SHARE_WALL_COVERS, shareFan, sharePortrait, sharePortraitFan, shareWall } from "./composition";
import { loadShareImage, type SourceImage } from "./images";
import { coverArt, cropped, drawText, fill, grayTone, lightOf, toJpeg, whole } from "./raster";
import type { ShareCover, ShareGame, ShareList, ShareProfile } from "./read";
import { blur, box, brandMark, canvas, coverDefs, coverTile, fanDefs, fanOfCovers, linear, picture, posed, radial, type EmbeddedImage } from "./svg";

const { width: W, height: H } = SHARE_IMAGE_SIZE;
const RADIUS = 14;
const LENS = "#0e0c18";

const loadCovers = (covers: readonly ShareCover[], variant: 200 | 400) => Promise.all(covers.map(({ url }) => loadShareImage(url, variant)));
const found = (images: readonly (SourceImage | null)[]) => images.filter((image): image is SourceImage => image !== null);

export async function renderWall(page: "inicio" | "buscar", pool: readonly ShareCover[]): Promise<Buffer> {
  const loaded = found(await loadCovers(pool, 400)).filter(({ width, height }) => coverFit(width / height) === "cover");
  const images = page === "buscar" ? loaded.reverse() : loaded;
  const tiles = shareWall(SHARE_WALL_COVERS);
  const arts = await Promise.all(images.slice(0, tiles.length).map((image) => coverArt("", image, tiles[0], 1.2)));
  const shape = tiles[0];
  const wall = arts.length
    ? tiles
        .map((tile, index) => {
          const matrix = `matrix(${tile.matrix.map((value) => value.toFixed(5)).join(" ")})`;
          return `<g transform="${matrix}">${coverTile(arts[index % arts.length], tile, `wall-${index}`)}</g>`;
        })
        .join("")
    : "";
  const shadows = tiles
    .map((tile) => `<g transform="matrix(${tile.matrix.map((value) => value.toFixed(5)).join(" ")}) translate(0 12)">${box(tile.width, tile.height, 'rx="12" fill="#000" fill-opacity="0.5"')}</g>`)
    .join("");
  const ground = `${box(W, H, 'fill="#14131d"')}<g filter="url(#soft)">${shadows}</g>${wall}${box(W, H, 'fill="#14131d" fill-opacity="0.3"')}`;
  const defs = coverDefs(shape, 12) + blur("soft", 12) + blur("lift", 34);
  return toJpeg(page === "inicio" ? homeWall(ground, defs) : await searchWall(ground, defs));
}

function homeWall(ground: string, defs: string) {
  const corner = Math.hypot(W, H);
  const lights = [
    ["violet", 0, 0, "#9b87ff", 0.88, 0.5],
    ["teal", W, 0, "#23aaa1", 0.85, 0.48],
    ["coral", W, H, "#fa6b5d", 0.88, 0.5],
    ["amber", 0, H, "#fbb23f", 0.85, 0.48],
  ] as const;
  const glows = lights.map(([id, x, y, color, opacity, reach]) => radial(id, x, y, corner * reach, [[0, color, opacity], [1, color, 0]])).join("");
  const lens = radial("lens", W / 2, H / 2, corner / 2, [[0, LENS, 0.94], [0.12, LENS, 0.94], [0.34, LENS, 0.62], [0.66, LENS, 0]]);
  return canvas(
    ground + lights.map(([id]) => box(W, H, `fill="url(#${id})"`)).join("") + box(W, H, 'fill="url(#lens)"') + brandMark(408, W / 2, H / 2),
    defs + glows + lens,
  );
}

async function searchWall(ground: string, defs: string) {
  const phrase = (await drawText(shareSearchPhrase, 60, "#14131d"))!;
  const pill = { x: 168, width: W - 336, height: 140 };
  const top = (H - pill.height) / 2;
  const icon = `<g transform="translate(${pill.x + 50} ${H / 2 - 33}) scale(2.75)" fill="none" stroke="#14131d" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></g>`;
  const wash =
    linear("wash", [[0, "#23aaa1", 0.6], [0.45, "#23aaa1", 0], [0.55, "#9b87ff", 0.05], [1, "#9b87ff", 0.5]], 'x1="0" y1="0" x2="1" y2="0.6"') +
    radial("lens", 0, 0, 1, [[0, "#081618", 0.9], [0.2, "#081618", 0.9], [0.6, "#081618", 0.45], [1, "#081618", 0]], `gradientTransform="translate(${W / 2} ${H / 2}) scale(${W * 0.6} ${H * 0.4})"`);
  return canvas(
    ground +
      box(W, H, 'fill="url(#wash)"') +
      box(W, H, 'fill="url(#lens)"') +
      `<rect x="${pill.x}" y="${top + 24}" width="${pill.width}" height="${pill.height}" rx="70" fill="#000" fill-opacity="0.55" filter="url(#lift)"/>` +
      `<rect x="${pill.x}" y="${top}" width="${pill.width}" height="${pill.height}" rx="70" fill="#fff"/>` +
      icon +
      picture(phrase, pill.x + 144, H / 2 - phrase.height / 2 + 5, phrase.width, phrase.height),
    defs + wash,
  );
}

export async function renderLanding(): Promise<Buffer> {
  const size = 68;
  const lines = await Promise.all([drawText(LANDING_HEADLINE[0], size, LANDING_INK), drawText(LANDING_HEADLINE[1], size, BRAND_SLOT_COLORS[3])]);
  const [first, second] = lines.filter((line): line is EmbeddedImage => line !== null);
  const mark = 240;
  const left = 96 + mark + 56;
  const gap = 6;
  const top = (H - first.height - second.height - gap) / 2;
  return toJpeg(
    canvas(
      box(W, H, `fill="${BRAND_INK}"`) +
        `<circle cx="1166" cy="34" r="131" fill="${BRAND_SLOT_COLORS[0]}"/>` +
        `<circle cx="949" cy="642" r="101" fill="${BRAND_SLOT_COLORS[2]}"/>` +
        brandMark(mark, 96 + mark / 2, H / 2) +
        picture(first, left, top, first.width, first.height) +
        picture(second, left, top + first.height + gap, second.width, second.height),
      blur("lift", 18),
    ),
  );
}

const backdrop = (image: EmbeddedImage | null) => box(W, H, 'fill="#101016"') + (image ? picture(image, 0, 0, W, H) : "");

export async function renderGame(game: ShareGame): Promise<Buffer> {
  const [cover, scene] = await Promise.all([
    loadShareImage(game.cover.url, 400),
    (async () => {
      for (const url of game.scenes) {
        const image = await loadShareImage(url);
        if (image) return image;
      }
      return null;
    })(),
  ]);
  if (scene) {
    const size = { width: 300, height: 450 };
    const pose = { ...size, x: 60, y: H - 50 - size.height, tilt: 0 };
    const [ground, art] = await Promise.all([fill(scene, { width: W, height: H }), coverArt(game.title, cover, size)]);
    const shade = linear("shade", [[0, "#050507", 0.62], [0.42, "#050507", 0.12], [0.75, "#050507", 0]], 'x1="0" y1="1" x2="0.85" y2="0.2"');
    return toJpeg(canvas(backdrop(ground) + box(W, H, 'fill="url(#shade)"') + fanOfCovers([art], [pose], [0], RADIUS), fanDefs(size, RADIUS) + shade));
  }
  const poses = shareFan(1);
  const [light, art] = await Promise.all([lightOf(cover ? [cover] : [], 0.72), coverArt(game.title, cover, poses[0])]);
  return toJpeg(canvas(backdrop(light) + box(W, H, 'fill="url(#veil)"') + fanOfCovers([art], poses, [0], RADIUS), fanDefs(poses[0], RADIUS) + veil));
}

const veil = radial("veil", 0, 0, 1, [[0, "#06060a", 0], [1, "#06060a", 0.72]], `gradientTransform="translate(${W / 2} ${H * 0.45}) scale(${W * 0.7} ${H * 0.75})"`);

const middleLast = (count: number) => Array.from({ length: count }, (_, index) => index).sort((a, b) => Math.abs(b - (count - 1) / 2) - Math.abs(a - (count - 1) / 2));

export async function renderList(list: ShareList): Promise<Buffer> {
  const images = await loadCovers(list.covers, 400);
  const poses = shareFan(list.covers.length);
  const [light, arts] = await Promise.all([lightOf(found(images), 0.72), Promise.all(list.covers.map((cover, index) => coverArt(cover.title, images[index], poses[index])))]);
  const size = poses[0] ?? { width: 1, height: 1 };
  return toJpeg(canvas(backdrop(light) + box(W, H, 'fill="url(#veil)"') + fanOfCovers(arts, poses, middleLast(poses.length), RADIUS), fanDefs(size, RADIUS) + veil));
}

const CUT = 96;

async function profileBand(profile: ShareProfile): Promise<{ content: string; defs: string }> {
  const palette = coverPalette(profile.theme);
  const sources = await Promise.all(profile.panels.map((panel) => loadShareImage(panel.url, 400)));
  const panels = profile.panels.flatMap((panel, index) => (sources[index] ? [{ panel, image: sources[index] }] : []));
  if (!panels.length) return blankBand(profile, palette.accent);
  const band = { width: W, height: H, cut: CUT, leans: backdropLeans(panels.length, profile.id, profile.cuts) };
  const drawn = await Promise.all(
    panels.map(async ({ panel, image }, index) => {
      const frame = backdropPanelFrame(band, index);
      const outline = backdropPanelOutline(band, index).map(({ x, y }) => `${x.toFixed(1)},${y}`).join(" ");
      const matrix = (dim?: number) => coverColorMatrix(coverGrade(panel.look, light, palette.accent), dim).map((value) => value.toFixed(4)).join(" ");
      const light = panel.light ?? (await luminance(image));
      const gaps = backdropLeavesGaps(panel.framing.zoom);
      const rect = gaps ? backdropWholeRect(frame, image, panel.framing, CUT) : backdropCoverRect(frame, image, panel.framing);
      const back = backdropBackRect(frame, image);
      const art = await whole(image, Math.min(W, rect.width));
      return {
        defs:
          `<clipPath id="panel-${index}"><polygon points="${outline}"/></clipPath>` +
          `<filter id="tone-${index}" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"><feColorMatrix type="matrix" values="${matrix()}"/></filter>` +
          (gaps
            ? `<filter id="back-${index}" color-interpolation-filters="sRGB" x="0" y="0" width="1" height="1"><feColorMatrix type="matrix" values="${matrix(BACKDROP_GAPS_DIM)}"/><feGaussianBlur stdDeviation="${BACKDROP_GAPS_BLUR * 2}"/></filter>`
            : ""),
        content:
          `<polygon points="${outline}" transform="translate(-8 0)" fill="#000" fill-opacity="0.6" filter="url(#seam)"/>` +
          `<g clip-path="url(#panel-${index})">${box(W, H, 'fill="#0b1c22"')}<g transform="translate(${frame.left.toFixed(1)} 0)">` +
          (gaps ? picture(art, back.x, back.y, back.width, back.height, `filter="url(#back-${index})"`) : "") +
          `${picture(art, rect.x, rect.y, rect.width, rect.height, `filter="url(#tone-${index})"`)}</g></g>`,
      };
    }),
  );
  return { content: drawn.map(({ content }) => content).join(""), defs: drawn.map(({ defs }) => defs).join("") + blur("seam", 12) };
}

async function luminance(image: SourceImage): Promise<number | null> {
  const { width, height } = COVER_SAMPLE_READ;
  return coverToneOfPixels(await grayTone(image, COVER_SAMPLE_READ), width, height)?.luminance ?? null;
}

function blankBand(profile: ShareProfile, accent: string): { content: string; defs: string } {
  const tone = coverGrade(profile.whole, null, accent).tone;
  const color = tone ? backdropToneColor(tone, accent) : "hsl(0, 0%, 50%)";
  const shades = [0.5, 0.82, 0.62, 1, 0.55];
  const band = { width: W, height: H, cut: CUT, leans: backdropLeans(shades.length, profile.id) };
  return {
    defs: linear("blank", [[0, color, 0.95], [0.85, color, 0.38]], 'x1="0" y1="0" x2="0.3" y2="1"') + blur("seam", 12),
    content:
      box(W, H, 'fill="hsl(198, 20%, 9%)"') +
      shades
        .map((shade, index) => {
          const outline = backdropPanelOutline(band, index).map(({ x, y }) => `${x.toFixed(1)},${y}`).join(" ");
          return `<polygon points="${outline}" fill="hsl(198, 20%, 9%)"/><polygon points="${outline}" fill="url(#blank)" fill-opacity="${shade}"/>`;
        })
        .join(""),
  };
}

async function portrait(profile: ShareProfile): Promise<string> {
  const { x, y, radius, ring } = sharePortrait;
  const size = { width: radius * 2, height: radius * 2 };
  const photo = await loadShareImage(profile.avatar?.url);
  const face = photo && (await cropped(photo, profile.avatar?.crop ?? null, { width: 480, height: 480 }).catch(() => null));
  const letters = face ? null : await drawText(initials(profile.name), 112, "#d6d6de");
  const inside = face
    ? picture(face, x - radius, y - radius, size.width, size.height)
    : letters
      ? picture(letters, x - letters.width / 2, y - letters.height / 2, letters.width, letters.height)
      : `<circle cx="${x}" cy="${y - 38}" r="56" fill="#d6d6de"/><ellipse cx="${x}" cy="${y + 128}" rx="104" ry="92" fill="#d6d6de"/>`;
  return (
    `<circle cx="${x}" cy="${y + 10}" r="${radius + ring}" fill="#000" fill-opacity="0.7" filter="url(#shadow)"/>` +
    `<circle cx="${x}" cy="${y}" r="${radius + ring}" fill="#0a0a0e"/>` +
    `<g clip-path="url(#portrait)">${`<circle cx="${x}" cy="${y}" r="${radius}" fill="#3a3a46"/>`}${inside}</g>`
  );
}

export async function renderProfile(profile: ShareProfile): Promise<Buffer> {
  const poses = sharePortraitFan(profile.favorites.length);
  const images = await loadCovers(profile.favorites, 400);
  const [band, face, arts] = await Promise.all([
    profileBand(profile),
    portrait(profile),
    Promise.all(profile.favorites.map((cover, index) => coverArt(cover.title, images[index], poses[index]))),
  ]);
  const { x, y, radius } = sharePortrait;
  return toJpeg(
    canvas(
      band.content + box(W, H, 'fill="url(#dusk)"') + fanOfCovers(arts, poses, middleLast(poses.length), 12) + face,
      band.defs +
        fanDefs(poses[0] ?? { width: 1, height: 1 }, 12) +
        `<clipPath id="portrait"><circle cx="${x}" cy="${y}" r="${radius}"/></clipPath>` +
        linear("dusk", [[0.2, "#0a0a0e", 0.05], [0.88, "#0a0a0e", 0.9]]),
    ),
  );
}

export async function renderClub(club: PublicClubCard): Promise<Buffer> {
  const photo = await loadShareImage(club.picture?.url);
  const side = 470;
  const mark = photo && (await cropped(photo, club.picture?.crop ?? null, { width: side * 2, height: side * 2 }).catch(() => null));
  if (!photo || !mark) return toJpeg(clubArtSvg(club.art).replace("<svg ", `<svg width="${W}" height="${H}" `));
  const pose = { width: side, height: side, x: (W - side) / 2, y: (H - side) / 2, tilt: 0 };
  const light = await lightOf([photo], 0.8);
  const shadow = `<g transform="translate(0 20)" filter="url(#shadow)">${box(side, side, 'rx="96" fill="#000" fill-opacity="0.6"')}</g>`;
  return toJpeg(
    canvas(
      backdrop(light) + posed(pose, `${shadow}<g clip-path="url(#mark)">${picture(mark, 0, 0, side, side)}</g>`),
      `<clipPath id="mark">${box(side, side, 'rx="96"')}</clipPath>${blur("shadow", 30)}`,
    ),
  );
}

