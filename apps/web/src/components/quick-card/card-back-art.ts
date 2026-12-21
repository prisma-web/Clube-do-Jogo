import { BRAND_BUTTONS, quickCardBackArtSvg, quickCardBackMarkSvg, quickCardBubbleSvg, quickCardButtonSvg } from "@clube-do-jogo/domain";

function dataUri(svg: string) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " "))}")`;
}

export const CARD_BACK_ART = dataUri(quickCardBackArtSvg());
export const CARD_BACK_MARK = dataUri(quickCardBackMarkSvg());
export const CARD_BUBBLE = dataUri(quickCardBubbleSvg());
export const CARD_BUTTONS = BRAND_BUTTONS.map((_, slot) => dataUri(quickCardButtonSvg(slot)));
