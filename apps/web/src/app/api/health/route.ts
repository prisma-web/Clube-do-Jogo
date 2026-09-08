export async function GET() {
  return Response.json(
    {
      status: "ok",
      catalogConfigured: Boolean(process.env.CATALOG_DATABASE_URL),
      billingEnabled: process.env.BILLING_ENABLED === "true",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
