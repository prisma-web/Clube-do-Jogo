import { spawn } from "node:child_process";
import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import {
  fileCatalogCoverUrl,
  fileCatalogEditions,
  fileCatalogScreenshotHash,
  fileCatalogScreenshots,
  readFileCatalogEdition,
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

const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;
const localRequest = (request: Request) =>
  localHost.test(request.headers.get("host") || "") &&
  localCatalogEnabled() &&
  ["127.0.0.1", "localhost", "[::1]"].includes(new URL(request.url).hostname);

/**
 * A dev preview opened from another of the developer's devices (a phone over Tailscale) may read
 * images only: covers and screenshots. Its host must be listed in NEXT_ALLOWED_DEV_ORIGINS, the same
 * list `next dev` uses; writes and the studio's JSON stay localhost-only.
 */
const devPreviewImageRequest = (request: Request) => {
  if (process.env.NODE_ENV !== "development" || !localCatalogEnabled()) return false;
  const hosts = (process.env.NEXT_ALLOWED_DEV_ORIGINS || "").split(",").map((host) => host.trim()).filter(Boolean);
  // `next dev` reports request.url on localhost; the Host header carries the device's address.
  return hosts.includes((request.headers.get("host") || "").replace(/:\d{1,5}$/, ""));
};

/** The single writer for synopsis reviews: same lock, atomic write and audit as the CLI. */
function runSynopsisReview(payload: Record<string, unknown>) {
  const script = resolve(
    process.env.CATALOG_SCRIPTS_DIR || resolve(process.cwd(), "../../scripts/catalog-mvp"),
    "synopsis-i18n.mjs",
  );
  return new Promise<{ code: number | null; stdout: string }>((accept, reject) => {
    const child = spawn(
      process.execPath,
      ["--max-old-space-size=512", script, "review", "--stdin", "--actor", "studio", "--dir", localCatalogDirectory()],
      {
        stdio: ["pipe", "pipe", "pipe"],
        // Explicit allowlist: no Supabase or other app secrets reach the child.
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH || "", HOME: process.env.HOME || "" },
      },
    );
    let stdout = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), 30_000);
    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk).slice(-200_000);
    });
    child.stderr.on("data", () => {});
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      accept({ code, stdout });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

/**
 * POST /api/local-catalog/<id>/synopsis { language, action: approve|reject|edit, text?, note?, expected? }
 * Local studio only: localhost, LOCAL_CATALOG_MVP, same-origin JSON (a cross-site form cannot send it).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  if (!localRequest(request) || process.env.LOCAL_CATALOG_MVP !== "true")
    return new Response(null, { status: 404 });
  const parts = (await params).path || [];
  if (parts.length !== 2 || parts[1] !== "synopsis" || !localGameId(parts[0]))
    return new Response(null, { status: 404 });
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const originHost = (() => {
    try {
      return origin ? new URL(origin).host : null;
    } catch {
      return "invalid";
    }
  })();
  if (
    (origin && originHost !== request.headers.get("host")) ||
    (site && site !== "same-origin") ||
    !(request.headers.get("content-type") || "").startsWith("application/json")
  )
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  const raw = await request.text();
  if (raw.length > 16_000)
    return Response.json({ ok: false, error: "payload_too_large" }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const pick = (key: string) =>
    typeof body[key] === "string" ? (body[key] as string) : undefined;
  try {
    const { code, stdout } = await runSynopsisReview({
      id: parts[0].toLowerCase(),
      language: pick("language"),
      action: pick("action"),
      text: pick("text"),
      note: pick("note"),
      expected: pick("expected"),
    });
    const result = JSON.parse(stdout.trim().split("\n").at(-1) || "{}") as {
      ok?: boolean;
      status?: number;
      error?: string;
    };
    if (code === 0 && result.ok)
      return Response.json(result, { headers: { "Cache-Control": "no-store" } });
    return Response.json(
      { ok: false, error: result.error || "review_failed" },
      { status: result.status || 500 },
    );
  } catch (error) {
    console.error(
      "Synopsis review failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return Response.json({ ok: false, error: "review_failed" }, { status: 500 });
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path?: string[] }> },
) {
  const local = localRequest(request);
  if (!local && !devPreviewImageRequest(request)) return new Response(null, { status: 404 });
  const parts = (await params).path || [];
  const sheet = parts.length === 3 && parts[0] === "review-sheet";
  const cover = parts.length === 2 && parts[1] === "cover";
  const screenshot =
    parts.length === 3 &&
    parts[1] === "screenshots" &&
    fileCatalogScreenshotHash(parts[2]);
  if (!local && !cover && !screenshot) return new Response(null, { status: 404 });
  // One edition cover of a paired release: /<id>/cover?edition=<hash | position>.
  // It shares the cover path so the proxy rules for covers apply unchanged.
  const editionKey = cover ? new URL(request.url).searchParams.get("edition") : null;
  if (editionKey !== null && !fileCatalogScreenshotHash(editionKey) && !/^[0-4]$/.test(editionKey))
    return new Response(null, { status: 404 });
  const edition = editionKey !== null;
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
            ? fileCatalogCoverUrl(game, String(stats.updatedAt))
            : null,
          editions: fileCatalogEditions(game).map(({ title, cover }) => ({ title, cover })),
          screenshot_urls: fileCatalogScreenshots(game),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    if (cover && !edition && !game.image_url) return new Response(null, { status: 404 });
    const image = screenshot
      ? await readFileCatalogScreenshot(localCatalogDirectory(), game, parts[2])
      : edition
        ? await readFileCatalogEdition(localCatalogDirectory(), game, editionKey!)
        : await readFile(
            resolve(localCatalogDirectory(), "covers", game.id + ".webp"),
          );
    if (!image) return new Response(null, { status: 404 });
    // Hash-addressed files never change; a position can point at another edition later.
    const immutable = screenshot || (edition && editionKey!.length === 64);
    return new Response(image, {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": immutable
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
