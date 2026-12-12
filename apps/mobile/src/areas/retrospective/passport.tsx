import { useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { PixelRatio, Platform, Share, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import {
  buildRetrospectivePassportModel,
  retrospectiveCopy,
  retrospectiveHref,
  type RatingScale,
  type RetrospectivePassportSubject,
  type RetrospectivePersonalSummary,
  type RetrospectiveYearData,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { getMobileSiteUrl } from '@/platform/config';
import { Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Segmented, Switch } from '@/ui/controls';
import { Card } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import { MemberPicker } from './shared';
import { bounded, FEW_MAX } from '@/ui/bounded';

const COLUMNS = 3;
const GAP = 10;
const IMAGE = { width: 1080, height: 1350 };

type Card = ComponentRef<typeof View>;

function imagePixels(value: number) {
  return Platform.OS === 'ios' ? value / PixelRatio.get() : value;
}

function captureCard(card: RefObject<Card | null>, fileName: string): Promise<string> {
  return captureRef(card, { format: 'png', result: 'tmpfile', width: imagePixels(IMAGE.width), height: imagePixels(IMAGE.height), fileName: fileName.replace(/\.png$/, '') });
}

function PassportPreview({ model, card }: { model: ReturnType<typeof buildRetrospectivePassportModel>; card: RefObject<Card | null> }) {
  const [width, setWidth] = useState(0);
  const cover = width ? (width - GAP * (COLUMNS - 1)) / COLUMNS : 0;
  return (
    <View className="aspect-[4/5] w-full overflow-hidden rounded-card border-hairline border-separator">
      <View ref={card} collapsable={false} accessibilityLabel={`${model.title}. ${model.subtitle}`} className="flex-1 bg-bg p-5">
        <View className="flex-row items-center gap-3.5">
          {model.isClub ? (
            <View className="size-12 items-center justify-center rounded-full bg-bg-2">
              <Icon name="users" size={20} color="accent-text" />
            </View>
          ) : (
            <Avatar src={model.avatarUrl} crop={model.avatarCrop} name={model.title} size={48} />
          )}
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-title2 text-label">
              {model.title}
            </Text>
            <Text numberOfLines={2} className="text-footnote text-label-2">
              {model.subtitle}
            </Text>
          </View>
        </View>
        <View className="min-h-0 flex-1 justify-center py-3" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          {cover ? (
            <View className="flex-row flex-wrap" style={{ gap: GAP }}>
              {bounded(model.covers, FEW_MAX).map((item) => (
                <Poster key={item.title} src={item.url} title={item.title} width={cover} radius={10} />
              ))}
            </View>
          ) : null}
        </View>
        <View className="flex-row flex-wrap justify-between gap-x-1.5 gap-y-2">
          {bounded(model.stats, FEW_MAX).map((stat) => (
            <View key={stat.label}>
              <Text className="tabular text-headline text-label">{stat.value}</Text>
              <Text className="text-caption2 text-label-2">{stat.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function RetrospectivePassport({ data, personal, scale, onSelectMember }: { data: RetrospectiveYearData; personal: RetrospectivePersonalSummary | null; scale: RatingScale; onSelectMember: (id: string) => void }) {
  const { club } = useApp();
  const [subject, setSubject] = useState<RetrospectivePassportSubject>(personal ? 'member' : 'club');
  const [showRating, setShowRating] = useState(true);
  const [busy, setBusy] = useState(false);
  const card = useRef<Card>(null);
  const lastCapture = useRef<string | null>(null);
  const activeSubject = personal ? subject : 'club';
  const model = useMemo(() => buildRetrospectivePassportModel(data, personal, activeSubject, showRating, scale), [activeSubject, data, personal, scale, showRating]);

  async function shareText() {
    const site = getMobileSiteUrl();
    const link = site ? `${site}${retrospectiveHref(club?.slug, data.year)}` : null;
    await Share.share({ title: retrospectiveCopy.passportTitle(data.year), message: link ? `${model.shareText}\n${link}` : model.shareText });
  }

  async function shareImage() {
    if (!(await Sharing.isAvailableAsync())) return false;
    if (lastCapture.current) releaseCapture(lastCapture.current);
    const uri = await captureCard(card, model.fileName).catch(() => null);
    lastCapture.current = uri;
    if (!uri) return false;
    await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: retrospectiveCopy.passportTitle(data.year) });
    return true;
  }

  async function share() {
    setBusy(true);
    try {
      if (!(await shareImage())) await shareText();
    } catch {
      toast({ message: retrospectiveCopy.passportShareFailed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-5">
      <PassportPreview model={model} card={card} />
      <Card className="gap-4 p-4">
        <Segmented
          label={retrospectiveCopy.passportOf}
          block
          value={activeSubject}
          onChange={setSubject}
          options={[...(personal ? [{ value: 'member' as const, label: retrospectiveCopy.passportMember }] : []), { value: 'club' as const, label: retrospectiveCopy.club }]}
        />
        {activeSubject === 'member' && personal ? <MemberPicker members={data.members} selectedId={personal.profile.id} onSelect={onSelectMember} label={retrospectiveCopy.passportOf} /> : null}
        <View className="min-h-11 flex-row items-center justify-between gap-3">
          <Text className="text-body text-label">{retrospectiveCopy.passportShowRating}</Text>
          <Switch label={retrospectiveCopy.passportShowRating} value={showRating} onChange={setShowRating} />
        </View>
        <Text className="text-footnote text-label-2">{retrospectiveCopy.passportPrivacy}</Text>
      </Card>
      <Button variant="gray" icon="share-2" title={retrospectiveCopy.passportShare} loading={busy} disabled={busy} onPress={() => void share()} />
    </View>
  );
}
