import type { ReactNode } from 'react';
import { View } from 'react-native';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';
import { Card } from '@/ui/list';

export function ClubCard({ label, href, hrefLabel = 'Ver tudo', children }: { label: string; href?: string; hrefLabel?: string; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <View className="min-h-11 flex-row items-center justify-between gap-3 pl-4 pr-2 pt-1">
        <Text heading="heading" className="text-headline">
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
    </Card>
  );
}
