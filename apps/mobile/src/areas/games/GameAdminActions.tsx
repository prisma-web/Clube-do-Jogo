import { useState } from 'react';
import { useCustomGameActions } from '@clube-do-jogo/client';
import type { ClubMembership } from '@clube-do-jogo/data';
import { canEditCustomGame, clubGameAdminLabels, customGameLabels, userErrorMessage, type Game } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { goBack } from '@/lib/nav';
import { confirm, toast, type MenuItems } from '@/ui/overlayStore';
import { ClubGameSheet } from './ClubGameSheet';
import { CustomGameSheet } from './CustomGameSheet';
import { OverMedia } from './GameHero';

const isAdmin = (club: ClubMembership) => club.role === 'owner' || club.role === 'admin';

export function GameAdminActions({ game }: { game: Game }) {
  const { userId, clubs } = useApp();
  const actions = useCustomGameActions();
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState<ClubMembership | null>(null);
  const adminClubs = clubs.filter((club) => isAdmin(club) && (!game.custom_club_id || club.id === game.custom_club_id));
  const customClub = game.custom_club_id ? (clubs.find((club) => club.id === game.custom_club_id) ?? null) : null;
  const canEditCustom = canEditCustomGame(game, customClub, userId);
  if (!userId || (!adminClubs.length && !canEditCustom)) return null;

  const remove = async () => {
    const yes = await confirm({ title: customGameLabels.deleteTitle, message: customGameLabels.deleteMessage, confirm: customGameLabels.deleteConfirm, destructive: true });
    if (!yes) return;
    try {
      await actions.remove(game.id);
      toast({ message: customGameLabels.deleted(game.title) });
      goBack('/jogos');
    } catch (error) {
      toast({ message: userErrorMessage(error, customGameLabels.deleteFailed), tone: 'error' });
    }
  };

  const menu: MenuItems = [
    ...(canEditCustom
      ? [
          { title: customGameLabels.editTitle, icon: 'pencil' as const, onPress: () => setEditing(true) },
          { title: customGameLabels.deleteAction, icon: 'trash-2' as const, destructive: true, onPress: () => void remove() },
        ]
      : []),
    ...(adminClubs.length ? [{ label: clubGameAdminLabels.section }, ...adminClubs.map((club) => ({ title: club.name, icon: 'crown' as const, onPress: () => setTarget(club) }))] : []),
  ];

  return (
    <>
      <OverMedia icon="ellipsis" label={clubGameAdminLabels.moreActions} menu={menu} />
      {canEditCustom && customClub ? <CustomGameSheet open={editing} onClose={() => setEditing(false)} club={customClub} game={game} /> : null}
      <ClubGameSheet game={game} club={target} open={!!target} onClose={() => setTarget(null)} />
    </>
  );
}
