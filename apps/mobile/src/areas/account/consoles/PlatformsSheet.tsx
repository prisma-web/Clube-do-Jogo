import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useMyPlatforms, useTogglePlatform } from '@clube-do-jogo/client';
import { ACCOUNT_MESSAGES, accountLabels } from '@clube-do-jogo/domain';
import { platformCatalog } from '@clube-do-jogo/domain/catalog-taxonomy';
import { Icon, Press, Text } from '@/ui/base';
import { SearchField } from '@/ui/fields';
import { Sheet } from '@/ui/sheet';
import { ConsoleIcon } from './ConsoleIcon';

function matches(item: (typeof platformCatalog)[number], term: string) {
  return !term || [item.name, item.abbreviation, ...item.aliases].some((name) => name.toLocaleLowerCase('pt-BR').includes(term));
}

export function PlatformsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const platforms = useMyPlatforms();
  const toggle = useTogglePlatform();
  const [filter, setFilter] = useState('');
  const owned = useMemo(() => new Set((platforms.data ?? []).map((item) => item.igdb_platform_id)), [platforms.data]);
  const term = filter.trim().toLocaleLowerCase('pt-BR');
  const visible = platformCatalog.filter((item) => matches(item, term));
  return (
    <Sheet open={open} onClose={onClose} title={accountLabels.consoles} size="full">
      <View className="gap-4 pb-4">
        <SearchField value={filter} onChangeText={setFilter} placeholder="Filtrar" accessibilityLabel="Filtrar consoles" />
        <View className="min-h-[352px] overflow-hidden rounded-card bg-surface-card">
          {visible.map((item, index) => {
            const has = owned.has(item.id);
            return (
              <View key={item.id}>
                {index > 0 ? <View className="ml-4 h-hairline bg-separator" /> : null}
                <Press
                  feedback="row"
                  label={item.name}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: has, disabled: !platforms.data }}
                  disabled={!platforms.data}
                  onPress={() => void toggle({ id: item.id, name: item.name, abbreviation: item.abbreviation }, has)}
                  className="min-h-11 flex-row items-center gap-3 px-4"
                >
                  <ConsoleIcon platform={{ igdb_platform_id: item.id, name: item.name }} size={20} color={has ? 'label' : 'label-2'} />
                  <Text numberOfLines={1} className={`min-w-0 flex-1 text-body text-label ${has ? 'font-semibold' : ''}`}>
                    {item.name}
                  </Text>
                  <View style={{ opacity: has ? 1 : 0 }}>
                    <Icon name="check" size={20} color="accent-text" />
                  </View>
                </Press>
              </View>
            );
          })}
          {visible.length === 0 ? <Text className="px-4 py-6 text-center text-subhead text-label-2">{ACCOUNT_MESSAGES.consolesEmpty}</Text> : null}
        </View>
      </View>
    </Sheet>
  );
}
