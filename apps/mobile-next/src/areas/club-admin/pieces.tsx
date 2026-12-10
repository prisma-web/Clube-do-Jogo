import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { account, useClubAppearance, type ClientSession } from '@clube-do-jogo/client';
import { DEMO_CLUB, type ClubAppearance, type ClubMembership, type ClubPhoto, type DataSupabaseClient } from '@clube-do-jogo/data';
import {
  appSellsPremium,
  avatarCropPlacement,
  clubArt,
  clubHomeHref,
  isClubArt,
  isMeetingChanged,
  MEETING_STATUS_LABELS,
  RSVP_LABELS,
  RSVP_ORDER,
  UserFacingError,
  type ClubMeeting,
  type MeetingStatus,
  type RsvpStatus,
} from '@clube-do-jogo/domain';
import { calendarTile, composeDateTime, dateTimeFieldError, formatClockMinutes, formatWeekdayTime, parseClockTime } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { CURRENT_CLUB } from '@/lib/nav-intent';
import { getApiBaseUrl, getMobileSiteUrl, imageUrl } from '@/platform/config';
import { hexMix, useColor, useDark } from '@/theme';
import { haptic, Icon, Press, Text, type IconName } from '@/ui/base';
import { Button } from '@/ui/button';
import { DatePicker } from '@/ui/date-picker';
import { EmptyState, Skeleton } from '@/ui/feedback';
import { TextField } from '@/ui/fields';
import { Screen } from '@/ui/screen';
import { ClubArtwork } from './club-art';

export const SELLS_PREMIUM = appSellsPremium(Platform.OS, process.env.EXPO_PUBLIC_DISTRIBUTION);

export function siteOrigin(): string {
  return (getMobileSiteUrl() || getApiBaseUrl() || 'https://clubedojogo.prismasoft.net').replace(/\/+$/, '');
}

export function useClubBySlug(slug: string | undefined): { club: ClubMembership | null; ready: boolean } {
  const { ready, isDemo, clubs, club } = useApp();
  if (!ready) return { club: null, ready: false };
  if (isDemo) return { club: !slug || slug === CURRENT_CLUB || slug === DEMO_CLUB.slug ? DEMO_CLUB : null, ready: true };
  if (!slug || slug === CURRENT_CLUB) return { club, ready: true };
  return { club: clubs.find((item) => item.slug === slug) ?? null, ready: true };
}

export function ClubRoute({ slug, children }: { slug: string | undefined; children: (club: ClubMembership) => ReactNode }) {
  const { club, ready } = useClubBySlug(slug);
  if (club) return children(club);
  return (
    <Screen back>
      {ready ? (
        <EmptyState
          icon="users-round"
          title="Clube indisponível"
          message="Você não participa deste clube ou ele foi arquivado. Confira seu convite ou escolha um dos seus clubes."
          action={<Button title="Ver meus clubes" onPress={() => go('/clubes')} />}
        />
      ) : (
        <View className="gap-6">
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-64 w-full rounded-card" />
          <Skeleton className="h-11 w-full rounded-button" />
        </View>
      )}
    </Screen>
  );
}

export function useOpenNewClub() {
  const { clubs, refresh, selectClub } = useApp();
  const [pending, setPending] = useState<string | null>(null);
  const arrived = pending ? clubs.find((club) => club.slug === pending) : undefined;
  useEffect(() => {
    if (!pending) return;
    const open = (to: () => Promise<void> | void) => {
      setPending(null);
      void Promise.resolve(to()).catch(() => go(clubHomeHref(pending)));
    };
    if (arrived) {
      open(async () => {
        await selectClub(arrived.id);
        go('/clube');
      });
      return;
    }
    const timer = setTimeout(() => open(() => go(clubHomeHref(pending))), 4000);
    return () => clearTimeout(timer);
  }, [arrived, pending, selectClub]);
  return {
    opening: !!pending,
    open: (slug: string) => {
      void refresh();
      setPending(slug);
    },
  };
}

const TONES = { accent: 'accent', green: 'sys-green', orange: 'sys-orange', red: 'sys-red', neutral: 'sys-gray' } as const;
export type PillTone = keyof typeof TONES;

export function useTone(tone: PillTone) {
  const color = useColor(TONES[tone]);
  const label = useColor('label');
  const dark = useDark();
  return { color, ink: hexMix(color, label, dark ? 0.52 : 0.22), soft: (alpha: number) => `${color.slice(0, 7)}${Math.round(alpha * 255).toString(16).padStart(2, '0')}` };
}

