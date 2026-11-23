import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import {
  fileCatalogScreenshotHash,
  fileCatalogScreenshots,
  readFileCatalogScreenshot,
} from "@/lib/file-catalog";
import {
  localCatalogEnabled,
  localCatalogDirectory,
  localGameId,
  readLocalCatalog,
} from "@/lib/local-catalog";
import { contactSheetParts } from "@/components/catalog-mvp/studio-model";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A Refino LLM contact sheet, strictly inside <data>/review/runs. */
async function readContactSheet(run: string, file: string) {
  if (!contactSheetParts(run, file)) return null;
  const root = await realpath(resolve(localCatalogDirectory(), "review", "runs"));
  const expected = resolve(root, run, "contact-sheets", file);
  if (!expected.startsWith(root + sep) || (await realpath(expected)) !== expected)
    return null;
  const info = await stat(expected);
  if (!info.isFile() || info.size > 5_000_000) return null;
  return readFile(expected);
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
      request.headers.get("host") || "",
    )
  )
    return new Response(null, { status: 404 });
  if (
    !localCatalogEnabled() ||
    !["127.0.0.1", "localhost", "[::1]"].includes(new URL(request.url).hostname)
  )
    return new Response(null, { status: 404 });
  const parts = (await params).path || [];
  const sheet = parts.length === 3 && parts[0] === "review-sheet";
  const cover = parts.length === 2 && parts[1] === "cover";
  const screenshot =
    parts.length === 3 &&
    parts[1] === "screenshots" &&
    fileCatalogScreenshotHash(parts[2]);
  // The real app uses its authenticated search/discover APIs, not this internal
  // acquisition report. Only the isolated studio needs snapshot JSON and sheets.
  if (process.env.LOCAL_CATALOG_MVP !== "true" && !cover && !screenshot)
    return new Response(null, { status: 404 });
  if (sheet) {
    try {
      const image = await readContactSheet(parts[1], parts[2]);
      return image
        ? new Response(image, {
            headers: {
              "Content-Type": "image/webp",
              "Cache-Control": "private, max-age=31536000, immutable",
              "X-Content-Type-Options": "nosniff",
            },
          })
        : new Response(null, { status: 404 });
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  if (
    (parts.length > 1 && !cover && !screenshot) ||
    (parts[0] && !localGameId(parts[0]))
  )
    return new Response(null, { status: 404 });
  try {
    const { games, stats } = await readLocalCatalog();
    // Studio pages render server-side; the index only reports the snapshot (also the health check).
    if (!parts.length)
      return Response.json(
        { stats, games: games.length },
        { headers: { "Cache-Control": "no-store" } },
      );
    const game = games.find((g) => g.id === parts[0]);
    if (!game) return new Response(null, { status: 404 });
    if (parts.length === 1)
      return Response.json(
        {
          ...game,
          // A new snapshot must not leave a replaced image stuck in browser cache.
          image_url: game.image_url
            ? `/api/local-catalog/${game.id}/cover?v=${encodeURIComponent(String(stats.updatedAt))}`
            : null,
          screenshot_urls: fileCatalogScreenshots(game),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    if (cover && !game.image_url) return new Response(null, { status: 404 });
    const image = screenshot
      ? await readFileCatalogScreenshot(localCatalogDirectory(), game, parts[2])
      : await readFile(
          resolve(localCatalogDirectory(), "covers", game.id + ".webp"),
        );
    if (!image) return new Response(null, { status: 404 });
    return new Response(image, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": screenshot
          ? "private, max-age=31536000, immutable"
          : "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" &&
      (cover || screenshot)
    )
      return new Response(null, { status: 404 });
    console.error(
      "Local catalog unavailable:",
      error instanceof Error ? error.message : "unknown error",
    );
    return Response.json(
      {
        error:
          "Catálogo local indisponível. Execute a preparação do lote ou consulte o worker.",
      },
      { status: 503 },
    );
  }
}
