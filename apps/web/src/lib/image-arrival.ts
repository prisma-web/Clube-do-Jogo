export function markImageArrival(node: HTMLImageElement | null) {
  if (node && !(node.complete && node.naturalWidth)) node.dataset.arrival = "pending";
}

export function settleImageArrival(node: HTMLImageElement): boolean {
  if (node.dataset.arrival !== "pending") return false;
  node.dataset.arrival = "late";
  return true;
}
