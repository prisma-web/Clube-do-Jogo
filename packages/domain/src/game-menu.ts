import { GAME_STATUS_LABELS, type GameStatus } from './diary';
import { addToVoteLabels, gameActionShortLabels, gameMenuLabels, registroLabels, tabMenuLabels, tabMenuUnreadLabel } from './labels';
import { canWant, gameActions, latestRegistro, type GameAction, type GameRegistros } from './registros';
import { clubHomeHref, clubTabHref, libraryHref, type AppSection } from './sections';

export interface MenuItemSpec<K extends string = string> {
  key: K;
  label: string;
  short?: string;
  hint?: string;
  active?: boolean;
}

export interface MenuSpec<K extends string = string> {
  title: string;
  items: MenuItemSpec<K>[];
}

export type GameMenuKey = 'log' | 'favorite' | 'list' | 'vote';

export function gameMenuItems({
  status,
  favorite,
  inClubs,
}: {
  status: GameStatus | null;
  favorite: boolean;
  inClubs: boolean;
}): MenuItemSpec<GameMenuKey>[] {
  return [
    { key: 'log', label: gameMenuLabels.log, hint: status ? GAME_STATUS_LABELS[status] : undefined },
    {
      key: 'favorite',
      label: favorite ? gameMenuLabels.unfavorite : gameMenuLabels.favorite,
      short: gameMenuLabels.favoriteShort,
      active: favorite,
    },
    { key: 'list', label: gameMenuLabels.list, short: gameMenuLabels.listShort },
    ...(inClubs ? [{ key: 'vote' as const, label: addToVoteLabels.action, short: addToVoteLabels.short }] : []),
  ];
}

export interface RegistroMenu extends MenuSpec {
  actions: GameAction[];
}

export function registroMenu({ status, registros }: GameRegistros): RegistroMenu {
  const actions = gameActions(status, latestRegistro(registros));
  return {
    title: status ? GAME_STATUS_LABELS[status] : gameMenuLabels.log,
    items: [
      ...(canWant(status) ? [{ key: 'want', label: GAME_STATUS_LABELS.want, active: status === 'want' }] : []),
      ...(registros.length ? [{ key: 'registros', label: registroLabels.section, short: gameMenuLabels.registrosShort }] : []),
      ...actions.map(({ id, label }) => ({ key: id, label, short: gameActionShortLabels[id] })),
    ],
    actions,
  };
}

export type AddToVoteStep = 'demo' | 'no-clubs' | 'single' | 'pick';

export function addToVoteStep({ isDemo, signedIn, clubCount }: { isDemo: boolean; signedIn: boolean; clubCount: number }): AddToVoteStep {
  if (isDemo) return 'demo';
  if (!signedIn || clubCount === 0) return 'no-clubs';
  return clubCount > 1 ? 'pick' : 'single';
}

export const TAB_MENU_MAX_CLUBS = 12;

export interface TabMenuClub {
  id: string;
  slug: string;
  name: string;
}

export function tabMenu(
  section: AppSection,
  { clubs, currentClubId, unread }: { clubs: readonly TabMenuClub[]; currentClubId: string | null; unread: number },
): MenuSpec | null {
  const t = tabMenuLabels;
  switch (section) {
    case 'inicio':
      return {
        title: t.inicio.title,
        items: [
          { key: '/inicio', label: t.inicio.all },
          { key: '/inicio?ver=amigos', label: t.inicio.friends },
          { key: '/atividade', label: t.inicio.notifications, hint: unread ? tabMenuUnreadLabel(unread) : undefined },
        ],
      };
    case 'clube': {
      if (!clubs.length) return null;
      if (clubs.length === 1) {
        const [club] = clubs;
        const base = clubHomeHref(club.slug);
        return {
          title: club.name,
          items: [
            { key: base, label: club.name, short: t.clube.clubShort },
            { key: clubTabHref(club.slug, 'votacao'), label: t.clube.voting },
            { key: clubTabHref(club.slug, 'membros'), label: t.clube.members },
            { key: clubTabHref(club.slug, 'estante'), label: t.clube.shelf },
            { key: `${base}/encontros`, label: t.clube.meetings },
            { key: `${base}/conversa`, label: t.clube.conversation },
          ],
        };
      }
      return {
        title: t.clube.yourClubs,
        items: clubs.slice(0, TAB_MENU_MAX_CLUBS).map((club) => ({ key: club.slug, label: club.name, active: club.id === currentClubId })),
      };
    }
    case 'buscar':
      return {
        title: t.buscar.title,
        items: [
          { key: '/jogos?buscar=1', label: t.buscar.search },
          { key: '/jogos?em=listas', label: t.buscar.lists },
          { key: '/jogos?em=pessoas', label: t.buscar.people },
        ],
      };
    case 'biblioteca':
      return {
        title: t.biblioteca.title,
        items: [
          { key: 'log', label: t.biblioteca.log, short: t.biblioteca.logShort },
          { key: libraryHref('jogos'), label: t.biblioteca.games },
          { key: libraryHref('diario'), label: t.biblioteca.diary },
          { key: libraryHref('listas'), label: t.biblioteca.lists },
        ],
      };
  }
}
