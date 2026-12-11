import { legacyCyclePath, libraryHref, libraryHrefForDiary, libraryHrefForPath, libraryListOf, LIBRARY_PATH } from '@clube-do-jogo/domain';

export const HOME_PATH = '/inicio';
export const CURRENT_CLUB_PATH = '/clube';
export const CURRENT_CLUB = '~';
const SCHEMES = ['clubedojogo:', 'clubedojogo-next:'];
const SITES = ['clubedojogo.prismasoft.net', 'www.clubedojogo.prismasoft.net'];
const SLUG = '([a-z0-9][a-z0-9-]{2,63})';
const CLUB_TAB_ROUTES: Record<string, string> = { ranking: 'votacao', membros: 'membros', estante: 'estante', ciclos: 'estante' };
const LEGACY_CLUB: Record<string, string> = { '/ranking': 'ranking', '/admin': 'membros', '/estante': 'estante' };

function split(raw: string): { path: string; params: URLSearchParams } | null {
  let value = raw.trim();
  if (!value) return null;
  if (!value.startsWith('/')) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (SCHEMES.includes(url.protocol)) value = `/${`${url.host}${url.pathname}`.replace(/^\/+/, '')}${url.search}`;
    else if (url.protocol === 'https:' && SITES.includes(url.host)) value = `${url.pathname}${url.search}`;
    else return null;
  }
  if (value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return null;
  const hash = value.indexOf('#');
  if (hash >= 0) value = value.slice(0, hash);
  const q = value.indexOf('?');
  const path = (q < 0 ? value : value.slice(0, q)).replace(/\/+$/, '') || '/';
  return { path, params: new URLSearchParams(q < 0 ? '' : value.slice(q + 1)) };
}

const withQuery = (path: string, params: URLSearchParams) => (params.size ? `${path}?${params}` : path);

export const LIBRARY_LIST_ROUTE = `${LIBRARY_PATH}/lista`;

function libraryRoute(href: string): string {
  const [path, query = ''] = href.split('?');
  const params = new URLSearchParams(query);
  if (path !== LIBRARY_PATH || params.has('aba') || !libraryListOf(Object.fromEntries(params))) return href;
  return `${LIBRARY_LIST_ROUTE}?${params}`;
}

export function appPath(raw: string): string | null {
  const parts = split(raw);
  if (!parts) return null;
  const { path, params } = parts;
  if (path === '/') return HOME_PATH;
  if (path === '/meus-jogos' || path === '/seus-jogos') return libraryHref();
  const library = libraryHrefForPath(path, Object.fromEntries(params));
  if (library) return libraryRoute(library);
  if (path === '/diario') return libraryRoute(libraryHrefForDiary(Object.fromEntries(params)));
  if (path === LIBRARY_PATH) return libraryRoute(withQuery(path, params));
  if (path === '/configuracoes') return '/conta';
  if (path === '/atividade' && params.get('aba') === 'amigos') return '/inicio?ver=amigos';
  if (path === '/goty-2026' && (params.get('tab') === 'seu-goty' || params.get('aba') === 'seu-goty')) return '/goty-2026?aba=seu-goty';
  if (path === '/jogo-do-mes') return legacyCyclePath(CURRENT_CLUB, params);
  if (LEGACY_CLUB[path]) return `/c/${CURRENT_CLUB}?aba=${CLUB_TAB_ROUTES[LEGACY_CLUB[path]]}`;
  const club = path.match(new RegExp(`^/c/${SLUG}(/.*)?$`));
  if (club) {
    const [, slug, rest = ''] = club;
    const tab = rest.match(/^\/(ranking|membros|estante|ciclos)$/);
    if (tab) return `/c/${slug}?aba=${CLUB_TAB_ROUTES[tab[1]]}`;
    if (rest === '/goty') return '/goty-2026';
    if (rest === '/jogo-do-mes') return legacyCyclePath(slug, params);
    const game = rest.match(/^\/jogos\/([^/]+)$/);
    if (game) return withQuery(`/jogos/${game[1]}`, params);
  } else if (path.startsWith('/c/')) return null;
  return withQuery(path, params);
}

export function isTabPath(path: string): boolean {
  const bare = path.split('?')[0];
  return bare === HOME_PATH || bare === CURRENT_CLUB_PATH || bare === '/jogos' || bare === '/biblioteca';
}

export function withClub(path: string, slug: string | null): string {
  if (!path.startsWith(`/c/${CURRENT_CLUB}`)) return path;
  const rest = path.slice(3 + CURRENT_CLUB.length);
  if (!slug) return '/clubes';
  if (!rest || rest.startsWith('?')) return `${CURRENT_CLUB_PATH}${rest}`;
  return `/c/${slug}${rest}`;
}
