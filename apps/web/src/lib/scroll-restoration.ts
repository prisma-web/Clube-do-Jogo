import { prefersReducedMotion } from "./motion";

const KEY_FIELD = "__clubeScrollKey";
const APP_BACK_FIELD = "__clubeHasAppBack";
const STORAGE_KEY = "clube-do-jogo:scroll-positions";
const MAX_ENTRIES = 150;
const GIVE_UP_MS = 3_000;
const SECTION_GIVE_UP_MS = 8_000;
const SETTLE_MS = 600;

type Goal = { y: number; keepRoom: boolean } | { section: string };
type Pending = { goal: Goal; path: string; until: number; reachedAt: number | null; frame: number };
type Visit = { search: string; y: number };

let installed = false;
let positions: Map<string, number> | null = null;
let pending: Pending | null = null;
let renderedPath: string | null = null;
let arrival: { path: string; y: number } | null = null;
let lastY = 0;
let persistTimer: number | undefined;
const visits = new Map<string, Visit>();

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
  }
  return positions;
}

function persist() {
  window.clearTimeout(persistTimer);
  persistTimer = undefined;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(store())));
  } catch {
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

function contentReaches(y: number) {
  const main = document.querySelector("main") ?? document.body.firstElementChild;
  return !main || main.getBoundingClientRect().bottom + window.scrollY >= y + window.innerHeight - 1;
}

function hashSection() {
  const { hash } = window.location;
  if (hash.length < 2) return null;
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
}

function sectionTop(id: string) {
  const element = document.getElementById(id);
  if (!element) return null;
  const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
  const top = element.getBoundingClientRect().top + window.scrollY - padding - margin;
  return Math.max(0, Math.min(top, maxScroll()));
}

function isShown({ path }: Pending) {
  return path === renderedPath;
}

function dropPending() {
  if (pending) window.cancelAnimationFrame(pending.frame);
  pending = null;
  document.body.style.minHeight = "";
  document.documentElement.removeAttribute("data-restoring-scroll");
}

function stopRestoring() {
  if (!pending) return;
  const shown = isShown(pending);
  dropPending();
  if (!shown) return;
  lastY = window.scrollY;
  save(currentKey(true), lastY);
}

function onInteraction() {
  if (pending && isShown(pending)) stopRestoring();
}

function waitLimit(goal: Goal) {
  return performance.now() + ("y" in goal ? GIVE_UP_MS : SECTION_GIVE_UP_MS);
}

function approach({ goal }: Pending) {
  const target = "y" in goal ? goal.y : sectionTop(goal.section);
  if (target === null) return false;
  let complete = true;
  if ("y" in goal) {
    complete = contentReaches(target);
    if (goal.keepRoom) document.body.style.minHeight = complete ? "" : `${Math.ceil(target + window.innerHeight)}px`;
    if (maxScroll() < target - 1) return false;
  }
  if (Math.abs(window.scrollY - target) > 1) {
    window.scrollTo({ top: target, behavior: "instant" });
    return false;
  }
  return complete;
}

function tick() {
  if (!pending) return;
  const now = performance.now();
  if (!isShown(pending)) pending.until = waitLimit(pending.goal);
  else if (now >= pending.until) {
    if ("y" in pending.goal) window.scrollTo({ top: pending.goal.y, behavior: "instant" });
    return stopRestoring();
  } else if (!approach(pending)) pending.reachedAt = null;
  else if (pending.reachedAt === null) pending.reachedAt = now;
  else if (now - pending.reachedAt >= SETTLE_MS) return stopRestoring();
  pending.frame = window.requestAnimationFrame(tick);
}

function restore(goal: Goal) {
  dropPending();
  document.documentElement.setAttribute("data-restoring-scroll", "");
  pending = {
    goal,
    path: window.location.pathname,
    until: waitLimit(goal),
    reachedAt: null,
    frame: window.requestAnimationFrame(tick),
  };
}

function remember() {
  if (renderedPath === window.location.pathname) visits.set(renderedPath, { search: window.location.search, y: lastY });
}

function onScroll() {
  if (pending) return;
  lastY = window.scrollY;
  remember();
  save(currentKey(true), lastY);
}

function onPopState(event: PopStateEvent) {
  const key = (event.state as Record<string, unknown> | null)?.[KEY_FIELD];
  const saved = typeof key === "string" ? store().get(key) : undefined;
  const section = saved === undefined ? hashSection() : null;
  dropPending();
  arrival = null;
  if (section) return restore({ section });
  if (window.location.pathname === renderedPath && (saved === undefined || Math.abs(window.scrollY - saved) <= 1)) return;
  restore({ y: saved ?? 0, keepRoom: true });
}

function withAppBack(data: unknown): Record<string, unknown> {
  return { ...(data as Record<string, unknown> | null), [APP_BACK_FIELD]: true };
}

export function hasAppBack() {
  return Boolean((window.history.state as Record<string, unknown> | null)?.[APP_BACK_FIELD]);
}

function wrapHistory() {
  const original = window.history.pushState;
  const originalReplace = window.history.replaceState;
  window.history.replaceState = function replaceState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    return originalReplace.call(this, hasAppBack() ? withAppBack(data) : data, unused, url);
  };
  window.history.pushState = function pushState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    if (pending) stopRestoring();
    else if (!currentKey(false)) save(currentKey(true), lastY);
    remember();
    persist();
    const next = withAppBack(data);
    delete next[KEY_FIELD];
    return original.call(this, next, unused, url);
  };
}

