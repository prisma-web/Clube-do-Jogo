import { useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  personPreview,
  profileFailure,
  useClientSession,
  useMyPlatforms,
  usePersonLibrary,
  useProfileCard,
  useProfileDiary,
  useProfileFavorites,
  useProfileLists,
  useProfileShowcase,
  useProfileStats,
  usePublicProfile,
} from '@clube-do-jogo/client';
import type { DiaryEntry, PublicProfile } from '@clube-do-jogo/data';
import {
  automaticCover,
  coverLights,
  coverPalette,
  coverPanels,
  coverStyle,
  followLabels,
  isFavoriteHidden,
  avatarImageWidth,
  largestImageUrl,
  lockedProfileLabels,
  profileClosed,
  profileCoverFollowsFavorites,
  profileCoverGames,
  profileDisplayName,
  profileLabels,
  photoTitle,
  profileNumbers,
  profileSubPath,
  resolveTheme,
  sectionsAudience,
  shouldHideReview,
  zoomPhotoLabel,
  type LinkTarget,
  type ProfileAudience,
  type ProfileStats,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go, goBack } from '@/lib/nav';
import { imageUrl } from '@/platform/config';
import { REM, useColor, usePaintTheme } from '@/theme';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Skeleton, useReveal } from '@/ui/feedback';
import { Avatar } from '@/ui/media';
import { AfterEntry } from '@/ui/page-entry';
import { MediaScreen } from '@/ui/screen';
import { PlatformsSheet } from '@/areas/account/consoles';
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from './FavoritesShowcase';
import { FollowButton, FollowPill, overMediaPill } from '@/components/FollowButton';
import { LogDetailSheet, useLogDetail } from './LogDetailSheet';
import { OverMedia } from './OverMedia';
import { PreviewBanner } from './PreviewBanner';
import { FinishedSkeleton, ProfileFinished, ProfileTastes } from './ProfileAbout';
import { CoverEditorSheet } from './CoverEditor';
import { PORTRAIT, ProfileBackdrop, useBackdropBand } from './ProfileBackdrop';
import { ProfileMenu } from './ProfileMenu';
import { ProfileSections, ProfileSectionsSkeleton } from './ProfileSections';
import { OwnSheets, type OwnSheet } from './OwnSheets';
import { shareProfile } from './share';
import { catalogSource } from '@/ui/catalog-image';
import { PhotoViewer } from '../games/ImageViewer';
import { bounded, FEW_MAX } from '@/ui/bounded';


