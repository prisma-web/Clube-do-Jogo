import { memo, useCallback, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';
import { keys, useClassProgress, useClientSession, useClubMembers } from '@clube-do-jogo/client';
import { isClubManager, type ClubMember } from '@clube-do-jogo/data';
import { clubErrorMessage, clubMemberRoleTags, progressRank, type GameProgress } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { bounded } from '@/ui/bounded';
import { Button, IconButton } from '@/ui/button';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { EmptyState, Skeleton, SkeletonHold, useDelayedFlag } from '@/ui/feedback';
import { Card, ListRow, ListSection } from '@/ui/list';
import { Avatar } from '@/ui/media';
import { confirm, toast } from '@/ui/overlayStore';
import { Stars } from '@/ui/rating';
import { PageList } from '@/ui/screen';
import { ProgressCounts, ProgressLabel } from './ProgressBits';
import { useClubCycle } from './use-club-cycle';

const BANNED_MAX = 50;

function MembersSkeleton({ shown }: { shown: boolean }) {
  return (
    <SkeletonHold shown={shown}>
      <Card>
        {[0, 1, 2, 3, 4].map((i) => (
          <View key={i}>
            {i > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
            <View className="h-[54px] flex-row items-center gap-3 px-4">
              <Skeleton className="size-10 rounded-full" />
              <View className="flex-1 gap-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-1/4" />
              </View>
            </View>
          </View>
        ))}
      </Card>
    </SkeletonHold>
  );
}

const MemberRow = memo(function MemberRow({ member, self, row, onManage }: { member: ClubMember; self: boolean; row: GameProgress | undefined; onManage?: () => void }) {
  const role = clubMemberRoleTags[member.role];
  const manageMenu = onManage ? [{ title: 'Gerenciar membro', icon: 'settings-2' as const, onPress: onManage }] : undefined;
  return (
    <ListRow
      leading={<Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} size={40} />}
      title={self ? `${member.name} (você)` : member.name}
      subtitle={
        row ? (
          <>
            <ProgressLabel status={row.status} />
            {row.rating ? (
              <>
                {'  '}
                <Stars rating={row.rating} size="sm" />
              </>
            ) : null}
          </>
        ) : undefined
      }
      trailing={
        <>
          {role ? <Text className="text-subhead text-label-2">{role}</Text> : null}
          {onManage ? <IconButton icon="ellipsis" label={`Ações para ${member.name}`} variant="plain" menuOnTap menu={manageMenu} /> : null}
        </>
      }
      chevron={false}
      onPress={() => go(`/perfil/${member.user_id}`)}
      menu={manageMenu}
    />
  );
});

interface MemberItem {
  member: ClubMember;
  first: boolean;
  last: boolean;
}

const memberKey = (item: MemberItem) => item.member.user_id;

export function MembersTab({ slug }: { slug: string }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { userId, clubRole, isDemo, refresh } = useApp();
  const { activeCycle } = useClubCycle();
  const gameId = activeCycle?.game?.id;
  const manager = isClubManager(clubRole);
  const query = useClubMembers(manager);
  const progress = useClassProgress(gameId, activeCycle?.month ?? '', false);
  const byMember = useMemo(() => new Map(progress.data?.map((row) => [row.user_id, row])), [progress.data]);
  const people = query.data ?? [];
  const members = useMemo(() => {
    const standing = (member: ClubMember) => progressRank(byMember.get(member.user_id)?.status ?? 'not_started');
    return (query.data ?? []).filter((person) => person.status === 'active').sort((left, right) => standing(left) - standing(right));
  }, [byMember, query.data]);
  const banned = people.filter((person) => person.status === 'banned');
  const me = members.find((member) => member.user_id === userId);
  const loading = query.isPending || (!!gameId && progress.isPending);
  const holding = useDelayedFlag(loading && !query.isError);

  const leave = async () => {
    const yes = await confirm({
      title: 'Sair deste clube?',
      message: 'Sua biblioteca pessoal é preservada. Para voltar, você precisa de um novo convite.',
      confirm: 'Sair',
      destructive: true,
    });
    if (!yes) return;
    if (isDemo) {
      toast({ message: 'Indisponível no modo demonstração.' });
      return;
    }
    try {
      await session.dataClient.manageClubMember(userId ?? '', 'leave');
    } catch (error) {
      toast({ message: clubErrorMessage(error), tone: 'error' });
      return;
    }
    await refresh();
    go('/clubes', { replace: true });
  };

  const unban = async (member: ClubMember) => {
    const yes = await confirm({
      title: `Remover o banimento de ${member.name}?`,
      message: 'A pessoa não volta sozinha: ela poderá entrar de novo com um convite.',
      confirm: 'Remover banimento',
    });
    if (!yes) return;
    if (isDemo) {
      toast({ message: 'Indisponível no modo demonstração.' });
      return;
    }
    try {
      await session.dataClient.manageClubMember(member.user_id, 'unban');
    } catch (error) {
      toast({ message: clubErrorMessage(error), tone: 'error' });
      return;
    }
    await refresh();
    void queryClient.invalidateQueries({ queryKey: keys.club(session) });
    void query.refetch();
    toast({ message: 'Banimento removido. A pessoa pode voltar com um novo convite.' });
  };

  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const items = useMemo(() => members.map((member, index) => ({ member, first: index === 0, last: index === members.length - 1 })), [members]);
  const manageFor = useCallback((member: ClubMember) => (manager && member.user_id !== userId && member.role !== 'owner' ? () => go(`/c/${slug}/moderacao`) : undefined), [manager, userId, slug]);
  const render = useCallback(
    ({ item }: { item: MemberItem }) => (
      <CardRow look={{ color, radius, edge }} first={item.first} last={item.last}>
        <MemberRow member={item.member} self={item.member.user_id === userId} row={byMember.get(item.member.user_id)} onManage={manageFor(item.member)} />
      </CardRow>
    ),
    [color, radius, edge, userId, byMember, manageFor],
  );
  const showList = !query.isError && !(loading || holding);

  const header = (
    <View className="min-h-11 flex-row items-center justify-between gap-3">
      <View className="min-w-0 flex-1">
        <Text heading="heading" className="text-headline tabular">
          {query.data ? `${members.length} ${members.length === 1 ? 'membro' : 'membros'}` : 'Membros'}
        </Text>
        {gameId ? (
          <View className="mt-1">
            <ProgressCounts rows={progress.data} />
          </View>
        ) : null}
      </View>
      <Button icon="user-plus" title="Convidar" size="sm" onPress={() => go(`/c/${slug}/convites`)} />
    </View>
  );

  const empty = query.isError ? (
    <EmptyState icon="cloud-off" title="Não foi possível carregar os membros" action={<Button variant="tinted" title="Tentar novamente" onPress={() => void query.refetch()} />} />
  ) : loading || holding ? (
    <MembersSkeleton shown={holding} />
  ) : null;

  const footer = showList ? (
    <>
      {manager && banned.length > 0 ? (
        <ListSection title="Banidos" footer="Remover o banimento não devolve a pessoa ao clube: ela poderá entrar de novo com um convite.">
          {bounded(banned, BANNED_MAX).map((member) => (
            <ListRow
              key={member.user_id}
              leading={<Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} size={40} />}
              title={member.name}
              subtitle="Banido"
              trailing={clubRole === 'owner' || member.role === 'member' ? <Button variant="gray" size="sm" title="Desbanir" onPress={() => void unban(member)} /> : undefined}
              chevron={false}
              onPress={() => go(`/c/${slug}/moderacao`)}
            />
          ))}
        </ListSection>
      ) : null}
      {clubRole !== 'owner' && me ? (
        <ListSection>
          <ListRow title="Sair do clube" destructive chevron={false} onPress={() => void leave()} />
        </ListSection>
      ) : null}
    </>
  ) : null;

  return <PageList data={showList ? items : []} renderItem={render} keyExtractor={memberKey} header={header} gap={16} ListEmptyComponent={empty} footer={footer} />;
}
