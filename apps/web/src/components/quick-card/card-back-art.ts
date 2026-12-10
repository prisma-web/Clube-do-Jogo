import { quickCardBackArtSvg, quickCardBackMarkSvg } from "@clube-do-jogo/domain";

function dataUri(svg: string) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " "))}")`;
}

export const CARD_BACK_ART = dataUri(quickCardBackArtSvg());
export const CARD_BACK_MARK = dataUri(quickCardBackMarkSvg());
