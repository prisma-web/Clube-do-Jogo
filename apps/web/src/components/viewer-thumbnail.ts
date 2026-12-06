export type Crop = { x: number; y: number; radius: number };
type Size = { width: number; height: number };
type Box = Size & { left: number; top: number };

const MIN_VISIBLE = 0.3;

export function thumbnailFlight(image: Size, frame: Size, stage: Size, thumb: Box, radius: number) {
  const fit = Math.min(1, frame.width / image.width, frame.height / image.height);
  const width = image.width * fit;
  const height = image.height * fit;
  const scale = Math.max(thumb.width / width, thumb.height / height);
  const crop: Crop = {
    x: Math.max(0, (width - thumb.width / scale) / 2),
    y: Math.max(0, (height - thumb.height / scale) / 2),
    radius: radius / scale,
  };
  return {
    x: thumb.left + thumb.width / 2 - stage.width / 2,
    y: thumb.top + thumb.height / 2 - stage.height / 2,
    scale,
    crop,
  };
}

export function findThumbnail(images: readonly string[], index: number): HTMLImageElement | null {
  const url = images[index];
  const matches = Array.from(document.images).filter(
    (image) =>
      !image.closest("[data-image-viewer]") &&
      (image.getAttribute("src") === url || image.currentSrc === url || image.src === url) &&
      image.getBoundingClientRect().width >= 8,
  );
  const tappable = matches.filter((image) => image.closest('button, a, [role="button"]'));
  const candidates = tappable.length ? tappable : matches;
  const twins = images.flatMap((other, position) => (other === url ? [position] : []));
  if (twins.length > 1 && twins.length === candidates.length) return candidates[twins.indexOf(index)];
  return candidates.sort((a, b) => visibleShare(b) - visibleShare(a))[0] ?? null;
}

export function revealInStrip(image: HTMLElement) {
  for (let node = image.parentElement; node && node !== document.body; node = node.parentElement) {
    if (node.scrollWidth <= node.clientWidth || !/(auto|scroll)/.test(getComputedStyle(node).overflowX)) continue;
    const strip = node.getBoundingClientRect();
    const rect = image.getBoundingClientRect();
    if (rect.left < strip.left - 1 || rect.right > strip.right + 1)
      node.scrollTo({
        left: node.scrollLeft + rect.left - strip.left - (strip.width - rect.width) / 2,
        behavior: "instant",
      });
    return;
  }
}

export function isOnScreen(image: HTMLElement) {
  return visibleShare(image) >= MIN_VISIBLE;
}

export function thumbnailRadius(image: HTMLElement) {
  const size = image.getBoundingClientRect();
  for (let node: HTMLElement | null = image; node; node = node.parentElement) {
    const rect = node.getBoundingClientRect();
    if (rect.width > size.width + 4 || rect.height > size.height + 4) return 0;
    const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius);
    if (radius) return Math.min(radius, size.width / 2, size.height / 2);
  }
  return 0;
}

function visibleShare(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  let left = Math.max(rect.left, 0);
  let top = Math.max(rect.top, 0);
  let right = Math.min(rect.right, window.innerWidth);
  let bottom = Math.min(rect.bottom, window.innerHeight);
  for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const clip = node.getBoundingClientRect();
    left = Math.max(left, clip.left);
    top = Math.max(top, clip.top);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }
  return (Math.max(0, right - left) * Math.max(0, bottom - top)) / Math.max(1, rect.width * rect.height);
}
