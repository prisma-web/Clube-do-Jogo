import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { View } from 'react-native';
import type { ClubMembership } from '@clube-do-jogo/data';
import { clubErrorMessage, clubRoleLabels, isClubTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { CURRENT_CLUB_PATH } from '@/lib/nav-intent';
import { toast } from '@/ui/overlayStore';
import { Icon, Press, Text } from '@/ui/base';
import { ListRow } from '@/ui/list';
import { ClubMark } from '@/components/club-mark';
import { Sheet } from '@/ui/sheet';

export { ClubMark };

function FullWidthRows({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View className="-mx-4 border-y-hairline border-separator">
      {rows.map((row, index) => (
        <Fragment key={row.key ?? index}>
          {index > 0 ? <View className="h-hairline bg-separator" /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export function ClubTitle({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Press feedback="none" label={`${name}, trocar de clube`} accessibilityHint="Abre a lista dos seus clubes." onPress={onPress} className="-mx-2 min-h-11 min-w-0 flex-row items-center gap-1 px-2">
      <Text accessibilityRole="header" display numberOfLines={1} className="shrink text-headline">
        {name}
      </Text>
      <Icon name="chevron-down" size={16} color="label-2" />
    </Press>
  );
}

export function ClubSwitcherSheet({ open, onClose, tab }: { open: boolean; onClose: () => void; tab?: string | null }) {
  const { clubs, club, selectClub } = useApp();
  const pick = (target: ClubMembership) => {
    onClose();
    if (target.id === club?.id) return;
    selectClub(target.id).then(
      () => go(isClubTab(tab) && tab !== 'agora' ? `${CURRENT_CLUB_PATH}?aba=${tab}` : CURRENT_CLUB_PATH),
      (error: unknown) => toast({ message: clubErrorMessage(error), tone: 'error' }),
    );
  };
  const elsewhere = () => {
    onClose();
    go('/clubes');
  };
  return (
    <Sheet open={open} onClose={onClose} title="Seus clubes">
      <View className="gap-6 pt-1">
        {clubs.length > 0 ? (
          <FullWidthRows>
            {clubs.map((item) => (
              <ListRow
                key={item.id}
                leading={<ClubMark club={item} />}
                title={item.name}
                subtitle={clubRoleLabels[item.role]}
                selected={item.id === club?.id}
                trailing={item.id === club?.id ? <Icon name="check" size={20} color="accent-text" /> : undefined}
                chevron={false}
                onPress={() => pick(item)}
              />
            ))}
          </FullWidthRows>
        ) : null}
        <FullWidthRows>
          <ListRow leading={<Icon name="plus" size={20} color="accent-text" />} title={<Text className="text-accent-text">Criar clube</Text>} chevron={false} onPress={elsewhere} />
          <ListRow leading={<Icon name="key-round" size={20} color="accent-text" />} title={<Text className="text-accent-text">Entrar com código</Text>} chevron={false} onPress={elsewhere} />
        </FullWidthRows>
      </View>
    </Sheet>
  );
}
