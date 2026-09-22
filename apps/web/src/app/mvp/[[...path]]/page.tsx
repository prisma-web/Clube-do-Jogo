import { notFound } from "next/navigation";
import { CatalogMvp } from "@/components/catalog-mvp/catalog-mvp";

export default async function LocalCatalogPage({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.LOCAL_CATALOG_MVP !== "true"
  )
    notFound();
  const { path = ["catalog"] } = await params;
  const view = path[0];
  if (view === "game" && path.length === 2 && /^[a-f0-9-]{36}$/i.test(path[1]))
    return <CatalogMvp key={path[1]} view="game" gameId={path[1]} />;
  if (path.length !== 1 || !["catalog", "library", "club"].includes(view))
    notFound();
  return (
    <CatalogMvp key={view} view={view as "catalog" | "library" | "club"} />
  );
}
