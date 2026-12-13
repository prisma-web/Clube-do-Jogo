import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import PagerView from 'react-native-pager-view';
import { Image, type ImageContentPosition } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MINOR_CHANGES_TITLE, moreProductUpdatesLabel, productUpdateSlides, productUpdateTitle, shouldShowProductUpdate, type ProductUpdateDigest, type ProductUpdateSlide } from '@clube-do-jogo/domain';
import { go, goBack } from '@/lib/nav';
import { imageUrl, isProductUpdateAutoOpenEnabled } from '@/platform/config';
import { Icon, Press, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { EmptyState } from '@/ui/feedback';
import { TopBar } from '@/ui/screen';
import { useProductUpdateDigest } from './product-updates';

export const PRODUCT_UPDATES_PATH = '/novidades';

type SlideRow =
  | { kind: 'image'; key: string; src: string | null; alt: string; position: ImageContentPosition }
  | { kind: 'minor-title'; key: string }
  | { kind: 'version'; key: string; version: string; first: boolean }
  | { kind: 'change'; key: string; text: string }
  | { kind: 'step'; key: string; eyebrow: string; title: string; body: string }
  | { kind: 'highlight'; key: string; text: string; first: boolean };

function slideRows({ step, minor }: ProductUpdateSlide): SlideRow[] {
  const rows: SlideRow[] = [];
  if (step?.image) rows.push({ kind: 'image', key: 'image', src: imageUrl(step.image.src), alt: step.image.alt, position: step.image.position ?? 'center' });
  if (minor) {
    rows.push({ kind: 'minor-title', key: 'minor' });
    minor.forEach((release, at) => {
      if (minor.length > 1) rows.push({ kind: 'version', key: `version:${release.version}`, version: release.version, first: at === 0 });
      release.changes.forEach((text, index) => rows.push({ kind: 'change', key: `change:${release.version}:${index}`, text }));
    });
  }
  if (step) {
    rows.push({ kind: 'step', key: 'step', eyebrow: step.eyebrow, title: step.title, body: step.body });
    step.highlights?.forEach((text, index) => rows.push({ kind: 'highlight', key: `highlight:${index}`, text, first: index === 0 }));
  }
  return rows;
}

const rowKey = (row: SlideRow) => row.key;
const rowType = (row: SlideRow) => row.kind;

function SlideRowView({ row }: { row: SlideRow }) {
  switch (row.kind) {
    case 'image':
      return (
        <View className="mb-4 min-h-[240px] overflow-hidden rounded-card border-hairline border-separator bg-fill-3">
          <Image source={row.src ?? undefined} cachePolicy="memory-disk" accessibilityLabel={row.alt} contentFit="cover" contentPosition={row.position} style={{ width: '100%', aspectRatio: 4 / 3 }} />
        </View>
      );
    case 'minor-title':
      return (
        <Text accessibilityRole="header" className="mb-4 text-headline text-label">
          {MINOR_CHANGES_TITLE}
        </Text>
      );
    case 'version':
      return <Text className={`mb-2.5 text-footnote text-label-2 ${row.first ? '' : 'mt-4'}`}>{row.version}</Text>;
    case 'change':
      return (
        <View className="mb-1.5 flex-row gap-2 pl-1">
          <Text className="text-subhead text-label-2">•</Text>
          <Text className="min-w-0 flex-1 text-subhead text-label-2">{row.text}</Text>
        </View>
      );
    case 'step':
      return (
        <View>
          <Text className="text-footnote font-medium text-accent-text">{row.eyebrow}</Text>
          <Text accessibilityRole="header" display className="mt-1.5 text-title1 text-label">
            {row.title}
          </Text>
          <Text className="mt-3 text-body text-label-2">{row.body}</Text>
        </View>
      );
    case 'highlight':
      return (
        <View className={`flex-row items-start gap-2.5 ${row.first ? 'mt-4' : 'mt-2'}`}>
          <View className="mt-0.5">
            <Icon name="check-circle-2" size={16} color="accent-text" />
          </View>
          <Text className="min-w-0 flex-1 text-subhead text-label">{row.text}</Text>
        </View>
      );
  }
}

const renderRow = ({ item }: { item: SlideRow }) => <SlideRowView row={item} />;

function Slide({ slide }: { slide: ProductUpdateSlide }) {
  const { step } = slide;
  useEffect(() => {
    const src = imageUrl(step?.image?.src);
    if (src) void Image.prefetch(src);
  }, [step]);
  const rows = useMemo(() => slideRows(slide), [slide]);
  return <FlashList data={rows} renderItem={renderRow} keyExtractor={rowKey} getItemType={rowType} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24 }} />;
}

