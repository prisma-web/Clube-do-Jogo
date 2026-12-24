export const LINK_PATH_HEADER = "x-clube-link-path";
const LINK_PAGE = /^\/(?:jogos|perfil|listas)\/[^/]+/;

export const isLinkPage = (pathname: string) => LINK_PAGE.test(pathname);

export function markLinkPath(url: URL, requestHeaders: Headers) {
  requestHeaders.delete(LINK_PATH_HEADER);
  if (isLinkPage(url.pathname)) requestHeaders.set(LINK_PATH_HEADER, `${url.pathname}${url.search}`);
}
