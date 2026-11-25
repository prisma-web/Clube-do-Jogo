import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { localCatalogEnabled } from "@/lib/local-catalog";

/** "Refino LLM" is now a filter of the catalog studio list. */
export default async function LocalReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (
    // `next dev` only (constant: production bundles drop the studio).
    process.env.NODE_ENV !== "development" ||
    !localCatalogEnabled() ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
      (await headers()).get("host") || "",
    )
  )
    notFound();
  const { q } = await searchParams;
  const query = new URLSearchParams({ llm: "reviewed" });
  if (typeof q === "string" && q) query.set("q", q.slice(0, 120));
  redirect(`/mvp/games?${query}`);
}
