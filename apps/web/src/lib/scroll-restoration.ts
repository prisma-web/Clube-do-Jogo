/**
 * Scroll restoration per history entry (docs/phase3-redesign.md › Navegação).
 *
 * The page scrolls on the window (phone and desktop). The browser's own restoration runs before a
 * client-rendered destination has its height (data loads after the route commits), so it clamps
 * to the top of a short page. Instead:
 *
 * - every history entry gets an id in `history.state` (next to Next's own fields, which the
 *   router preserves on traversal); the window's scroll position is saved under that id and kept
 *   in sessionStorage, so it survives a reload of the tab;
 * - on back/forward (popstate, which `router.back()` also fires) the saved position is applied
 *   once the destination route has rendered and the page is tall enough. It keeps the position
 *   while content settles, stops as soon as the person scrolls, taps or types, and gives up
 *   after 3 s (then it goes as far as the page allows);
 * - new navigations (push) are left to Next, which scrolls a page that is out of view to the top.
 */

const KEY_FIELD = "__clubeScrollKey";
const STORAGE_KEY = "clube-do-jogo:scroll-positions";
const MAX_ENTRIES = 150;
const GIVE_UP_MS = 3_000;
/** Once reached, the position is held this long (images and late rows settling) before letting go. */
const SETTLE_MS = 600;

type Pending = { key: string; y: number; until: number; reachedAt: number | null; frame: number };

let installed = false;
let landingKey: string | null = null;
let positions: Map<string, number> | null = null;
let pending: Pending | null = null;
let renderedPath: string | null = null;
let lastY = 0;
let persistTimer: number | undefined;

function store() {
  if (positions) return positions;
  positions = new Map();
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "[]") as unknown;
    if (Array.isArray(saved))
      for (const item of saved)
        if (Array.isArray(item) && typeof item[0] === "string" && typeof item[1] === "number")
          positions.set(item[0], item[1]);
  } catch {
    // Blocked storage: positions live in memory only.
  }
  return positions;
}

function persist() {
  window.clearTimeout(persistTimer);
  persistTimer = undefined;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(store())));
  } catch {
    // Quota or blocked storage: the in-memory map still restores within this page load.
  }
}

function schedulePersist() {
  if (persistTimer === undefined) persistTimer = window.setTimeout(persist, 400);
}

