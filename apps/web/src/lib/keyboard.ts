import { prefersReducedMotion } from "./reduced-motion";

export interface ViewportSample {
  width: number;
  height: number;
  visualHeight: number;
  visualTop: number;
  scale: number;
}

export interface KeyboardReading {
  open: boolean;
  overlay: number;
  shrink: number;
}

export const OVERLAY_MIN = 80;
export const RESIZE_MIN = 120;
export const REVEAL_GAP = 16;
export const KEYBOARD_SETTLE_MS = 300;
export const STEADY_HEIGHT_MS = 1500;
export const OVERLAY_PROBE_MS = 1500;
export const GLIDE_LIMIT_MS = 1000;

export function createKeyboardTracker() {
  let width = Number.NaN;
  let open = false;
  let closedHeight = 0;
  let openHeight = 0;

  return function read(sample: ViewportSample): KeyboardReading {
    const covered = sample.scale > 1.01 ? 0 : sample.height - (sample.visualTop + sample.visualHeight);
    const overlay = covered > OVERLAY_MIN ? Math.round(covered) : 0;

    if (!(Math.abs(sample.width - width) < 1)) {
      width = sample.width;
      closedHeight = open ? 0 : sample.height;
      openHeight = open ? sample.height : 0;
    } else if (!open) {
      if (closedHeight && sample.height < closedHeight - RESIZE_MIN) {
        open = true;
        openHeight = sample.height;
      } else closedHeight = Math.max(closedHeight, sample.height);
    } else if (sample.height > openHeight + RESIZE_MIN) {
      open = false;
      closedHeight = sample.height;
    } else openHeight = Math.min(openHeight, sample.height);

    return {
      open: open || overlay > 0,
      overlay,
      shrink: open && closedHeight ? Math.max(0, Math.round(closedHeight - sample.height)) : 0,
    };
  };
}

export const TEXT_FIELD_SELECTOR =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="reset"], [type="color"], [type="file"], [type="image"], [type="hidden"], [type="date"], [type="time"], [type="datetime-local"], [type="month"], [type="week"]):not([readonly]), textarea:not([readonly]), [contenteditable="true"], [contenteditable=""]';

export interface TypingState {
  typing: boolean;
  seen: boolean;
}

export function nextTypingState(previous: TypingState, focusedField: boolean, keyboardOpen: boolean): TypingState {
  if (!focusedField) return { typing: false, seen: false };
  const seen = previous.seen || keyboardOpen;
  return { typing: !seen || keyboardOpen, seen };
}

export interface OverlaySupport {
  virtualKeyboard: boolean;
  coarse: boolean;
  standalone: boolean;
}

export function canOverlayKeyboard(support: OverlaySupport) {
  return support.virtualKeyboard && support.coarse && support.standalone;
}

export function keyboardPixels(rectHeight: number, scale: number) {
  return Math.max(0, Math.round(rectHeight / (scale > 0 ? scale : 1)));
}

export interface SteadyHeight {
  width: number;
  height: number;
}

export function steadyOnResize(steady: SteadyHeight, width: number, height: number) {
  if (width !== steady.width) return { steady: { width, height }, settle: false };
  return { steady, settle: height !== steady.height };
}

export function steadyOnSettle(steady: SteadyHeight, height: number, keyboard: number): SteadyHeight {
  return keyboard > 0 || height === steady.height ? steady : { ...steady, height };
}

export function glideTarget(scrollHeight: number, clientHeight: number, room: number, keyboard: number) {
  return Math.max(0, scrollHeight - clientHeight - room + keyboard);
}

export const SHEET_READABLE = 120;

export interface SheetBox {
  height: number;
  bodyTop: number;
  bodyHeight: number;
  footer: number;
  edge: number;
}

export function sheetLift(sheet: SheetBox, keyboard: number, screen: number, raised: boolean) {
  const left = sheet.height - keyboard - sheet.footer - sheet.bodyTop;
  if (!raised && left >= Math.min(sheet.bodyHeight, SHEET_READABLE)) return 0;
  return Math.round(Math.max(0, Math.min(keyboard - sheet.edge, screen * 0.92 - sheet.height)));
}

export interface Band {
  top: number;
  bottom: number;
}

export function revealDelta(field: Band, band: Band) {
  if (field.bottom > band.bottom) return Math.min(field.bottom - band.bottom, field.top - band.top);
  if (field.top < band.top) return field.top - band.top;
  return 0;
}