const INTERACTIONS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

export function installScrollRestoration() {
  if (installed) return;
  installed = true;
  window.history.scrollRestoration = "manual";
  wrapHistory();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("popstate", onPopState);
  window.addEventListener("pagehide", persist);
  for (const type of INTERACTIONS) window.addEventListener(type, onInteraction, { capture: true, passive: true });
  const key = currentKey(true);
  lastY = window.scrollY;
  const saved = store().get(key);
  const section = hashSection();
  if (saved) restore({ y: saved, keepRoom: false });
  else if (section) restore({ section });
}

export function startPage(path: string) {
  if (path === renderedPath) return;
  const landing = renderedPath === null;
  renderedPath = path;
  if (landing) return;
  if (pending?.path === path) {
    approach(pending);
    return;
  }
  dropPending();
  const target = arrival?.path === path ? arrival.y : 0;
  const section = hashSection();
  const scrolled = lastY > 0;
  arrival = null;
  lastY = target;
  if (target) restore({ y: target, keepRoom: true });
  else {
    if (scrolled) window.scrollTo({ top: 0, behavior: "instant" });
    if (section) restore({ section });
  }
  if (pending) approach(pending);
}

export function returnToPage(path: string) {
  const visit = visits.get(path);
  arrival = { path, y: visit && !visit.search ? visit.y : 0 };
}

export function scrollToPageTop(behavior: ScrollBehavior = "instant") {
  stopRestoring();
  if (behavior === "instant") lastY = 0;
  window.scrollTo({ top: 0, behavior });
}

export function isRestoringScroll() {
  return pending !== null;
}

export function scrollBeforeUpdate() {
  return lastY;
}

export function moveWithinPage(y: number) {
  lastY = y;
  if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: "instant" });
}

export function distanceToPageEnd() {
  return document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
}

export function scrollToPageEnd(behavior: ScrollBehavior = "instant") {
  window.scrollTo({ top: document.documentElement.scrollHeight, behavior: prefersReducedMotion() ? "instant" : behavior });
}

export function revealElement(element: Element | null | undefined, block: ScrollLogicalPosition = "start") {
  if (!element) return;
  stopRestoring();
  element.scrollIntoView({ behavior: prefersReducedMotion() ? "instant" : "smooth", block });
}

export function holdPageScroll() {
  const y = window.scrollY;
  const path = renderedPath;
  queueMicrotask(() => {
    if (!pending && renderedPath === path && window.location.pathname === path) moveWithinPage(y);
  });
}