function save(key: string, y: number) {
  const map = store();
  map.delete(key);
  map.set(key, Math.max(0, Math.round(y)));
  for (const oldest of map.keys()) {
    if (map.size <= MAX_ENTRIES) break;
    map.delete(oldest);
  }
  schedulePersist();
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** The current entry's id, stamped on first use. No URL is passed, so Next's router is not notified. */
function currentKey(create: true): string;
function currentKey(create: false): string | null;
function currentKey(create: boolean) {
  const state = window.history.state as Record<string, unknown> | null;
  const existing = state?.[KEY_FIELD];
  if (typeof existing === "string") return existing;
  if (!create) return null;
  const key = newKey();
  window.history.replaceState({ ...state, [KEY_FIELD]: key }, "");
  return key;
}

function maxScroll() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function stopRestoring() {
  if (!pending) return;
  window.cancelAnimationFrame(pending.frame);
  const { key } = pending;
  pending = null;
  lastY = window.scrollY;
  save(key, lastY);
}

function tick() {
  if (!pending) return;
  const now = performance.now();
  const target = pending.y;
  // Until the destination route has rendered, the old page is still on screen: leave it alone.
  if (renderedPath === window.location.pathname) {
    const max = maxScroll();
    if (now >= pending.until) {
      if (Math.abs(window.scrollY - Math.min(target, max)) > 1) window.scrollTo(0, Math.min(target, max));
      stopRestoring();
      return;
    }
    if (max >= target - 1) {
      if (Math.abs(window.scrollY - target) > 1) {
        window.scrollTo(0, target);
        pending.reachedAt = null;
      } else if (pending.reachedAt === null) {
        pending.reachedAt = now;
      } else if (now - pending.reachedAt >= SETTLE_MS) {
        stopRestoring();
        return;
      }
    }
  } else if (now >= pending.until) {
    stopRestoring();
    return;
  }
  pending.frame = window.requestAnimationFrame(tick);
}

function restore(key: string, y: number) {
  if (pending) window.cancelAnimationFrame(pending.frame);
  pending = { key, y, until: performance.now() + GIVE_UP_MS, reachedAt: null, frame: 0 };
  pending.frame = window.requestAnimationFrame(tick);
}

function onScroll() {
  if (pending) return;
  lastY = window.scrollY;
  save(currentKey(true), lastY);
}

function onPopState(event: PopStateEvent) {
  const state = event.state as Record<string, unknown> | null;
  const key = state?.[KEY_FIELD];
  if (typeof key !== "string") {
    // An entry never scrolled (or from before this page load): it starts at the top.
    if (pending) window.cancelAnimationFrame(pending.frame);
    pending = null;
    restore(currentKey(true), 0);
    return;
  }
  restore(key, store().get(key) ?? 0);
}

/** The person took over: whatever they do wins over the restoration. */
function onInteraction() {
  stopRestoring();
}

/**
 * Before a new entry is pushed, the entry being left keeps the last position seen on it (the push
 * may come after the new page replaced the old one in the DOM). The new entry never inherits the
 * old one's id, even when a caller spreads `history.state` into it.
 */
function wrapPushState() {
  const original = window.history.pushState;
  window.history.pushState = function pushState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    if (pending) stopRestoring();
    else if (!currentKey(false)) save(currentKey(true), lastY);
    persist();
    let next = data;
    if (next && typeof next === "object" && KEY_FIELD in next) {
      next = { ...(next as Record<string, unknown>) };
      delete (next as Record<string, unknown>)[KEY_FIELD];
    }
    // A push on the same page (a dialog in `?modal=`, a tab) keeps the scroll: the new entry starts
    // where the page is, so Back from a link inside the dialog returns to the same spot. A new page
    // starts at the top (Next scrolls it there).
    let samePage = false;
    try {
      samePage = url != null && new URL(url, window.location.href).pathname === window.location.pathname;
    } catch {
      // An invalid URL makes the original call throw anyway.
    }
    lastY = samePage ? window.scrollY : 0;
    return original.call(this, next, unused, url);
  };
}

const INTERACTIONS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Starts restoring scroll for the whole app, once per page load (it stays for the page's life:
 * Next and the URL-state hooks wrap `pushState` too, so unwrapping later could break their chain).
 */
export function installScrollRestoration() {
  if (installed) return;
  installed = true;
  window.history.scrollRestoration = "manual";
  wrapPushState();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("popstate", onPopState);
  window.addEventListener("pagehide", persist);
  for (const type of INTERACTIONS) window.addEventListener(type, onInteraction, { capture: true, passive: true });
  const key = currentKey(true);
  landingKey = key;
  // A reload of an entry that had been scrolled returns to the same place.
  const saved = store().get(key);
  if (saved) restore(key, saved);
  else lastY = window.scrollY;
}

/** Called after each commit with the pathname React rendered; restoration waits for it to match the URL. */
export function setRenderedPath(pathname: string) {
  renderedPath = pathname;
}

/** For screens that place the scroll themselves (e.g. a conversation that opens at its end). */
export function cancelScrollRestoration() {
  stopRestoring();
}

/** The entry this page load started on (a shared link, a fresh tab, a reload). */
export function isLandingEntry() {
  return landingKey !== null && currentKey(false) === landingKey;
}

/** Test hook: the saved position of the current entry. */
export function savedScrollPosition() {
  const key = currentKey(false);
  return key ? (store().get(key) ?? null) : null;
}