export function Pill({ tone = 'neutral', icon, label }: { tone?: PillTone; icon?: IconName; label: string }) {
  const { ink, soft } = useTone(tone);
  return (
    <View className="h-6 shrink-0 flex-row items-center gap-1 rounded-full px-2.5" style={{ backgroundColor: soft(0.18) }}>
      {icon ? <Icon name={icon} size={14} color={ink} strokeWidth={2.6} /> : null}
      <Text numberOfLines={1} className="text-caption font-semibold" style={{ color: ink }}>
        {label}
      </Text>
    </View>
  );
}

const STATUS_TONE: Record<MeetingStatus, PillTone> = { proposed: 'orange', planning: 'accent', scheduled: 'green', cancelled: 'red', done: 'neutral' };
export const RSVP_TONE: Record<RsvpStatus, PillTone> = { going: 'green', maybe: 'orange', not_going: 'red' };
export const RSVP_ICON: Record<RsvpStatus, IconName> = { going: 'check', maybe: 'circle-help', not_going: 'x' };

export function MeetingStatusPill({ status }: { status: MeetingStatus }) {
  return <Pill tone={STATUS_TONE[status]} label={MEETING_STATUS_LABELS[status]} />;
}

export function ChangedPill({ meeting }: { meeting: Pick<ClubMeeting, 'status' | 'changed_at'> }) {
  return isMeetingChanged(meeting) ? <Pill tone="orange" label="Alterado" /> : null;
}

export function RsvpPill({ status }: { status: RsvpStatus }) {
  return <Pill tone={RSVP_TONE[status]} icon={RSVP_ICON[status]} label={RSVP_LABELS[status]} />;
}

export function DateTile({ date }: { date: string | null }) {
  const tile = date ? calendarTile(date) : null;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={`size-12 shrink-0 items-center justify-center rounded-control ${tile ? 'bg-fill-3' : 'border-[1.5px] border-separator'}`}>
      {tile ? (
        <>
          <Text className="text-caption2 font-semibold text-accent-text" style={{ lineHeight: 12 }}>
            {tile.month}
          </Text>
          <Text className="tabular text-title3 font-semibold text-label" style={{ lineHeight: 24 }}>
            {String(tile.day)}
          </Text>
        </>
      ) : (
        <Text className="text-title3 text-label-3">?</Text>
      )}
    </View>
  );
}

