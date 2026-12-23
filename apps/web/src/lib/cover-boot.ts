import { containAbove } from "@clube-do-jogo/domain";

function frameCover(event: { target: unknown }, limit: number) {
  const image = event.target as HTMLImageElement;
  const frame = image.closest<HTMLElement>("[data-cover]");
  if (image.className !== "ui-cover-art" || frame?.dataset.cover !== "pending") return;
  const aspect = image.naturalWidth / image.naturalHeight;
  frame.dataset.cover = aspect > limit ? "contain" : "cover";
  if (aspect > limit) frame.style.setProperty("--cover-aspect", String(aspect));
}

export const coverBootScript = `document.addEventListener("load",function(e){(${frameCover})(e,${containAbove()})},true)`;