interface VirtualKeyboard extends EventTarget {
  overlaysContent: boolean;
  readonly boundingRect: DOMRect;
}

let height = 0;
let cover = 0;
let moving = false;
let steadyHeight = 0;
let lastPointer = "";
let raised: { sheet: HTMLElement; by: number } | null = null;
let raisedSize: ResizeObserver | null = null;
const subscribers = new Set<() => void>();
const notify = () => subscribers.forEach((subscriber) => subscriber());

export function keyboardHeight() {
  return height || cover;
}

export function keyboardCover() {
  return cover;
}

export function keyboardMoving() {
  return moving;
}

export function subscribeKeyboard(subscriber: () => void) {
  subscribers.add(subscriber);
  return () => void subscribers.delete(subscriber);
}

export function overlayKeyboardActive() {
  return typeof document !== "undefined" && document.documentElement.dataset.kbOverlay !== undefined;
}

export function lastPointerWasTouch() {
  return lastPointer === "touch" || lastPointer === "pen";
}

function focusedTextField() {
  const element = document.activeElement;
  return element instanceof HTMLElement && element.matches(TEXT_FIELD_SELECTOR) ? element : null;
}

function scrollerOf(field: HTMLElement): HTMLElement | null {
  const pad = field.closest<HTMLElement>("[data-kb-pad]");
  if (pad) return pad;
  for (let parent = field.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null;
}

function visibleBand(): Band {
  if (overlayKeyboardActive()) return { top: 0, bottom: (steadyHeight || window.innerHeight) - height };
  const viewport = window.visualViewport;
  if (!viewport) return { top: 0, bottom: window.innerHeight };
  return { top: viewport.offsetTop, bottom: viewport.offsetTop + viewport.height };
}

function lowerSheet() {
  raised?.sheet.style.removeProperty("--sheet-lift");
  raised = null;
  raisedSize?.disconnect();
  raisedSize = null;
}

function liftSheet() {
  if (height === 0 || !window.matchMedia("(width < 40rem)").matches) return lowerSheet();
  const field = focusedTextField();
  const sheet = field?.closest("[data-kb-ride]") ? null : field?.closest<HTMLElement>(".ui-sheet");
  const body = sheet?.querySelector<HTMLElement>("[data-kb-pad]");
  if (!sheet || !body) return;
  if (raised && raised.sheet !== sheet) lowerSheet();
  const by = sheetLift(
    {
      height: sheet.offsetHeight,
      bodyTop: body.offsetTop,
      bodyHeight: body.clientHeight,
      footer: sheet.querySelector<HTMLElement>("[data-kb-ride]")?.offsetHeight ?? 0,
      edge: parseFloat(getComputedStyle(sheet).paddingBottom) || 0,
    },
    height,
    steadyHeight,
    Boolean(raised),
  );
  if (!by && !raised) return;
  if (!raised) {
    raisedSize = new ResizeObserver(liftSheet);
    raisedSize.observe(sheet);
  }
  raised = { sheet, by };
  sheet.style.setProperty("--sheet-lift", `${by}px`);
}

export function revealField(field: HTMLElement) {
  if (document.activeElement !== field) return;
  if (field.closest("[data-composer-dock], [data-radix-popper-content-wrapper]")) return;
  const scroller = scrollerOf(field);
  if (!scroller) return;
  const band = visibleBand();
  if (overlayKeyboardActive()) {
    const rider = field.closest(".ui-sheet")?.querySelector<HTMLElement>("[data-kb-ride]");
    if (rider) band.bottom -= rider.offsetHeight;
  }
  const rising = raised?.sheet.contains(field) ? steadyHeight - raised.by - raised.sheet.getBoundingClientRect().bottom : 0;
  if (scroller !== document.scrollingElement) {
    const box = scroller.getBoundingClientRect();
    band.top = Math.max(band.top, box.top + rising);
    band.bottom = Math.min(band.bottom, box.bottom + rising);
  }
  const style = getComputedStyle(scroller);
  band.top += parseFloat(style.scrollPaddingTop) || 0;
  band.bottom -= (parseFloat(style.scrollPaddingBottom) || 0) + REVEAL_GAP;
  const { top, bottom } = field.getBoundingClientRect();
  const delta = revealDelta({ top: top + rising, bottom: bottom + rising }, band);
  if (Math.abs(delta) >= 1) scroller.scrollBy({ top: delta, behavior: prefersReducedMotion() ? "instant" : "smooth" });
}

function padded(): HTMLElement[] {
  const list = [...document.querySelectorAll<HTMLElement>("[data-kb-pad]")];
  if (document.scrollingElement instanceof HTMLElement) list.push(document.scrollingElement);
  return list;
}

function setMoving(timers: { moving: number }) {
  moving = true;
  window.clearTimeout(timers.moving);
  timers.moving = window.setTimeout(() => {
    moving = false;
    notify();
  }, KEYBOARD_SETTLE_MS + 100);
}

function createTypingFlag(root: HTMLElement, touch: MediaQueryList) {
  let state: TypingState = { typing: false, seen: false };
  return (keyboardOpen: boolean) => {
    const was = state.typing;
    state = nextTypingState(state, touch.matches && Boolean(focusedTextField()), keyboardOpen);
    if (state.typing !== was) {
      if (state.typing) root.dataset.typing = "";
      else delete root.dataset.typing;
    }
    if (keyboardOpen && touch.matches) root.dataset.kbOpen = "";
    else delete root.dataset.kbOpen;
  };
}

function installViewportPath(root: HTMLElement, touch: MediaQueryList) {
  const read = createKeyboardTracker();
  const typing = createTypingFlag(root, touch);
  let width = root.clientWidth;
  let open = false;
  let revealFrame = 0;
  let settle = 0;

  const published = new Map<string, number>();
  const publish = (name: string, value: number) => {
    if ((published.get(name) ?? 0) === value) return;
    published.set(name, value);
    if (value) root.style.setProperty(name, `${value}px`);
    else root.style.removeProperty(name);
  };

  const reveal = () => {
    const field = focusedTextField();
    if (field) revealField(field);
  };

  const update = () => {
    const viewport = window.visualViewport;
    const next = read({
      width: root.clientWidth,
      height: root.clientHeight,
      visualHeight: viewport ? viewport.height : root.clientHeight,
      visualTop: viewport ? viewport.offsetTop : 0,
      scale: viewport ? viewport.scale : 1,
    });
    const rotated = root.clientWidth !== width;
    width = root.clientWidth;
    typing(next.open);

    const visible = next.overlay && viewport ? Math.round(viewport.height) : 0;
    publish("--kb", next.overlay);
    publish("--kb-lift", next.overlay);
    publish("--vvh", visible);
    publish("--keyboard-inset", next.overlay);
    publish("--visible-height", visible);
    publish("--keyboard-shrink", touch.matches ? next.shrink : 0);

    const opened = next.open && (!open || next.overlay !== cover);
    if (next.open !== open || next.overlay !== cover) {
      open = next.open;
      cover = next.open ? next.overlay : 0;
      notify();
    }
    if (opened || (rotated && next.open)) {
      cancelAnimationFrame(revealFrame);
      window.clearTimeout(settle);
      revealFrame = requestAnimationFrame(reveal);
      settle = window.setTimeout(reveal, KEYBOARD_SETTLE_MS + 20);
    }
  };
  const later = () => window.setTimeout(update, 0);

  update();
  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", update);
  viewport?.addEventListener("scroll", update);
  window.addEventListener("resize", update);
  window.addEventListener("pageshow", update);
  document.addEventListener("visibilitychange", update);
  document.addEventListener("focusin", update);
  document.addEventListener("focusout", later);
  touch.addEventListener("change", update);
  return () => {
    viewport?.removeEventListener("resize", update);
    viewport?.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
    window.removeEventListener("pageshow", update);
    document.removeEventListener("visibilitychange", update);
    document.removeEventListener("focusin", update);
    document.removeEventListener("focusout", later);
    touch.removeEventListener("change", update);
    cancelAnimationFrame(revealFrame);
    window.clearTimeout(settle);
    for (const name of published.keys()) root.style.removeProperty(name);
    delete root.dataset.typing;
    delete root.dataset.kbOpen;
    cover = 0;
  };
}

function installOverlayPath(vk: VirtualKeyboard, root: HTMLElement, touch: MediaQueryList, fallBack: () => void) {
  const style = root.style;
  const typing = createTypingFlag(root, touch);
  const timers = { moving: 0, pad: 0, probe: 0, height: 0 };
  let heard = false;
  let steady: SteadyHeight = { width: window.innerWidth, height: window.innerHeight };

  vk.overlaysContent = true;
  root.dataset.kbOverlay = "";

  const writeSteady = () => {
    steadyHeight = steady.height;
    style.setProperty("--app-h", `${steady.height}px`);
  };

  const onResize = () => {
    window.clearTimeout(timers.height);
    const next = steadyOnResize(steady, window.innerWidth, window.innerHeight);
    steady = next.steady;
    if (next.settle)
      timers.height = window.setTimeout(() => {
        steady = steadyOnSettle(steady, window.innerHeight, height);
        writeSteady();
      }, STEADY_HEIGHT_MS);
    writeSteady();
    const field = focusedTextField();
    if (height > 0 && window.innerHeight === steady.height && field) revealField(field);
  };

  const apply = (next: number) => {
    if (next === height) return;
    const rising = next > height;
    height = next;
    liftSheet();
    style.setProperty("--kb", `${next}px`);
    style.setProperty("--kb-ride", `${next}px`);
    setMoving(timers);
    typing(next > 0);
    notify();
    window.clearTimeout(timers.pad);
    if (rising) {
      style.setProperty("--kb-pad", `${next}px`);
      const field = focusedTextField();
      if (field) requestAnimationFrame(() => revealField(field));
      return;
    }
    let gliding = 0;
    const drop = () => {
      window.clearTimeout(timers.pad);
      if (height === next) style.setProperty("--kb-pad", `${next}px`);
    };
    const room = parseFloat(style.getPropertyValue("--kb-pad")) || 0;
    for (const scroller of padded()) {
      const target = glideTarget(scroller.scrollHeight, scroller.clientHeight, room, next);
      if (scroller.scrollTop <= target) continue;
      gliding += 1;
      const events: EventTarget = scroller === document.scrollingElement ? document : scroller;
      events.addEventListener("scrollend", () => --gliding === 0 && drop(), { once: true });
      scroller.scrollTo({ top: target, behavior: prefersReducedMotion() ? "instant" : "smooth" });
    }
    timers.pad = window.setTimeout(drop, gliding ? GLIDE_LIMIT_MS : KEYBOARD_SETTLE_MS);
  };

  const onGeometry = () => {
    heard = true;
    apply(keyboardPixels(vk.boundingRect.height, window.visualViewport?.scale || 1));
  };

  const uninstall = () => {
    vk.removeEventListener("geometrychange", onGeometry);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onBlur);
    window.removeEventListener("resize", onResize);
    for (const timer of Object.values(timers)) window.clearTimeout(timer);
    for (const name of ["--app-h", "--kb", "--kb-ride", "--kb-pad"]) style.removeProperty(name);
    delete root.dataset.kbOverlay;
    delete root.dataset.typing;
    delete root.dataset.kbOpen;
    vk.overlaysContent = false;
    height = 0;
    lowerSheet();
    steadyHeight = 0;
    moving = false;
    notify();
  };

  function onFocus(event: FocusEvent) {
    typing(height > 0);
    const field =
      event.target instanceof HTMLElement && event.target.matches(TEXT_FIELD_SELECTOR) ? event.target : null;
    if (!field) return;
    if (height > 0) {
      liftSheet();
      revealField(field);
    }
    if (heard) return;
    window.clearTimeout(timers.probe);
    timers.probe = window.setTimeout(() => {
      if (heard || !focusedTextField()) return;
      uninstall();
      fallBack();
    }, OVERLAY_PROBE_MS);
  }
  function onBlur() {
    window.setTimeout(() => typing(height > 0), 0);
  }

  vk.addEventListener("geometrychange", onGeometry);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onBlur);
  window.addEventListener("resize", onResize);
  writeSteady();
  return uninstall;
}

export function installKeyboard() {
  const root = document.documentElement;
  const touch = window.matchMedia("(pointer: coarse)");
  const vk = (navigator as Navigator & { virtualKeyboard?: VirtualKeyboard }).virtualKeyboard;
  let teardown = () => {};
  const viewportPath = () => {
    teardown = installViewportPath(root, touch);
  };
  const onPointer = (event: PointerEvent) => {
    lastPointer = event.pointerType;
  };
  document.addEventListener("pointerdown", onPointer, { capture: true, passive: true });

  const overlay = canOverlayKeyboard({
    virtualKeyboard: Boolean(vk),
    coarse: touch.matches,
    standalone: window.matchMedia("(display-mode: standalone)").matches,
  });
  if (vk && overlay) teardown = installOverlayPath(vk, root, touch, viewportPath);
  else viewportPath();

  return () => {
    document.removeEventListener("pointerdown", onPointer, { capture: true });
    teardown();
  };
}
