import { BRAND_INK, BRAND_SLOT_COLORS } from "@clube-do-jogo/domain";
import { LANDING_HEADLINE, LANDING_INK } from "@/lib/landing";
import { SHARE_FONTS } from "./fonts";

export const LANDING_CARD = {
  ground: BRAND_INK,
  circles: [
    { cx: 1166, cy: 34, r: 131, fill: BRAND_SLOT_COLORS[0] },
    { cx: 949, cy: 642, r: 101, fill: BRAND_SLOT_COLORS[2] },
  ],
  mark: { size: 210, inset: 68, gap: 52 },
  face: "display",
  font: SHARE_FONTS.display,
  size: 56,
  lineGap: 10,
  lines: [
    { text: LANDING_HEADLINE[0], color: LANDING_INK },
    { text: LANDING_HEADLINE[1], color: BRAND_SLOT_COLORS[3] },
  ],
} as const;
