import { useCallback, useEffect } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRoute } from 'expo-router';
import type { NavigationProp } from 'expo-router/react-navigation';
import { Screen } from '@/components/Screen';
import { SwipeTabs } from '@/components/SwipeTabs';
import { GamesPanel, ListsPanel, OverviewPanel, PeoplePanel } from '@/features/search/SearchPanels';
import { GAME_ORDERS, LIST_ORDERS, NO_FILTERS, SEARCH_KINDS, pickOption, type SearchKind } from '@/features/search/search-filters';
import { leftTabSection } from '@/hooks/section-tab-core';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useSectionTab } from '@/hooks/use-section-tab';
import { pressedStyle, spacing, themedStyles, useThemeColors } from '@/theme';

type SearchParams = { em?: string; ordem?: string };

function useSearchParams() {
  const params = useLocalSearchParams<SearchParams>();
  const navigation = useNavigation<NavigationProp<{ jogos: SearchParams | undefined }, 'jogos'>>();
  const { key } = useRoute();
  const setParams = useCallback((next: SearchParams) => navigation.setParams(next), [navigation]);
  const changed = Boolean(params.em || params.ordem);
  useEffect(() => navigation.addListener('state', event => {
    if (changed && leftTabSection(event.data.state, key)) setParams({ em: undefined, ordem: undefined });
  }), [changed, key, navigation, setParams]);
  return { ...params, setParams };
}

export default function SearchScreen() {
  const colors = useThemeColors();
  const styles = useStyles();
  const { em, ordem, setParams } = useSearchParams();
  const kind = pickOption(SEARCH_KINDS, em);
  const [filters, setFilters] = useSectionTab(NO_FILTERS);
  const [draft, setDraft] = useSectionTab('');
  const typed = draft.trim();
  const debounced = useDebouncedValue(typed, 350);
  const search = typed ? debounced : '';

  const openKind = (next: SearchKind) => setParams({ em: next, ordem: undefined });
  const setOrder = (order: string) => setParams({ ordem: order });

  return (
    <Screen scroll={false} contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <View style={styles.field}>
          <Ionicons name="search" size={18} color={colors.zinc400} />
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Jogos, listas e pessoas"
            placeholderTextColor={colors.zinc500}
            style={styles.input}
            accessibilityLabel="Buscar"
            autoCorrect={false}
            returnKeyType="search"
            maxLength={120}
          />
          {draft ? (
            <Pressable onPress={() => setDraft('')} accessibilityRole="button" accessibilityLabel="Limpar busca" style={pressedStyle(styles.clear)}>
              <Ionicons name="close-circle" size={18} color={colors.zinc400} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <SwipeTabs fill options={SEARCH_KINDS} value={kind} onChange={openKind} accessibilityLabel="O que buscar" barStyle={styles.kinds}>
        {tab => {
          const order = tab === kind ? ordem : undefined;
          switch (tab) {
            case 'jogos': return <GamesPanel search={search} order={pickOption(GAME_ORDERS, order)} onOrder={setOrder} filters={filters} onFilters={setFilters} onKind={openKind} />;
            case 'listas': return <ListsPanel search={search} order={pickOption(LIST_ORDERS, order)} onOrder={setOrder} filters={filters} onFilters={setFilters} />;
            case 'pessoas': return <PeoplePanel search={search} />;
            default: return <OverviewPanel search={search} onKind={openKind} />;
          }
        }}
      </SwipeTabs>
    </Screen>
  );
}

const useStyles = themedStyles(colors => ({
  screen: { paddingHorizontal: 0, paddingTop: 0 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  kinds: { marginHorizontal: spacing.lg, marginVertical: spacing.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surfaceSoft,
    paddingLeft: spacing.md,
  },
  input: { flex: 1, height: '100%', color: colors.foreground, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
}));
