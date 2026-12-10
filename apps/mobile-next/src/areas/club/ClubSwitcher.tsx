import { useId, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { SvgXml } from 'react-native-svg';
import { useClubPicture } from '@clube-do-jogo/client';
import type { ClubMembership, ClubRole } from '@clube-do-jogo/data';
import { avatarNativeTransform, clubArt, clubArtSvg, clubHomeHref, clubTabHref, initials, isClubTab } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';

export const clubRoleLabel: Record<ClubRole, string> = { owner: 'Dono', admin: 'Administrador', member: 'Membro' };

export function ClubMark({ club, size = 36 }: { club: Pick<ClubMembership, 'id' | 'name' | 'art' | 'pictureVersion'>; size?: number }) {
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const picture = useClubPicture(club);
  const xml = useMemo(() => clubArtSvg(clubArt(club), prefix), [club, prefix]);
  return (
    <View
      accessible={false}
      className="items-center justify-center overflow-hidden border-separator bg-fill-3"
      style={{ width: size, height: size, borderRadius: size * 0.3, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth }}
    >
      {picture ? (
        <Image source={picture.url} contentFit="cover" style={{ position: 'absolute', width: size, height: size, transform: avatarNativeTransform(picture.crop, size) }} />
      ) : (
        <>
          <SvgXml xml={xml} width={size} height={size} style={StyleSheet.absoluteFill} />
          <View className="absolute inset-0" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} />
          <Text
            maxFontSizeMultiplier={1}
            className="font-bold"
            style={{ color: '#fff', fontSize: size * 0.36, lineHeight: size * 0.44, textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}
          >
            {initials(club.name)}
          </Text>
        </>
      )}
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
