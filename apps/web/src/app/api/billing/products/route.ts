import { THEME_PRICE } from "@clube-do-jogo/domain";

export async function GET() {
  const enabled =
    process.env.BILLING_ENABLED === "true" && !!process.env.STRIPE_SECRET_KEY;
  return Response.json(
    {
      enabled,
      themes: THEME_PRICE,
      premium: enabled
        ? [1, 3, 6, 12]
            .map((months) => ({
              months,
              priceCents: Number(process.env[`PREMIUM_${months}_MONTHS_CENTS`]),
            }))
            .filter(
              (p) => Number.isSafeInteger(p.priceCents) && p.priceCents > 0,
            )
        : [],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
