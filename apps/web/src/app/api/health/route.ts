import { catalogDatabase, catalog } from "@/lib/catalog";
import { localDevelopment, localPreviewBuild } from "@/lib/local-preview";
export async function GET(request: Request) {
  const local = localDevelopment() && process.env.CATALOG_SOURCE === "local-file";
  if (new URL(request.url).searchParams.get("ready") === "1") {
    try {
      if (local) {
        await catalog.search("", { limit: 1 });
        // The local Supabase; a preview build reaches the same one through its tailnet address.
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        if (supabaseUrl !== "http://127.0.0.1:54381" && !(localPreviewBuild() && supabaseUrl))
          throw new Error("Local auth required");
        const auth = await fetch(new URL("/auth/v1/health", supabaseUrl), {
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
