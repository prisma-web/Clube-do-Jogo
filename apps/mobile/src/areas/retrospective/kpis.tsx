import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  buildRetrospectiveKpis,
  retrospectiveCopy,
  type RatingScale,
  type RetrospectiveKpiDefinition,
  type RetrospectivePersonalSummary,
  type RetrospectiveView,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from '@/ui/base';
import { Card } from '@/ui/list';
import { GameRowButton } from './shared';
import { bounded, FEW_MAX } from '@/ui/bounded';

export function KpiStrip({ data, personal, view, scale, onOpen }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary | null; view: RetrospectiveView; scale: RatingScale; onOpen: (kpiId: string) => void }) {
  const kpis = buildRetrospectiveKpis(data, personal, view, scale);
  const scope = view === 'personal' && personal ? 'personal' : 'club';
  return (
    <Card>
      <View className="flex-row flex-wrap">
        {bounded(kpis, FEW_MAX).map((kpi, index) => (
          <Animated.View key={`${scope}-${kpi.id}`} entering={FadeIn.delay(Math.min(index, 12) * 40).duration(timing.open.duration)} style={{ width: '50%' }}>
            <Press feedback="row" label={retrospectiveCopy.kpiDetails(kpi.label, kpi.value)} onPress={() => onOpen(kpi.id)} className="min-w-0 px-4 py-3.5">
              <Text numberOfLines={1} className="tabular text-title2 text-label">
                {kpi.value}
              </Text>
              <View className="flex-row items-center gap-0.5">
                <Text numberOfLines={1} className="shrink text-footnote text-label-2">
                  {kpi.label}
                </Text>
                <Icon name="chevron-right" size={14} color="label-3" />
              </View>
            </Press>
          </Animated.View>
        ))}
      </View>
    </Card>
  );
}

export function KpiDetail({ kpi, onPick }: { kpi: RetrospectiveKpiDefinition; onPick: (month: string) => void }) {
  return (
    <View className="px-4 pb-6 pt-2">
      {kpi.rows.length ? (
        bounded(kpi.rows, FEW_MAX).map((row) => (
          <GameRowButton key={row.month} month={row.month} gameId={row.gameId} title={row.title} coverUrl={row.coverUrl} onPress={() => onPick(row.month)}>
            <View className="shrink-0 items-end">
              <Text className="tabular text-subhead font-semibold text-label">{row.value}</Text>
              {row.caption ? <Text className="tabular text-footnote text-label-2">{row.caption}</Text> : null}
            </View>
          </GameRowButton>
        ))
      ) : (
        <Text className="py-6 text-center text-subhead text-label-2">{kpi.emptyText}</Text>
      )}
    </View>
  );
}
