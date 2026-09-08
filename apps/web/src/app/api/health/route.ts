import { catalogDatabase } from "@/lib/catalog";
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("ready") === "1") {
    try {
      await catalogDatabase().query("SELECT 1");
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
      catalogConfigured: Boolean(process.env.CATALOG_DATABASE_URL),
      billingEnabled: process.env.BILLING_ENABLED === "true",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
