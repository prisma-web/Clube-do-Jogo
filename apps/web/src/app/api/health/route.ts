import { catalogDatabase, catalog } from "@/lib/catalog";
export async function GET(request: Request) {
  const local =
    process.env.NODE_ENV === "development" &&
    process.env.CATALOG_SOURCE === "local-file";
  if (new URL(request.url).searchParams.get("ready") === "1") {
    try {
      if (local) {
        await catalog.search("", { limit: 1 });
        if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54381")
          throw new Error("Local auth required");
        const auth = await fetch("http://127.0.0.1:54381/auth/v1/health", {
          signal: AbortSignal.timeout(3000),
        });
        if (!auth.ok) throw new Error("Auth unavailable");
      } else await catalogDatabase().query("SELECT 1");
      return Response.json(
        { status: "ready" },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return Response.json(
        { status: "unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  }
  return Response.json(
    {
      status: "ok",
      catalogConfigured: local || Boolean(process.env.CATALOG_DATABASE_URL),
      billingEnabled: process.env.BILLING_ENABLED === "true",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