function Steps({ digest, onFinish }: { digest: ProductUpdateDigest; onFinish: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const pager = useRef<PagerView>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const page = digest.pages[Math.min(pageIndex, digest.pages.length - 1)];
  const slides = productUpdateSlides(page);
  const current = slides[Math.min(stepIndex, slides.length - 1)];
  const finalStep = stepIndex >= slides.length - 1;
  const more = finalStep ? moreProductUpdatesLabel(digest.pages.slice(pageIndex + 1)) : null;
  const to = (index: number) => {
    const next = Math.max(0, Math.min(slides.length - 1, index));
    pager.current?.setPage(next);
    setStepIndex(next);
  };
  return (
    <View className="flex-1">
      <View className="min-h-14 flex-row items-center gap-3 pl-4 pr-3" style={{ paddingTop: top + 4, paddingBottom: 4 }}>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" numberOfLines={1} className="text-headline text-label">
            {productUpdateTitle(page)}
          </Text>
          <Text numberOfLines={1} className="text-footnote text-label-2">{`Novidades da ${current.version}`}</Text>
        </View>
        <IconButton icon="x" label="Fechar novidades" size="sm" onPress={onFinish} />
      </View>
      <PagerView key={pageIndex} ref={pager} style={{ flex: 1 }} initialPage={0} onPageSelected={(e) => setStepIndex(e.nativeEvent.position)}>
        {slides.map((slide, index) => (
          <View key={`${pageIndex}-${index}`} collapsable={false}>
            <Slide slide={slide} />
          </View>
        ))}
      </PagerView>
      <View className="border-t-hairline border-separator px-4 pt-3" style={{ paddingBottom: bottom + 16 }}>
        <View accessibilityLabel={`Passo ${stepIndex + 1} de ${slides.length}`} className="mb-3 flex-row justify-center gap-1.5">
          {slides.map((slide, index) => (
            <Press
              key={`${pageIndex}-${index}`}
              feedback="none"
              hitSlop={12}
              label={`Ir para o passo ${index + 1}: ${slide.version}, ${slide.label}`}
              accessibilityState={{ selected: index === stepIndex }}
              onPress={() => to(index)}
              className={`h-2 rounded-full ${index === stepIndex ? 'w-5 bg-accent' : 'w-2 bg-fill'}`}
            />
          ))}
        </View>
        {more ? (
          <View className="mb-2">
            <Button
              block
              variant="plain"
              title={more}
              onPress={() => {
                setPageIndex((index) => Math.min(digest.pages.length - 1, index + 1));
                setStepIndex(0);
              }}
            />
          </View>
        ) : null}
        <View className="flex-row gap-3">
          <Button grow={1} variant="gray" title="Anterior" disabled={stepIndex === 0} onPress={() => to(stepIndex - 1)} />
          {finalStep ? <Button grow={1} title="Começar" onPress={onFinish} /> : <Button grow={1} title="Próximo" onPress={() => to(stepIndex + 1)} />}
        </View>
      </View>
    </View>
  );
}

export function ProductUpdatesPage() {
  const { digest, markSeen } = useProductUpdateDigest();
  const seen = useRef(markSeen);
  useEffect(() => {
    seen.current = markSeen;
  });
  useEffect(() => () => seen.current(), []);
  if (!digest)
    return (
      <View className="flex-1">
        <TopBar back="/conta" title="Novidades" />
        <EmptyState icon="sparkles" title="Sem novidades por enquanto" message="As novidades de cada versão do app aparecem aqui." />
      </View>
    );
  return (
    <Steps
      digest={digest}
      onFinish={() => {
        markSeen();
        goBack('/inicio');
      }}
    />
  );
}

export function ProductUpdateGate() {
  const { digest } = useProductUpdateDigest();
  const shown = useRef(false);
  const show = shouldShowProductUpdate({ loading: digest === null, seen: !digest?.pending, reopenSignal: 0, closedSignal: -1, autoOpenEnabled: isProductUpdateAutoOpenEnabled() });
  useEffect(() => {
    if (!show || shown.current) return;
    shown.current = true;
    go(PRODUCT_UPDATES_PATH);
  }, [show]);
  return null;
}
