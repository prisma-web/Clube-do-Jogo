import { memo, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import Animated, { FadeInLeft, useReducedMotion } from 'react-native-reanimated';
import {
  buildRetrospectiveMapNodes,
  motionStagger,
  gameCoverUrl,
  retrospectiveCopy,
  retrospectiveOriginLabel,
  type RatingScale,
  type ResolvedRetrospectiveComparison,
  type RetrospectiveMapNode,
  type RetrospectivePersonalSummary,
  type RetrospectiveScope,
  type RetrospectiveStage,
} from '@clube-do-jogo/domain';
import { timing } from '@/theme/motion';
import { Icon, Press, Text } from '@/ui/base';
import { useScreenScroll } from '@/ui/screen';
import { DottedLine, ProgressRing, RoundCover } from './shared';
import { bounded, FEW_MAX } from '@/ui/bounded';

const MEDALLION = 60;
const MEDALLION_INSET = Math.round(MEDALLION * 0.09);
export const MEDALLION_COVER = MEDALLION - MEDALLION_INSET * 2;
const ROW_GAP = 12;
const ENTER_STEP = 40;
const FOLLOW_MARGIN = 120;

function useFollowRow(active: boolean) {
  const row = useRef<ComponentRef<typeof View>>(null);
  const scroller = useScreenScroll();
  const reduced = useReducedMotion();
  useEffect(() => {
    const scroll = scroller?.current;
    const inner = scroll?.getInnerViewRef();
    if (!active || !scroll || !inner || !row.current) return;
    row.current.measureLayout(
      inner,
      (_x, y) => scroll.scrollTo({ y: Math.max(0, y - FOLLOW_MARGIN), animated: !reduced }),
      () => undefined,
    );
  }, [active, reduced, scroller]);
  return row;
}

const Medallion = memo(function Medallion({ node, selected, scope, delay }: { node: RetrospectiveMapNode; selected: boolean; scope: RetrospectiveScope; delay: number }) {
  const dim = node.tone === 'skipped' && scope === 'personal';
  return (
    <View style={{ width: MEDALLION, height: MEDALLION }}>
      {selected ? <View pointerEvents="none" className="absolute rounded-full border-[3px] border-accent" style={{ top: -3, left: -3, right: -3, bottom: -3 }} /> : null}
      <ProgressRing ratio={node.ratio} tone={node.tone} size={MEDALLION} strokeWidth={4} delay={delay} />
      <View className="absolute" style={{ top: MEDALLION_INSET, left: MEDALLION_INSET }}>
        <RoundCover src={gameCoverUrl(node.stage.game.image_url)} size={MEDALLION_COVER} dim={dim} />
      </View>
      {node.stage.reward ? (
        <View accessibilityLabel={node.stage.reward.name} className="absolute -right-0.5 -top-0.5 size-6 items-center justify-center rounded-full border-hairline border-separator bg-raised">
          <Icon name="gift" size={14} />
        </View>
      ) : null}
    </View>
  );
});

function TrailRow({ node, index, last, selected, follow, scope, onSelect }: { node: RetrospectiveMapNode; index: number; last: boolean; selected: boolean; follow: boolean; scope: RetrospectiveScope; onSelect: (month: string) => void }) {
  const { stage } = node;
  const row = useFollowRow(selected && follow);
  return (
    <Animated.View ref={row} entering={FadeInLeft.delay(motionStagger(index, ENTER_STEP)).duration(timing.open.duration).easing(timing.open.easing)} className="relative">
      {last ? null : (
        <View pointerEvents="none" className="absolute" style={{ left: 33, top: 70 }}>
          <DottedLine height={ROW_GAP + 10} />
        </View>
      )}
      <Press
        feedback="row"
        label={`${stage.label}: ${stage.game.title}`}
        accessibilityState={{ selected }}
        onPress={() => onSelect(stage.month)}
        className={`min-h-[72px] w-full min-w-0 flex-row items-center gap-3.5 rounded-control p-1.5 pr-3 ${selected ? 'bg-accent-soft' : ''}`}
      >
        <View className="p-0.5">
          <Medallion node={node} selected={selected} scope={scope} delay={motionStagger(index, ENTER_STEP) + timing.open.duration} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-footnote text-label-2">
            {stage.label}
            {stage.status === 'active' ? <Text className="text-footnote text-accent-text">{retrospectiveCopy.nowSuffix}</Text> : null}
          </Text>
          <Text numberOfLines={1} className="mt-0.5 text-body font-semibold text-label">
            {stage.game.title}
          </Text>
          <View className="mt-0.5 min-w-0 flex-row items-center gap-1">
            {node.tone === 'finished' ? <Icon name="circle-check" size={12} color="sys-green" /> : null}
            <Text numberOfLines={1} className="min-w-0 shrink text-footnote text-label-2">
              {node.meta}
            </Text>
          </View>
          {node.against ? (
            <Text numberOfLines={1} className="text-footnote text-label-3">
              {node.against}
            </Text>
          ) : null}
        </View>
      </Press>
    </Animated.View>
  );
}

export function RetrospectiveMap({ stages, scope, personal, comparison, selectedMonth, follow, scale, onSelect }: { stages: RetrospectiveStage[]; scope: RetrospectiveScope; personal: RetrospectivePersonalSummary | null; comparison: ResolvedRetrospectiveComparison; selectedMonth: string | null; follow: boolean; scale: RatingScale; onSelect: (month: string) => void }) {
  const nodes = useMemo(() => buildRetrospectiveMapNodes(stages, scope, personal, comparison, scale), [comparison, personal, scale, scope, stages]);
  if (!nodes.length) return null;
  return (
    <View>
      <View className="items-start pl-1">
        <Text className="text-footnote text-label-2">{retrospectiveOriginLabel(nodes[0].stage)}</Text>
        <View className="ml-[29px]">
          <DottedLine height={16} />
        </View>
      </View>
      <View style={{ gap: ROW_GAP }}>
        {bounded(nodes, FEW_MAX).map((node, index) => (
          <TrailRow key={node.stage.month} node={node} index={index} last={index === nodes.length - 1} selected={node.stage.month === selectedMonth} follow={follow} scope={scope} onSelect={onSelect} />
        ))}
      </View>
    </View>
  );
}
