import { catalogDatabase, catalogDatabaseUrl, catalog } from "@/lib/catalog";
import { cfBackend } from "@/lib/cf-backend";
import { localDevelopment, localPreviewBuild } from "@/lib/local-preview";

function localLoginHealth() {
  if (cfBackend) return `${cfBackend.apiUrl}/health`;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl !== "http://127.0.0.1:54381" && !(localPreviewBuild() && supabaseUrl))
    throw new Error("Local auth required");
  return new URL("/auth/v1/health", supabaseUrl);
}

export async function GET(request: Request) {
  const local = localDevelopment() && process.env.CATALOG_SOURCE === "local-file";
  if (new URL(request.url).searchParams.get("ready") === "1") {
    try {
      if (local) {
        await catalog.search("", { limit: 1 });
        const auth = await fetch(localLoginHealth(), {
          signal: AbortSignal.timeout(3000),
        });
        if (!auth.ok) throw new Error("Auth unavailable");
      } else await (await catalogDatabase()).query("SELECT 1");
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
      catalogConfigured: local || Boolean(await catalogDatabaseUrl()),
      billingEnabled: process.env.BILLING_ENABLED === "true",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
