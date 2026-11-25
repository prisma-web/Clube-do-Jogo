import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { localCatalogEnabled } from "@/lib/local-catalog";
import { fileCatalogId } from "@/lib/file-catalog";
import { StudioCovers } from "@/components/catalog-mvp/studio-covers";
import { StudioDashboard } from "@/components/catalog-mvp/studio-dashboard";
import { StudioGame } from "@/components/catalog-mvp/studio-game";
import { StudioGames } from "@/components/catalog-mvp/studio-games";
import { StudioRequests } from "@/components/catalog-mvp/studio-requests";
import { Unavailable } from "@/components/catalog-mvp/studio-shell";
import { parseFilters } from "@/components/catalog-mvp/studio-model";

export const metadata: Metadata = {
  title: "Catálogo · Estúdio local",
  robots: { index: false, follow: false },
};

const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;

/** Internal catalog studio: development only, local data only, localhost only. */
export default async function CatalogStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // `next dev` only, never a local preview build: the constant NODE_ENV test also drops the studio
  // (and its file-system code) from production bundles.
  if (
    process.env.NODE_ENV !== "development" ||
    !localCatalogEnabled() ||
    !localHost.test((await headers()).get("host") || "")
  )
    notFound();
  const { path = ["catalog"] } = await params;
  const [view] = path;
  // The pilot's library/club toys were retired; old bookmarks land on the overview.
  if (path.length === 1 && ["library", "club"].includes(view)) redirect("/mvp/catalog");
  const filters = parseFilters(await searchParams);
  try {
    if (path.length === 1 && view === "catalog") return await StudioDashboard();
    if (path.length === 1 && view === "games") return await StudioGames({ filters });
    if (path.length === 1 && view === "covers") return await StudioCovers();
    if (path.length === 1 && view === "requests") return await StudioRequests();
    if (path.length === 2 && view === "game" && fileCatalogId(path[1]))
      return await StudioGame({ id: path[1].toLowerCase(), filters });
  } catch (error) {
    unstable_rethrow(error);
    return <Unavailable error={error} />;
  }
  notFound();
}