export function MeetingFacts({ meeting }: { meeting: Pick<ClubMeeting, 'starts_at' | 'location_name' | 'mode' | 'status'> }) {
  const when = meeting.starts_at ? formatWeekdayTime(meeting.starts_at) : 'Data a definir';
  const place = meeting.location_name || (meeting.mode === 'online' ? 'Online' : null);
  return (
    <View className="mt-1 min-w-0 flex-row flex-wrap gap-x-4 gap-y-0.5">
      <View className="flex-row items-center gap-1.5">
        <Icon name="clock-3" size={16} color="label-3" />
        <Text className="tabular text-subhead text-label-2">{when}</Text>
      </View>
      {place ? (
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Icon name={meeting.location_name ? 'map-pin' : 'video'} size={16} color="label-3" />
          <Text numberOfLines={1} className="shrink text-subhead text-label-2">
            {place}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function RsvpChoice({ status, selected, count, disabled, onPress }: { status: RsvpStatus; selected: boolean; count?: number; disabled?: boolean; onPress: () => void }) {
  const { ink, soft } = useTone(RSVP_TONE[status]);
  const label = useColor('label');
  const color = selected ? ink : label;
  return (
    <Press
      disabled={disabled}
      label={count === undefined ? RSVP_LABELS[status] : `${RSVP_LABELS[status]}: ${count} ${count === 1 ? 'pessoa' : 'pessoas'}`}
      accessibilityState={{ selected, disabled: !!disabled }}
      onPress={() => {
        haptic.tick();
        onPress();
      }}
      className={`min-w-0 flex-1 items-center justify-center rounded-control ${count === undefined ? 'h-12 flex-row gap-1.5' : 'h-16 px-1'} ${selected ? '' : 'bg-fill-3'} ${disabled ? 'opacity-70' : ''}`}
      style={selected ? { backgroundColor: soft(0.24), borderWidth: 1.5, borderColor: soft(0.6) } : undefined}
    >
      {count !== undefined ? (
        <Text className="tabular text-title3 font-semibold" style={{ color, lineHeight: 24 }}>
          {String(count)}
        </Text>
      ) : null}
      <View className="flex-row items-center gap-1">
        <Icon name={RSVP_ICON[status]} size={16} color={color} strokeWidth={2.4} />
        <Text numberOfLines={1} className={`${count === undefined ? 'text-body' : 'text-subhead'} ${selected ? 'font-semibold' : 'font-medium'}`} style={{ color }}>
          {RSVP_LABELS[status]}
        </Text>
      </View>
    </Press>
  );
}

export function RsvpButtons({ value, counts, onChange, disabled }: { value: RsvpStatus | null; counts?: Record<RsvpStatus, number>; onChange: (status: RsvpStatus) => void; disabled?: boolean }) {
  return (
    <View accessibilityLabel="Sua presença" className="flex-row gap-2">
      {RSVP_ORDER.map((status) => (
        <RsvpChoice key={status} status={status} selected={value === status} count={counts?.[status]} disabled={disabled} onPress={() => onChange(status)} />
      ))}
    </View>
  );
}

export interface DateTimeRaw {
  day: string;
  time: string;
}

export function useDateTime(initial: string) {
  const split = (value: string) => ({ value, day: value.slice(0, 10), time: value.slice(11, 16) });
  const [state, setState] = useState(() => split(initial));
  return {
    value: state.value,
    raw: { day: state.day, time: state.time } as DateTimeRaw,
    touched: !!(state.day || state.time),
    error: (options: { required?: boolean; min?: string }) => dateTimeFieldError(state.day, state.time, options),
    reset: (value: string) => setState(split(value)),
    field: { value: state.value, onChange: (value: string, raw: DateTimeRaw) => setState({ value, ...raw }) },
  };
}

export function DateTimeField({ label, value, onChange, hint, error, min }: { label: string; value: string; onChange: (value: string, raw: DateTimeRaw) => void; hint?: string; error?: string; min?: string }) {
  const [day, setDay] = useState(value.slice(0, 10));
  const [time, setTime] = useState(value.slice(11, 16));
  const [outside, setOutside] = useState(value);
  if (value !== outside) {
    setOutside(value);
    if (value !== composeDateTime(day, time)) {
      setDay(value.slice(0, 10));
      setTime(value.slice(11, 16));
    }
  }
  const emit = (nextDay: string, nextTime: string) => {
    const next = composeDateTime(nextDay, nextTime);
    setOutside(next);
    onChange(next, { day: nextDay, time: nextTime });
  };
  const minutes = parseClockTime(time);
  return (
    <View className="min-w-0">
      <Text className="mb-1.5 px-4 text-footnote font-medium text-label-2">{label}</Text>
      <View className="flex-row gap-2">
        <View className="min-w-0 flex-1">
          <DatePicker
            variant="field"
            label="Data"
            value={day}
            min={min?.slice(0, 10)}
            onChange={(next) => {
              setDay(next);
              emit(next, time);
            }}
          />
        </View>
        <TextField
          accessibilityLabel="Hora"
          placeholder="--:--"
          keyboardType="numbers-and-punctuation"
          maxLength={6}
          value={time}
          selectTextOnFocus
          onChangeText={(next) => {
            setTime(next);
            emit(day, next);
          }}
          onBlur={() => minutes !== null && setTime(formatClockMinutes(minutes))}
          className="w-[5.5rem]"
        />
      </View>
      {error ? <Text className="mt-1.5 px-4 text-footnote text-sys-red">{error}</Text> : hint ? <Text className="mt-1.5 px-4 text-footnote text-label-3">{hint}</Text> : null}
    </View>
  );
}

export function useClubLook(club: ClubMembership): ClubAppearance & { ready: boolean } {
  const { isDemo } = useApp();
  const looks = useClubAppearance(isDemo ? [] : [club.id]);
  const look = looks.data?.[club.id];
  return { art: look?.art ?? null, pictureVersion: look?.pictureVersion ?? null, picture: look?.picture ?? null, ready: isDemo || !!looks.data || !!looks.error };
}

export function ClubCover({ clubId, art, picture, className = '' }: { clubId: string; art: number | null; picture: ClubPhoto | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [image, setImage] = useState<{ width: number; height: number } | null>(null);
  const url = imageUrl(picture?.url);
  const photo = picture && url && url !== failed ? { ...picture, url } : null;
  const at = frame && image ? avatarCropPlacement(photo?.crop, frame, image) : null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event) => setFrame({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      className={`overflow-hidden bg-fill-3 ${className}`}
    >
      <ClubArtwork art={isClubArt(art) ? art : clubArt({ id: clubId, art })} />
      {photo ? (
        <View style={[{ position: 'absolute', left: 0, top: 0, opacity: at ? 1 : 0 }, at ? { width: at.width, height: at.height, transform: [{ translateX: at.translateX }, { translateY: at.translateY }, { scale: at.scale }] } : { width: '100%', height: '100%' }]}>
          <Image
            source={photo.url}
            contentFit="cover"
            onLoad={(e) => {
              if (e.source.width > 0 && e.source.height > 0) setImage({ width: e.source.width, height: e.source.height });
            }}
            onError={() => setFailed(photo.url)}
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function writer(session: ClientSession): DataSupabaseClient {
  if (session.isDemo) throw new UserFacingError('Entre com uma conta para continuar.');
  return account(session);
}
