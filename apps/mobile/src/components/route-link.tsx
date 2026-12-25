import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLinkTarget } from '@clube-do-jogo/client';
import { gamePageLabels, linkLabels, linkPath, listLabels, profileLabels, type LinkKind, type LinkTarget } from '@clube-do-jogo/domain';
import { getMobileSiteUrl } from '@/platform';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import type { IconName } from '@/ui/base';

const SITE = 'https://clubedojogo.prismasoft.net';

const MISSING: Record<LinkKind, { icon: IconName; title: string; message?: string }> = {
  jogo: { icon: 'gamepad-2', title: gamePageLabels.notFound },
  perfil: { icon: 'user-round', title: profileLabels.notFoundTitle, message: profileLabels.notFoundMessage },
  lista: { icon: 'list-x', title: listLabels.notFound, message: listLabels.notFoundMessage },
};

export function siteLink(kind: LinkKind, target: LinkTarget) {
  return `${getMobileSiteUrl() ?? SITE}${linkPath(kind, target)}`;
}

export function WithRouteLink({ kind, children }: { kind: LinkKind; children: (id: string, target: LinkTarget) => ReactNode }) {
  const { id: raw = '' } = useLocalSearchParams<{ id: string }>();
  const link = useLinkTarget(kind, raw);
  if (link.missing) {
    const { icon, title, message } = MISSING[kind];
    return (
      <View className="flex-1 justify-center">
        <EmptyState icon={icon} title={title} message={message} />
      </View>
    );
  }
  if (link.error || link.offline)
    return (
      <View className="flex-1 justify-center">
        <EmptyState
          icon="cloud-off"
          title={linkLabels.failedTitle}
          message={link.offline ? linkLabels.offline : link.error?.message}
          action={<Button variant="tinted" size="sm" title={linkLabels.retry} onPress={link.retry} />}
        />
      </View>
    );
  return link.id && link.target ? children(link.id, link.target) : null;
}
