const RETRY_MS = 4_000;
export const RELOAD_GAP_MS = 10 * 60_000;
export const LAST_RELOAD = "clube-do-jogo:chunk-reload-at";

const TYPED = ["textarea", "input:not([type])", ...["text", "search", "email", "password", "url", "tel", "number", "date"].map((type) => `input[type=${type}]`)].join();

const isLostChunk = (error: unknown): error is Error => error instanceof Error && error.name === "ChunkLoadError";

const browser = {
  now: () => Date.now(),
  status: (url: string) => fetch(url, { method: "HEAD", cache: "no-store" }).then((response) => response.status, () => null),
  busy: () =>
    Boolean(document.activeElement?.matches(`${TYPED}, [contenteditable=true]`) || document.querySelector("[role=dialog], dialog[open]")) ||
    [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TYPED)].some((field) => field.value),
  lastReload: () => Number(sessionStorage.getItem(LAST_RELOAD)),
  reload: () => {
    sessionStorage.setItem(LAST_RELOAD, String(Date.now()));
    location.reload();
  },
};

export async function reloadWhenGone(error: Error, page: typeof browser = browser) {
  const chunk = /\/_next\/static\/[^\s"']+/.exec(error.message)?.[0];
  if (!chunk || (await page.status(chunk)) !== 404) return;
  if (!page.busy() && page.now() - page.lastReload() > RELOAD_GAP_MS) page.reload();
}

export function keepLoading<Module>(
  load: () => Promise<Module>,
  wait = RETRY_MS,
  onLost: (error: Error) => Promise<void> = reloadWhenGone,
): () => Promise<Module> {
  const attempt = (): Promise<Module> =>
    load().catch(async (error: unknown) => {
      if (!isLostChunk(error)) throw error;
      await onLost(error).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, wait));
      return attempt();
    });
  return attempt;
}

export function whenIdle(run: () => void) {
  const start = () => ("requestIdleCallback" in window ? requestIdleCallback(run, { timeout: 5_000 }) : setTimeout(run, 2_000));
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