function Numbers({ profileId, profileSlug, stats, linked }: { profileId: string; profileSlug?: string | null; stats: ProfileStats | undefined; linked: boolean }) {
  if (stats === undefined) return <View className="mt-2 self-center" style={{ height: 3.25 * REM, width: 15 * REM }} />;
  if (!stats.visible) return null;
  return (
    <View accessibilityLabel={profileLabels.followers} className="mt-2 flex-row self-center" style={{ width: 15 * REM }}>
      {bounded(profileNumbers(stats), FEW_MAX).map(({ key, value, label }) => {
        const content = (
          <>
            <Text className="tabular text-title3 leading-6 text-label">{value}</Text>
            <Text className="text-footnote text-label-2">{label}</Text>
          </>
        );
        const cell = 'min-h-[3.25rem] flex-1 items-center justify-center rounded-control';
        return linked ? (
          <Press key={key} feedback="row" label={`${value} ${label}`} onPress={() => go(profileSubPath({ id: profileId, slug: profileSlug }, key === 'followers' ? 'seguidores' : 'seguindo'))} className={cell}>
            {content}
          </Press>
        ) : (
          <View key={key} className={cell}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

function useLoadablePhoto(src: string | null, crop: PublicProfile['avatar_crop']): string | null {
  const url = imageUrl(src);
  const shown = url && catalogSource(url, avatarImageWidth(url, PORTRAIT, crop));
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!url || !shown) return;
    let alive = true;
    void Image.prefetch(shown)
      .then((ok) => ok || (shown !== url && Image.prefetch(url)))
      .then(
        (ok) => alive && !ok && setFailed(url),
        () => alive && setFailed(url),
      );
    return () => {
      alive = false;
    };
  }, [url, shown]);
  return src && url !== failed ? src : null;
}

function Identity({ person, name }: { person: { avatar_url: string | null; avatar_crop: PublicProfile['avatar_crop']; bio: string | null }; name: string }) {
  const bg = useColor('bg');
  const photo = useLoadablePhoto(person.avatar_url, person.avatar_crop);
  return (
    <View className="items-center">
      <PhotoViewer src={photo} largeSrc={photo && largestImageUrl(photo)} label={zoomPhotoLabel(name)} title={photoTitle(name)}>
        <View className="rounded-full" style={{ borderWidth: 4, borderColor: bg }}>
          <Avatar src={person.avatar_url} crop={person.avatar_crop} name={name} size={PORTRAIT} />
        </View>
      </PhotoViewer>
      <Text accessibilityRole="header" display className="mt-2 max-w-full text-center text-title2 text-label">
        {name}
      </Text>
      {person.bio ? (
        <Text numberOfLines={1} className="mt-0.5 max-w-full text-subhead text-label-2">
          {person.bio}
        </Text>
      ) : null}
    </View>
  );
}

function Frame({
  backdrop,
  actions,
  banner,
  identity,
  numbers,
  backHref,
  onRefresh,
  children,
}: {
  backdrop: (height: number) => ReactNode;
  actions: ReactNode;
  banner?: ReactNode;
  identity: ReactNode;
  numbers: ReactNode;
  backHref: string;
  onRefresh?: () => Promise<unknown>;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const { band, height: backdropHeight } = useBackdropBand();
  return (
    <MediaScreen
      onRefresh={onRefresh}
      leading={<OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack(backHref)} />}
      trailing={<View className="flex-row gap-3">{actions}</View>}
      frame={
        <>
          {banner ? <View style={{ paddingTop: top + 3.5 * REM, paddingHorizontal: 16 }}>{banner}</View> : null}
          <View style={{ height: banner ? band - top : band }}>{backdrop(banner ? backdropHeight - top : backdropHeight)}</View>
          <View className="px-4" style={{ marginTop: -2.75 * REM - 4 }}>
            {identity}
            {numbers}
          </View>
        </>
      }
    >
      <View className="px-4">{children}</View>
    </MediaScreen>
  );
}

function ProfileBodySkeleton() {
  return (
    <>
      <View className="mt-3 gap-4">
        <FavoritesShowcaseSkeleton />
        <FinishedSkeleton />
      </View>
      <View className="mt-8">
        <ProfileSectionsSkeleton />
      </View>
    </>
  );
}

function ProfileSkeleton({ hold, backHref }: { hold: (skeleton: ReactNode) => ReactNode; backHref: string }) {
  const { band } = useBackdropBand();
  return (
    <MediaScreen leading={<OverMedia icon="chevron-left" label="Voltar" onPress={() => goBack(backHref)} />}>
      {hold(
        <View accessibilityLabel={profileLabels.loadingProfile}>
          <View style={{ height: band }} className="bg-fill-3 opacity-60" />
          <View className="px-4" style={{ marginTop: -2.75 * REM - 4 }}>
            <View className="items-center">
              <View style={{ width: PORTRAIT + 8, height: PORTRAIT + 8 }}>
                <Skeleton className="size-full rounded-full" />
              </View>
              <View className="mt-2 h-[1.625rem] justify-center">
                <Skeleton className="h-6 w-44" />
              </View>
              <View className="mt-0.5 h-5 justify-center">
                <Skeleton className="h-3.5 w-56" />
              </View>
            </View>
            <View className="mt-2 self-center" style={{ height: 3.25 * REM, width: 15 * REM }}>
              <Skeleton className="size-full" />
            </View>
            <ProfileBodySkeleton />
          </View>
        </View>,
      )}
    </MediaScreen>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <View className="flex-1 justify-center px-4">{children}</View>;
}

export function ProfileScreen({ profileId, own, preview, onPreviewChange, target }: { profileId: string; own: boolean; preview: ProfileAudience | null; onPreviewChange?: (audience: ProfileAudience | null) => void; target?: LinkTarget }) {
  const { userId, isDemo } = useApp();
  const session = useClientSession();
  const signedIn = !!userId || isDemo;
  const card = usePublicProfile(profileId);
  const profileSlug = card.data?.slug ?? target?.slug;
  const demo = useProfileCard(profileId);
  const audience = own ? preview : null;
  const mine = own && !audience;
  const sectionsFor = sectionsAudience(profileId === userId, audience);
  const stats = useProfileStats(profileId, audience);
  const favorites = useProfileFavorites(profileId, audience);
  const showcase = useProfileShowcase(profileId);
  const heroDiary = useProfileDiary(profileId, audience);
  const diary = useProfileDiary(profileId, sectionsFor);
  const lists = useProfileLists(profileId, sectionsFor);
  const library = usePersonLibrary(profileId, signedIn && !audience);
  const myPlatforms = useMyPlatforms();
  const [sheet, setSheet] = useState<OwnSheet | null>(null);
  const { width } = useWindowDimensions();
  const detail = useLogDetail(
    (entry) => !sectionsFor && entry.user_id === userId,
  );
  usePaintTheme(isDemo ? null : resolveTheme(card.data?.profile_theme));

  const person = isDemo
    ? demo.data && { id: demo.data.id, name: demo.data.name, avatar_url: demo.data.avatar_url, avatar_crop: demo.data.avatar_crop ?? null, bio: demo.data.bio ?? null, profile_locked: false, can_view: true, profile_themes: false }
    : card.data;
  const loadError = isDemo ? demo.error : card.error;
  const refresh = () => Promise.all([card.refetch(), stats.refetch(), favorites.refetch(), showcase.refetch(), diary.refetch(), lists.refetch(), heroDiary.refetch()]);
  const retry = () => void (isDemo ? demo.refetch() : card.refetch());
  const backHref = own ? '/conta' : '/inicio';

  const loadingProfile = person === undefined && !loadError;
  const reveal = useReveal(loadingProfile);
  const [tapped] = useState(() => (loadingProfile ? personPreview(profileId) : null));

  if (reveal.holding && tapped) {
    const previewName = profileDisplayName(tapped.name);
    return (
      <>
        <Frame backHref={backHref} identity={<Identity person={{ avatar_url: tapped.avatar_url, avatar_crop: tapped.avatar_crop ?? null, bio: null }} name={previewName} />} numbers={<Numbers profileId={profileId} stats={undefined} linked={false} />} backdrop={() => null} actions={null}>
          {reveal.hold(<ProfileBodySkeleton />)}
        </Frame>
      </>
    );
  }
  if (reveal.holding) return <ProfileSkeleton hold={reveal.hold} backHref={backHref} />;
  if (person === undefined)
    return loadError ? (
      <Centered>
        <EmptyState icon="cloud-off" title={profileLabels.loadFailedTitle} message={profileFailure(session, loadError)} action={<Button variant="tinted" title={profileLabels.retry} onPress={retry} />} />
      </Centered>
    ) : null;
  if (person === null)
    return (
      <Centered>
        <EmptyState icon="user-round" title={profileLabels.notFoundTitle} message={profileLabels.notFoundMessage} />
      </Centered>
    );

  const name = profileDisplayName(person.name);
  const locked = person.profile_locked === true;
  const closed = profileClosed(person, audience);
  const banner = audience && onPreviewChange ? <PreviewBanner audience={audience} onChange={onPreviewChange} onLeave={() => onPreviewChange(null)} /> : undefined;
  const share = () => void shareProfile({ id: profileId, slug: profileSlug }, name);
  const identity = <Identity person={person} name={name} />;

  if (closed)
    return (
      <Frame
        banner={banner}
        backHref={backHref}
        identity={identity}
        numbers={<Numbers profileId={profileId} profileSlug={profileSlug} stats={stats.data} linked={false} />}
        backdrop={(height) => <ProfileBackdrop panels={[]} seed={profileId} width={width} height={height} />}
        actions={userId && profileId !== userId ? <ProfileMenu profileId={profileId} name={name} onShare={share} /> : null}
        onRefresh={refresh}
      >
        <View className="mt-8">
          {locked ? (
            <EmptyState icon="lock" title={lockedProfileLabels.title} message={lockedProfileLabels.message} action={<FollowButton userId={profileId} name={name} locked />} />
          ) : (
            <EmptyState icon="user-round" title={lockedProfileLabels.unavailableTitle} message={lockedProfileLabels.unavailable} />
          )}
        </View>
      </Frame>
    );

  const entries = stats.data?.visible === false ? [] : favorites.data || [];
  const shown = entries.filter((entry) => !isFavoriteHidden(entry)).map((entry) => entry.game);
  const followsFavorites = profileCoverFollowsFavorites(showcase.data);
  const needsLibrary = (mine || followsFavorites) && favorites.data !== undefined && !automaticCover(entries).length;
  const played = [...(heroDiary.data?.entries ?? []), ...(library.data?.library ?? [])].map((entry) => entry.game);
  const loading = stats.data === undefined || favorites.data === undefined || showcase.data === undefined || (needsLibrary && heroDiary.data === undefined);
  const games = profileCoverGames(showcase.data, [...entries.map((entry) => entry.game), ...(showcase.data?.games ?? [])], automaticCover(entries, played));
  const style = coverStyle(showcase.data);
  const panels = coverPanels(games, style, showcase.data?.framing, coverLights(showcase.data?.framing));
  const platforms = mine ? (myPlatforms.data ?? []) : audience ? [] : (library.data?.platforms ?? []);
  const masked = (entry: DiaryEntry) => (sectionsFor ? entry.spoiler : shouldHideReview(entry, userId));
  const pill = overMediaPill(audience?.follower);

  const actions = mine ? (
    <>
      <OverMedia
        icon="pencil"
        label={profileLabels.editShowcase}
        menu={[
          { title: profileLabels.editIdentity, icon: 'user-round', onPress: () => setSheet('identity') },
          { title: profileLabels.editFavorites, icon: 'heart', onPress: () => setSheet('favorites') },
          { title: profileLabels.editCover, icon: 'palette', onPress: () => setSheet('cover') },
          { title: profileLabels.genres, icon: 'tags', onPress: () => setSheet('genres') },
          { title: profileLabels.myConsoles, icon: 'gamepad-2', onPress: () => setSheet('platforms') },
          person.profile_themes === true && { title: profileLabels.profileTheme, icon: 'swatch-book', onPress: () => setSheet('theme') },
        ]}
      />
      <OverMedia icon="share-2" label={profileLabels.shareProfile} onPress={share} />
    </>
  ) : audience ? (
    <View className={pill.className} style={{ width: pill.width }}>
      <Text className={`text-subhead font-semibold ${pill.text}`}>{followLabels[audience.follower ? 'following' : 'open']}</Text>
    </View>
  ) : profileId !== userId ? (
    <>
      <FollowPill userId={profileId} name={name} locked={showcase.data?.locked} />
      <ProfileMenu profileId={profileId} name={name} onShare={share} />
    </>
  ) : null;

  return (
    <>
      <Frame
        banner={banner}
        backHref={backHref}
        identity={identity}
        numbers={<Numbers profileId={profileId} profileSlug={profileSlug} stats={stats.data} linked={!audience} />}
        backdrop={(height) =>
          loading ? null : (
            <AfterEntry className="absolute inset-0">
              <ProfileBackdrop
                panels={panels}
                seed={profileId}
                cuts={showcase.data?.cuts}
                whole={style.whole}
                palette={coverPalette(showcase.data?.theme)}
                width={width}
                height={height}
              />
            </AfterEntry>
          )
        }
        actions={actions}
        onRefresh={refresh}
      >
        <>
          <View className="mt-3 gap-4">
            {loading ? <FavoritesShowcaseSkeleton /> : <FavoritesShowcase games={shown} />}
            {stats.data === undefined && !stats.error ? <FinishedSkeleton /> : <ProfileFinished stats={stats.data} entries={heroDiary.data?.entries ?? []} />}
          </View>
          <View className="mt-8">
            <ProfileTastes genres={showcase.data?.genres ?? []} platforms={platforms} />
          </View>
          <AfterEntry>
            <View className="mt-8">
              <ProfileSections profileId={profileId} profileSlug={profileSlug} diary={diary} lists={lists} linked={!audience} onOpen={detail.show} masked={masked} onRetry={() => void Promise.all([diary.refetch(), lists.refetch()])} />
            </View>
          </AfterEntry>
        </>
      </Frame>
      <LogDetailSheet entry={detail.entry} onClose={detail.close} author={name} />
      {mine ? <OwnSheets open={sheet} onClose={() => setSheet(null)} profileId={profileId} person={person} genres={showcase.data?.genres ?? []} theme={resolveTheme(card.data?.profile_theme) ?? null} /> : null}
      {mine ? <CoverEditorSheet open={sheet === 'cover'} onClose={() => setSheet(null)} profileId={profileId} identity={identity} /> : null}
      {mine ? <PlatformsSheet open={sheet === 'platforms'} onClose={() => setSheet(null)} /> : null}
    </>
  );
}
