const SETTLE_MS = 300;
const HALF = 0.5;

type Prefetch = (path: string) => void;
type Tracked = { path: string; prefetch: Prefetch; timer?: number };
type SlowNavigator = Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };

const tracked = new WeakMap<Element, Tracked>();
let sight: IntersectionObserver | null = null;
let scrolledAt = -SETTLE_MS;

export function prefetchPath(href: string, here: string): string | null {
  const page = new URL(here);
  const target = new URL(href, page);
  return target.origin === page.origin && target.pathname !== page.pathname ? target.pathname : null;
}

function sparesData() {
  const connection = (navigator as SlowNavigator).connection;
  return Boolean(connection?.saveData || connection?.effectiveType?.includes("2g"));
}

export function tabPrefetch(href: string, pathname: string) {
  return href === pathname ? false : null;
}

function warm({ path, prefetch }: Tracked) {
  const target = prefetchPath(path, window.location.href);
  if (target) prefetch(target);
}

function onSight(entries: IntersectionObserverEntry[]) {
  const wait = performance.now() - scrolledAt < SETTLE_MS ? SETTLE_MS : 0;
  for (const { target, intersectionRatio } of entries) {
    const link = tracked.get(target);
    if (!link) continue;
    window.clearTimeout(link.timer);
    if (intersectionRatio >= HALF && !sparesData()) link.timer = window.setTimeout(() => warm(link), wait);
  }
}

function onIntent(event: Event) {
  const link = event.target instanceof Element && event.target.closest("a");
  const found = link && tracked.get(link);
  if (found) warm(found);
}

function watcher() {
  if (sight) return sight;
  for (const type of ["pointerdown", "pointerover", "focusin"]) document.addEventListener(type, onIntent, { capture: true, passive: true });
  document.addEventListener("scroll", () => (scrolledAt = performance.now()), { capture: true, passive: true });
  return (sight = new IntersectionObserver(onSight, { threshold: HALF }));
}

export function trackLink(element: Element, path: string, prefetch: Prefetch, onlyIntent: boolean) {
  const link: Tracked = { path, prefetch };
  const observer = watcher();
  tracked.set(element, link);
  if (!onlyIntent) observer.observe(element);
  return () => {
    window.clearTimeout(link.timer);
    observer.unobserve(element);
    tracked.delete(element);
  };
}
