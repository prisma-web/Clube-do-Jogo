import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { useClassProgress } from '@clube-do-jogo/client';
import { projectedProgress, withProjectedProgress, type GameStatus } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { CycleActions, CycleHero } from './CycleHero';
import { useClubCycle } from './use-club-cycle';

export function ClubCard({ label, href, hrefLabel = 'Ver tudo', children }: { label: string; href?: string; hrefLabel?: string; children: ReactNode }) {
  return (
    <View accessibilityLabel={label} className="overflow-hidden rounded-card bg-surface-card">
      <View className="min-h-11 flex-row items-center justify-between gap-3 pl-4 pr-2 pt-1">
        <Text accessibilityRole="header" className="text-headline">
          {label}
        </Text>
        {href ? (
          <Press feedback="none" label={`${hrefLabel}: ${label}`} onPress={() => go(href)} className="min-h-11 flex-row items-center gap-0.5 px-2">
            <Text className="text-subhead font-medium text-accent-text">{hrefLabel}</Text>
            <Icon name="chevron-right" size={16} color="accent-text" />
          </Press>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function NowTab({ slug, onOpenMembers, conversation }: { slug: string; onOpenMembers: () => void; conversation: ReactNode }) {
  const { userId, isAdmin } = useApp();
  const { activeCycle } = useClubCycle();
  const game = activeCycle?.game ?? null;
  const progress = useClassProgress(game?.id, activeCycle?.month ?? '', false);
  const [diaryStatus, setDiaryStatus] = useState<{ gameId: string; status: GameStatus | null } | null>(null);
  const mine = diaryStatus && diaryStatus.gameId === game?.id ? projectedProgress(diaryStatus.status) : null;
  const rows = progress.data && withProjectedProgress(progress.data, userId, mine);
  const base = `/c/${slug}`;

  return (
    <View className="gap-4">
      {game && activeCycle ? (
        <CycleHero
          game={game}
          cycle={activeCycle}
          rows={rows}
          onOpenProgress={onOpenMembers}
          actions={<CycleActions game={game} onStatus={(status) => setDiaryStatus({ gameId: game.id, status })} />}
        />
      ) : (
        <View accessibilityLabel="Jogo do ciclo" className="min-h-52 justify-center rounded-card bg-surface-card px-5 py-6">
          <Text display className="text-title3">
            {isAdmin ? 'Escolha o primeiro jogo do clube' : 'O clube ainda não começou'}
          </Text>
          <Text className="mt-1 text-subhead text-label-2">
            {isAdmin
              ? 'Abra um jogo no catálogo e defina-o como jogo do clube. A conversa e a votação abrem junto.'
              : 'Quando um administrador escolher o primeiro jogo, ele aparece aqui.'}
          </Text>
          {isAdmin ? (
            <View className="mt-4 self-start">
              <Button variant="tinted" size="sm" title="Abrir catálogo" onPress={() => go('/jogos')} />
            </View>
          ) : null}
        </View>
      )}
      {conversation}
      <ClubCard label="Próximo encontro" href={`${base}/encontros`} hrefLabel="Todos">
        <View className="px-4 pb-4">
          <Text className="text-subhead text-label-2">Veja os encontros do clube, confirme presença e vote nas datas.</Text>
        </View>
      </ClubCard>
    </View>
  );
}
