import { CLUB_TABS, type ClubTab } from './labels';

export type AppSection = 'inicio' | 'clube' | 'buscar' | 'biblioteca';

export function gameHref(gameId: string) {
  return `/jogos/${gameId}`;
}

export function clubHomeHref(slug: string) {
  return `/c/${slug}`;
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
  return isMainScreen(pathname) || /^\/(jogos|listas|perfil)\/[^/]+$/.test(pathname);
}

export function sectionOf(pathname: string): AppSection | null {
  if (/^\/c\/[^/]+\/jogos(\/|$)/.test(pathname) || /^\/jogos(\/|$)/.test(pathname)) return 'buscar';
  if (pathname.startsWith('/c/') || pathname === '/clubes' || pathname === '/jogo-do-mes' || pathname === '/ranking') return 'clube';
  if (/^\/(biblioteca|listas)(\/|$)/.test(pathname)) return 'biblioteca';
  if (/^\/(inicio|novidades|goty-2026)(\/|$)/.test(pathname)) return 'inicio';
  return null;
}

const DIARY_TAB_PAGES: Record<string, string> = {
  jogos: '/biblioteca/jogos',
  favoritos: '/biblioteca/jogos',
  listas: '/biblioteca/listas',
};

export function libraryHrefForDiary(params: Record<string, string | string[] | undefined>) {
  const { aba, prateleira, ...rest } = params;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(rest)) if (typeof value === 'string') query.set(key, value);
  if (aba === 'favoritos') query.set('favoritos', '1');
  if (aba === 'jogos' && typeof prateleira === 'string') query.set('status', prateleira);
  const page = (typeof aba === 'string' && DIARY_TAB_PAGES[aba]) || '/biblioteca/diario';
  return query.size ? `${page}?${query}` : page;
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
