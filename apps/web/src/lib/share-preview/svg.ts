import {
  BRAND_BUBBLE,
  BRAND_BUTTONS,
  BRAND_HALF,
  BRAND_INK,
  BRAND_SHAPE,
  coverFit,
  SHARE_IMAGE_SIZE,
  themeTokenDefaults,
  type FrameSize,
} from "@clube-do-jogo/domain";
import type { SharePose } from "./composition";

export interface EmbeddedImage extends FrameSize {
  uri: string;
}

export type CoverArt = { kind: "image"; image: EmbeddedImage; aspect: number } | { kind: "blank"; hue: number; title: EmbeddedImage | null };

const { width: W, height: H } = SHARE_IMAGE_SIZE;
const PLATE = String(themeTokenDefaults.colors["bg-3"]);
const n = (value: number) => String(Math.round(value * 1000) / 1000);

export const box = (width: number, height: number, attributes = "") => `<rect width="${n(width)}" height="${n(height)}" ${attributes}/>`;

export const picture = (image: EmbeddedImage, x: number, y: number, width: number, height: number, attributes = "") =>
  `<image href="${image.uri}" x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" preserveAspectRatio="xMidYMid slice" ${attributes}/>`;

export const canvas = (content: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${content}</svg>`;

export const linear = (id: string, stops: ReadonlyArray<readonly [number, string, number]>, vector = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${vector}>${gradientStops(stops)}</linearGradient>`;

export const radial = (id: string, x: number, y: number, radius: number, stops: ReadonlyArray<readonly [number, string, number]>, transform = "") =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(x)}" cy="${n(y)}" r="${n(radius)}" ${transform}>${gradientStops(stops)}</radialGradient>`;

const gradientStops = (stops: ReadonlyArray<readonly [number, string, number]>) =>
  stops.map(([at, color, opacity]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`).join("");

export const blur = (id: string, deviation: number) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n(deviation)}"/></filter>`;

export const coverDefs = ({ width, height }: FrameSize, radius: number) =>
  `<clipPath id="cover">${box(width, height, `rx="${n(radius)}"`)}</clipPath>` +
  linear("plate", [[0, "#000", 0.45], [0.5, "#fff", 0.06], [1, "#000", 0.45]]) +
  linear("sheen", [[0, "#fff", 0.1], [0.3, "#fff", 0]]) +
  linear("fall", [[0, "#000", 0.5], [0.14, "#000", 0]]) +
  linear("floor", [[0, "#fff", 0.09], [0.7, "#fff", 0]]);

function containedCover(image: EmbeddedImage, aspect: number, { width, height }: FrameSize) {
  const tall = width / aspect;
  const top = (height - tall) / 2;
  const at = (y: number, content: string) => `<g transform="translate(0 ${n(y)})">${content}</g>`;
  return (
    box(width, height, `fill="${PLATE}"`) +
    box(width, height, 'fill="url(#plate)"') +
    picture(image, 0, top, width, tall) +
    at(top, box(width, tall, 'fill="url(#sheen)"') + box(width, 1.5, 'fill="#fff" fill-opacity="0.4"')) +
    at(top + tall, box(width, top, 'fill="url(#fall)"') + box(width, top, 'fill="url(#floor)"'))
  );
}

function blankCover(art: Extract<CoverArt, { kind: "blank" }>, { width, height }: FrameSize, id: string) {
  const title = art.title;
  return (
    `<defs>${linear(id, [[0, `hsl(${art.hue}, 30%, 26%)`, 1], [1, `hsl(${art.hue}, 15%, 9%)`, 1]], 'x1="0" y1="0" x2="0.6" y2="1"')}</defs>` +
    box(width, height, `fill="url(#${id})"`) +
    (title ? picture(title, (width - title.width) / 2, (height - title.height) / 2, title.width, title.height) : "")
  );
}

export function coverTile(art: CoverArt, size: FrameSize, id: string): string {
  const inner =
    art.kind === "blank"
      ? blankCover(art, size, id)
      : coverFit(art.aspect) === "contain"
        ? containedCover(art.image, art.aspect, size)
        : picture(art.image, 0, 0, size.width, size.height);
  return `<g clip-path="url(#cover)">${inner}${box(size.width, size.height, 'rx="14" fill="none" stroke="#fff" stroke-opacity="0.14" stroke-width="3"')}</g>`;
}

export function posed(pose: SharePose, content: string): string {
  return `<g transform="translate(${n(pose.x)} ${n(pose.y)}) rotate(${n(pose.tilt)} ${n(pose.width / 2)} ${n(pose.height / 2)})">${content}</g>`;
}

export function fanOfCovers(covers: readonly CoverArt[], poses: readonly SharePose[], order: readonly number[], radius: number): string {
  return order
    .map((index) => {
      const pose = poses[index];
      const shadow = `<g transform="translate(0 20)" filter="url(#shadow)">${box(pose.width, pose.height, `rx="${radius}" fill="#000" fill-opacity="0.62"`)}</g>`;
      return posed(pose, shadow + coverTile(covers[index], pose, `blank-${index}`));
    })
    .join("");
}

export const fanDefs = (size: FrameSize, radius: number) => coverDefs(size, radius) + blur("shadow", 26);

export function brandMark(size: number, x: number, y: number): string {
  const { outline, radius, offset } = BRAND_SHAPE;
  const scale = size / (BRAND_HALF * 2);
  return (
    `<g transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})">` +
    `<path d="${BRAND_BUBBLE}" transform="translate(0 36)" fill="#000" fill-opacity="0.7" stroke="#000" stroke-opacity="0.7" stroke-width="${outline * 2}" filter="url(#lift)"/>` +
    `<path d="${BRAND_BUBBLE}" fill="#fff" stroke="#fff" stroke-width="${outline * 2}" stroke-linejoin="round"/>` +
    `<path d="${BRAND_BUBBLE}" fill="${BRAND_INK}"/>` +
    BRAND_BUTTONS.map((button) => `<circle cx="${button.x * offset}" cy="${button.y * offset}" r="${radius}" fill="${button.color}"/>`).join("") +
    "</g>"
  );
}
