// Cover presentation shared by the local catalog adapter (server) and GameCover (client).
//
// A local cover URL may carry two optional hints in its query string, so every existing
// <GameCover src={game.image_url} /> renders the right layout without a new prop and
// without waiting for the image to load:
//   editions=N   the entry is a paired release with N edition covers (2 to 5), served by
//                the same route at /api/local-catalog/<id>/cover?edition=<index>
//   fit=contain  the art is landscape or square: show it whole over a blurred copy
// Consumers that ignore the hints simply get the main cover.

export const MIN_EDITIONS = 2;
export const MAX_EDITIONS = 5;

export type CoverOrientation = "vertical" | "horizontal" | "square" | "unknown";
export type CoverHints = { id: string; version: string | null; editions: number; contain: boolean };

/** Portrait needs 15% more height than width; landscape the reverse; the rest is square. */
export function coverOrientation(width?: number | null, height?: number | null): CoverOrientation {
  if (!(Number(width) > 0 && Number(height) > 0)) return "unknown";
  if (Number(height) > Number(width) * 1.15) return "vertical";
  return Number(width) > Number(height) * 1.15 ? "horizontal" : "square";
}

/**
 * Art wider than ~5:6 loses its logo when a portrait frame crops it, so it is shown whole.
 * Box art down to 3:4 keeps the plain `object-cover` framing.
 */
export const shouldContain = (width: number, height: number) =>
  width > 0 && height > 0 && width / height > 0.82;

const LOCAL_COVER = /^\/api\/local-catalog\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/cover(?:\?([^#]*))?$/i;

export function localCoverUrl(
  id: string,
  options: { version?: string | number | null; editions?: number; contain?: boolean } = {},
) {
  const query = new URLSearchParams();
  if (options.version !== undefined && options.version !== null) query.set("v", String(options.version));
  const editions = Math.min(MAX_EDITIONS, Math.trunc(Number(options.editions) || 0));
  if (editions >= MIN_EDITIONS) query.set("editions", String(editions));
  else if (options.contain) query.set("fit", "contain");
  const text = query.toString();
  return `/api/local-catalog/${id}/cover${text ? `?${text}` : ""}`;
}

/** Hints of a local cover URL; null for any other source (remote art, placeholders). */
export function parseLocalCover(src: unknown): CoverHints | null {
  if (typeof src !== "string") return null;
  const match = LOCAL_COVER.exec(src);
  if (!match) return null;
  const query = new URLSearchParams(match[2] || "");
  const editions = Number(query.get("editions"));
  return {
    id: match[1].toLowerCase(),
    version: query.get("v"),
    editions: Number.isInteger(editions) && editions >= MIN_EDITIONS && editions <= MAX_EDITIONS ? editions : 0,
    contain: query.get("fit") === "contain",
  };
}

export function editionCoverUrls(hints: CoverHints) {
  const version = hints.version ? `&v=${encodeURIComponent(hints.version)}` : "";
  return Array.from({ length: hints.editions }, (_, index) => `/api/local-catalog/${hints.id}/cover?edition=${index}${version}`);
}

export type PackSlice = {
  /** clip-path polygon, in percentages of the frame. */
  polygon: string;
  /** Horizontal center of the slice: the edition cover is centered here. */
  center: number;
  /** Minimum cover width so it fills the slanted slice at any frame ratio. */
  minWidth: number;
};
export type PackGeometry = { slices: PackSlice[]; separators: Array<{ top: number; bottom: number }> };

/**
 * N slanted slices side by side. Inner edges lean the same way (top to the right), so the
 * slices read as covers fanned in one pack. The lean shrinks as the pack grows.
 */
export function packGeometry(count: number): PackGeometry {
  const n = Math.max(MIN_EDITIONS, Math.min(MAX_EDITIONS, Math.trunc(count)));
  const lean = n === 2 ? 9 : n === 3 ? 7 : n === 4 ? 5.5 : 4.5;
  const round = (value: number) => Math.round(value * 100) / 100;
  const edge = (index: number) => {
    if (index === 0) return { top: 0, bottom: 0 };
    if (index === n) return { top: 100, bottom: 100 };
    const x = (index / n) * 100;
    return { top: round(x + lean), bottom: round(x - lean) };
  };
  const slices = Array.from({ length: n }, (_, index) => {
    const left = edge(index), right = edge(index + 1);
    return {
      polygon: `polygon(${left.top}% 0, ${right.top}% 0, ${right.bottom}% 100%, ${left.bottom}% 100%)`,
      center: round((left.top + right.top + left.bottom + right.bottom) / 4),
      minWidth: round(Math.max(right.top, right.bottom) - Math.min(left.top, left.bottom)),
    };
  });
  return { slices, separators: Array.from({ length: n - 1 }, (_, index) => edge(index + 1)) };
}
