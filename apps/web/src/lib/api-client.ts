import type { AccessTokenOptions } from "@clube-do-jogo/data";
import { webCf } from "./cf-ports";

function sameSite(path: string): boolean {
  return typeof document !== "undefined" && new URL(path, document.baseURI).origin === location.origin;
}

async function untilAborted<T>(start: () => Promise<T>, signal: AbortSignal | null | undefined): Promise<T> {
  if (!signal) return start();
  signal.throwIfAborted();
  let abort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([start(), aborted]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

export async function apiFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const auth = webCf()?.auth;
  if (!auth || !sameSite(path)) return fetch(path, init);
  const accessToken = (options?: AccessTokenOptions) =>
    untilAborted(() => auth.getAccessToken(options).catch(() => null), init?.signal);
  const token = await accessToken();
  if (!token) return fetch(path, init);
  const send = (bearer: string) => {
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${bearer}`);
    return fetch(path, { ...init, headers });
  };
  const response = await send(token);
  if (response.status !== 401) return response;
  const fresh = await accessToken({ forceRefresh: true, rejectedToken: token });
  if (!fresh || fresh === token) return response;
  void response.body?.cancel().catch(() => undefined);
  return send(fresh);
}
