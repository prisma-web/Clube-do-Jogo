import { View } from 'react-native';
import type { ClubMembership, ClubRole } from '@clube-do-jogo/data';
import { clubHomeHref, clubTabHref, initials, isClubTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';

export const clubRoleLabel: Record<ClubRole, string> = { owner: 'Dono', admin: 'Administrador', member: 'Membro' };

export function ClubMark({ club, size = 36 }: { club: Pick<ClubMembership, 'name'>; size?: number }) {
  return (
    <View
      accessible={false}
      className="items-center justify-center bg-accent"
      style={{ width: size, height: size, borderRadius: size * 0.3, borderCurve: 'continuous' }}
    >
      <Text maxFontSizeMultiplier={1} className="font-bold text-accent-fg" style={{ fontSize: size * 0.36, lineHeight: size * 0.44 }}>
        {initials(club.name)}
      </Text>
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
  const { clubs, club } = useApp();
  const pick = (target: ClubMembership) => {
    onClose();
    go(isClubTab(tab) ? clubTabHref(target.slug, tab) : clubHomeHref(target.slug));
  };
  const elsewhere = () => {
    onClose();
    go('/clubes');
  };
  return (
    <Sheet open={open} onClose={onClose} title="Seus clubes">
      <View className="gap-6 pt-1">
        {clubs.length > 0 ? (
          <ListSection>
            {clubs.map((item) => (
              <ListRow
                key={item.id}
                leading={<ClubMark club={item} />}
                title={item.name}
                subtitle={clubRoleLabel[item.role]}
                selected={item.id === club?.id}
                trailing={item.id === club?.id ? <Icon name="check" size={20} color="accent-text" /> : undefined}
                chevron={false}
                onPress={() => pick(item)}
              />
            ))}
          </ListSection>
        ) : null}
        <ListSection>
          <ListRow leading={<Icon name="plus" size={20} color="accent-text" />} title={<Text className="text-accent-text">Criar clube</Text>} chevron={false} onPress={elsewhere} />
          <ListRow leading={<Icon name="key-round" size={20} color="accent-text" />} title={<Text className="text-accent-text">Entrar com código</Text>} chevron={false} onPress={elsewhere} />
        </ListSection>
      </View>
    </Sheet>
  );
}
