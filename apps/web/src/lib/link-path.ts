export const LINK_PATH_HEADER = "x-clube-link-path";
const LINK_PAGE = /^\/(?:jogos|perfil|listas)\/[^/]+/;

export function markLinkPath(url: URL, requestHeaders: Headers) {
  requestHeaders.delete(LINK_PATH_HEADER);
  if (LINK_PAGE.test(url.pathname)) requestHeaders.set(LINK_PATH_HEADER, `${url.pathname}${url.search}`);
}
