import type { ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  EMPTY_SHELF_FILTERS,
  SHELF_ORDER_LABELS,
  countGames,
  ratingForScale,
  type ShelfFilters,
  type ShelfOrder,
} from '@clube-do-jogo/domain';
import { ButtonPair } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet, SheetScrollView } from '@/components/Sheet';
import { useRatingScale } from '@/hooks/use-rating-scale';
import { formatRatingValue } from '@/lib/format';
import { pressedStyle, spacing, themedStyles } from '@/theme';

const ORDERS = Object.keys(SHELF_ORDER_LABELS) as ShelfOrder[];
const MINIMUM_RATINGS = [4, 6, 8, 10];

export function ShelfFilterSheet({ visible, filters, onChange, platforms, genres, years, total, onEditPlatforms, onClose }: {
  visible: boolean;
  filters: ShelfFilters;
  onChange: (patch: Partial<ShelfFilters>) => void;
  platforms: ReadonlyArray<{ id: number; name: string }>;
  genres: readonly string[];
  years: readonly number[];
  total: number;
  onEditPlatforms: () => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const [scale] = useRatingScale();
  const { platformId, genre, year, minRating, order } = EMPTY_SHELF_FILTERS;
  return (
    <Sheet
      visible={visible}
      title="Filtros"
      onClose={onClose}
      footer={
        <ButtonPair
          negative={{ label: 'Limpar', onPress: () => onChange({ platformId, genre, year, minRating, order }) }}
          positive={{ label: `Ver ${countGames(total)}`, onPress: onClose }}
        />
      }
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        <Group title="Ordem">
          {ORDERS.map(value => <Chip key={value} label={SHELF_ORDER_LABELS[value]} selected={filters.order === value} onPress={() => onChange({ order: value })} />)}
        </Group>
        <Group
          title="Console"
          action={
            <Pressable onPress={onEditPlatforms} accessibilityRole="button" style={pressedStyle(styles.action)}>
              <Text style={styles.actionLabel}>Editar meus consoles</Text>
            </Pressable>
          }
        >
          {platforms.map(({ id, name }) => (
            <Chip key={id} label={name} selected={filters.platformId === id} onPress={() => onChange({ platformId: filters.platformId === id ? null : id })} />
          ))}
        </Group>
        {genres.length ? (
          <Group title="Gênero">
            {genres.map(value => <Chip key={value} label={value} selected={filters.genre === value} onPress={() => onChange({ genre: filters.genre === value ? null : value })} />)}
          </Group>
        ) : null}
        {years.length ? (
          <Group title="Ano de lançamento">
            {years.map(value => <Chip key={value} label={String(value)} selected={filters.year === value} onPress={() => onChange({ year: filters.year === value ? null : value })} />)}
          </Group>
        ) : null}
        <Group title="Nota mínima">
          {MINIMUM_RATINGS.map(value => (
            <Chip
              key={value}
              icon="star"
              label={`${formatRatingValue(ratingForScale(value, scale))}${value < 10 ? '+' : ''}`}
              selected={filters.minRating === value}
              onPress={() => onChange({ minRating: filters.minRating === value ? null : value })}
            />
          ))}
        </Group>
      </SheetScrollView>
    </Sheet>
  );
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View>
      <View style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{title}</Text>
        {action}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>{children}</ScrollView>
    </View>
  );
}

const useStyles = themedStyles(colors => ({
  content: { paddingVertical: spacing.sm, gap: spacing.xs },
  groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, paddingHorizontal: spacing.lg },
  groupTitle: { fontSize: 15, fontWeight: '700', color: colors.foreground },
  action: { minHeight: 44, justifyContent: 'center' },
  actionLabel: { fontSize: 14, fontWeight: '700', color: colors.violet300 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 5 },
}));
