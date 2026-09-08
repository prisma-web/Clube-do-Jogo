/** Provider-neutral operator webhook; the receiver must finish CDN invalidation before 2xx. */
export function mediaPurger(env: NodeJS.ProcessEnv = process.env) {
  if (env.CATALOG_CDN_MODE === "none") return async (_url: string) => {};
  if (
    env.CATALOG_CDN_MODE !== "webhook" ||
    !env.CATALOG_CDN_PURGE_URL ||
    !env.CATALOG_CDN_PURGE_TOKEN
  )
    throw Error(
      "Set explicit CATALOG_CDN_MODE=none or configure the authenticated purge webhook",
    );
  const endpoint = new URL(env.CATALOG_CDN_PURGE_URL);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password)
    throw Error("Purge endpoint must be HTTPS without embedded credentials");
  return async (url: string) => {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${env.CATALOG_CDN_PURGE_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ urls: [url] }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error("CDN invalidation failed; retry takedown");
  };
}
