import type { ClubMembership } from '@clube-do-jogo/data';
import { clubHomeHref, clubTabHref, type AppSection } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import type { QuickItem, QuickMenu } from '@/ui/hold-press';

const MAX_CLUBS = 12;

export function tabMenus({ clubs, current, unread, onLog }: { clubs: ClubMembership[]; current: ClubMembership | null; unread: number; onLog: () => void }): Record<AppSection, () => QuickMenu | null> {
  return {
    inicio: () => ({
      title: 'Início',
      items: [
        { key: '/inicio', label: 'Todos', icon: 'house' },
        { key: '/inicio?ver=amigos', label: 'Amigos', icon: 'users-round' },
        { key: '/atividade', label: 'Notificações', hint: unread ? `${unread > 99 ? '99+' : unread} ${unread === 1 ? 'nova' : 'novas'}` : undefined, icon: 'bell' },
      ],
      onPick: (key) => go(key),
    }),
    clube: () => {
      if (!clubs.length) return null;
      if (clubs.length === 1) {
        const { slug, name } = clubs[0];
        const base = clubHomeHref(slug);
        const pages: QuickItem[] = [
          { key: base, label: name, short: 'Clube', icon: 'users-round' },
          { key: clubTabHref(slug, 'votacao'), label: 'Votação', icon: 'trophy' },
          { key: clubTabHref(slug, 'membros'), label: 'Membros', icon: 'users-round' },
          { key: clubTabHref(slug, 'estante'), label: 'Estante', icon: 'library-big' },
          { key: `${base}/encontros`, label: 'Encontros', icon: 'calendar-days' },
          { key: `${base}/conversa`, label: 'Conversa', icon: 'message-circle' },
        ];
        return { title: name, items: pages, onPick: (key) => go(key) };
      }
      return {
        title: 'Seus clubes',
        items: clubs.slice(0, MAX_CLUBS).map((club) => ({ key: club.slug, label: club.name, icon: 'users-round', active: club.id === current?.id })),
        onPick: (slug) => go(clubHomeHref(slug)),
      };
    },
    buscar: () => ({
      title: 'Buscar',
      items: [
        { key: '/jogos?buscar=1', label: 'Buscar', icon: 'search' },
        { key: '/jogos?em=listas', label: 'Listas', icon: 'list-ordered' },
        { key: '/jogos?em=pessoas', label: 'Pessoas', icon: 'users-round' },
      ],
      onPick: (key) => go(key),
    }),
    biblioteca: () => ({
      title: 'Biblioteca',
      items: [
        { key: 'log', label: 'Registrar um jogo', short: 'Registrar', icon: 'notebook-pen' },
        { key: '/biblioteca/jogos', label: 'Jogos', icon: 'shapes' },
        { key: '/biblioteca/diario', label: 'Diário', icon: 'book-open' },
        { key: '/biblioteca/listas', label: 'Listas', icon: 'list-ordered' },
        { key: '/biblioteca/anotacoes', label: 'Anotações', icon: 'sticky-note' },
      ],
      onPick: (key) => (key === 'log' ? onLog() : go(key)),
    }),
  };
}
