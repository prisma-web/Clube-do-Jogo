type Listener = () => void;

let openRequests = 0;
const listeners = new Set<Listener>();

export function requestProductUpdateReopen(): void {
  openRequests += 1;
  listeners.forEach(listener => listener());
}

export function getProductUpdateReopenSignal(): number {
  return openRequests;
}

export function subscribeProductUpdateReopen(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Two modals at once fight for the screen (and iOS presents only one), so anything else that
// opens by itself waits while the update sheet is up or still deciding whether to open.
let sheetBusy = false;
const busyListeners = new Set<Listener>();

export function setProductUpdateBusy(busy: boolean): void {
  if (sheetBusy === busy) return;
  sheetBusy = busy;
  busyListeners.forEach(listener => listener());
}

export function isProductUpdateBusy(): boolean {
  return sheetBusy;
}

export function subscribeProductUpdateBusy(listener: Listener): () => void {
  busyListeners.add(listener);
  return () => busyListeners.delete(listener);
}
