export const CLUB_TABS = ['agora', 'votacao', 'membros', 'estante'] as const;
export type ClubTab = (typeof CLUB_TABS)[number];
export const CLUB_DESKTOP_TABS = ['agora', 'votacao', 'encontros', 'membros', 'estante'] as const satisfies readonly (ClubTab | 'encontros')[];
export type ClubDesktopTab = (typeof CLUB_DESKTOP_TABS)[number];

export type AppSection = 'inicio' | 'clube' | 'buscar' | 'biblioteca';

export function gameHref(gameId: string) {
  return `/jogos/${gameId}`;
}

export function clubHomeHref(slug: string) {
  return `/c/${slug}`;
}

export function clubMeetingsHref(slug: string) {
  return `${clubHomeHref(slug)}/encontros`;
}

export function clubTabHref(slug: string, tab: ClubTab) {
  return tab === 'agora' ? clubHomeHref(slug) : `${clubHomeHref(slug)}?aba=${tab}`;
}

export const QUICK_VOTING_PARAM = 'rapida';
export const QUICK_VOTING_START = 'iniciar';

export function quickVotingHref(slug: string) {
  return `${clubTabHref(slug, 'votacao')}&${QUICK_VOTING_PARAM}=${QUICK_VOTING_START}`;
}

export function isClubTab(value: string | null | undefined): value is ClubTab {
  return CLUB_TABS.includes(value as ClubTab);
}

export function isClubHome(pathname: string) {
  return /^\/c\/[^/]+\/?$/.test(pathname);
}

const MAIN_SCREENS = new Set(['/inicio', '/clubes', '/jogos', '/biblioteca']);

export function isMainScreen(pathname: string) {
  return MAIN_SCREENS.has(pathname) || isClubHome(pathname);
}

export function showsPhoneTabBar(pathname: string) {
  return isMainScreen(pathname) || pathname === '/biblioteca/lista' || /^\/(jogos|listas|perfil)\/[^/]+$/.test(pathname);
}

export function sectionOf(pathname: string): AppSection | null {
  if (/^\/c\/[^/]+\/jogos(\/|$)/.test(pathname) || /^\/jogos(\/|$)/.test(pathname)) return 'buscar';
  if (pathname.startsWith('/c/') || pathname === '/clubes' || pathname === '/jogo-do-mes' || pathname === '/ranking') return 'clube';
  if (/^\/(biblioteca|listas)(\/|$)/.test(pathname)) return 'biblioteca';
  if (/^\/(inicio|novidades|goty-2026)(\/|$)/.test(pathname)) return 'inicio';
  return null;
}

export const LIBRARY_PATH = '/biblioteca';
export const LIBRARY_TABS = ['jogos', 'diario', 'listas'] as const;
export type LibraryTab = (typeof LIBRARY_TABS)[number];

export function libraryTabOf(value: unknown): LibraryTab {
  return LIBRARY_TABS.find((tab) => tab === value) ?? 'jogos';
}

export function libraryHref(tab: LibraryTab = 'jogos', params: Record<string, string | string[] | undefined> = {}) {
  const query = new URLSearchParams();
  if (tab !== 'jogos') query.set('aba', tab);
  for (const [key, value] of Object.entries(params)) if (key !== 'aba' && typeof value === 'string') query.set(key, value);
  return query.size ? `${LIBRARY_PATH}?${query}` : LIBRARY_PATH;
}

export function libraryHrefForPath(path: string, params: Record<string, string | string[] | undefined> = {}): string | null {
  const page = path.match(/^\/biblioteca\/(jogos|diario|listas|anotacoes)\/?$/)?.[1];
  return page ? libraryHref(libraryTabOf(page), params) : null;
}

const DIARY_TAB_PAGES: Record<string, LibraryTab> = {
  jogos: 'jogos',
  favoritos: 'jogos',
  listas: 'listas',
};

export function libraryHrefForDiary(params: Record<string, string | string[] | undefined>) {
  const { aba, prateleira, ...rest } = params;
  const query: Record<string, string | string[] | undefined> = { ...rest };
  if (aba === 'favoritos') query.favoritos = '1';
  if (aba === 'jogos' && typeof prateleira === 'string') query.status = prateleira;
  return libraryHref((typeof aba === 'string' && DIARY_TAB_PAGES[aba]) || 'diario', query);
}

export function legacyCyclePath(slug: string, params: { get(name: string): string | null }) {
  const base = `/c/${slug}`;
  const month = params.get('mes') || params.get('month');
  if (month && /^\d{4}-\d{2}$/.test(month)) return `${base}/ciclos/${month}`;
  const section = params.get('section');
  if (section === 'timeline') return `${base}/conversa`;
  if (section === 'progress') return `${base}?aba=membros`;
  return base;
}
