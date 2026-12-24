"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, Gamepad2, Heart, Link2, Palette, Pencil, Share2, SwatchBook, Tags, UserRound } from "lucide-react";
import { profileKeys, useClientSession, useMyPlatforms, useOwnShowcaseActions, useProfileShowcase, writeQuery } from "@clube-do-jogo/client";
import { useQueryClient } from "@tanstack/react-query";
import { DEFAULT_SHOWCASE, type ProfileShowcase } from "@clube-do-jogo/data";
import { profileLabels, profileShareTitle, automaticCover, coverLights, coverPalette, coverPanels, coverStyle, profileCoverFollowsFavorites, profileCoverGames, followLabels, isFavoriteHidden, linkPath, type LinkTarget } from "@clube-do-jogo/domain";
import { overMediaButton } from "@/components/game-hero";
import { Button, buttonClass } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useAppBack } from "@/components/ui/page";
import { useToast } from "@/components/ui/toast";
import { shareLink } from "@/lib/share-link";
import type { ProfileWithGames } from "@/lib/types";
import { useDesktop } from "@/hooks/use-desktop";
import { copyText } from "@/lib/invites";
import { cn } from "@/lib/utils";
import { ClosedProfileNotice } from "./closed-profile";
import { FavoritesEditor, useFavorites } from "./favorites-editor";
import { FavoritesShowcase, FavoritesShowcaseSkeleton } from "./favorites-showcase";
import { useLists } from "./lists";
import { FollowButton, followPill, FollowPill } from "./follow-button";
import { GenresSheet } from "./genres-sheet";
import { PlatformsSheet } from "./platforms-sheet";
import { ProfileFinished, ProfileTastes } from "./profile-about";
import { useProfileAudience } from "./profile-audience";
import { BACKDROP_OVERHANG, IDENTITY_OVER_BAND, ProfileBackdrop } from "./profile-backdrop";
import { useDiaryLogs, useProfileStats } from "./profile-diary-sections";
import { ProfileMenu } from "./profile-menu";
import { ProfileNumbers } from "./profile-numbers";
import { ProfileThemeSheet, useOwnProfileTheme } from "./profile-theme-sheet";
import { personal } from "./scope";
import { ShowcaseEditor } from "./showcase-editor";

const BAND =
  "shrink-0 -mx-4 -mt-[calc(0.75rem+var(--page-header-safe,0px))] h-[clamp(9rem,calc(22*var(--svh)),13rem)] sm:-mx-8 sm:h-56 page-bleed profile-band min-[900px]:h-[clamp(18rem,27vw,35rem)]!";
const BACKDROP_BOX = cn("inset-x-0 top-0", BACKDROP_OVERHANG);

function ProfileFrame({
  profileId,
  profileSlug,
  backHref,
  backdrop,
  actions,
  identity,
  linked,
  totals,
  children,
}: {
  profileId: string;
  profileSlug?: string | null;
  backHref: string;
  backdrop: React.ReactNode;
  actions: React.ReactNode;
  identity: React.ReactNode;
  linked: boolean;
  totals?: boolean;
  children: React.ReactNode;
}) {
  const goBack = useAppBack(backHref);
  const desktop = useDesktop();
  return (
    <div className="relative">
      <div className={cn("relative", BAND)}>
        {backdrop}
        <div className="profile-bar pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start [&>*]:pointer-events-auto justify-between p-3 max-[900px]:fixed min-[900px]:hidden pt-[calc(0.75rem+var(--page-header-safe,0px))] sm:px-8">
          <button type="button" aria-label="Voltar" onClick={goBack} className={cn("hit", overMediaButton)}>
            <ChevronLeft aria-hidden strokeWidth={2.4} />
          </button>
          <div className="flex gap-3">{!desktop && actions}</div>
        </div>
        <button type="button" aria-label="Voltar" title="Voltar" onClick={goBack} className="scene-glass absolute left-[var(--page-x)] top-5 z-30 hidden size-9 place-items-center rounded-full transition-colors press:scale-[0.94] min-[900px]:grid">
          <ChevronLeft aria-hidden className="size-[1.15rem]" strokeWidth={2.4} />
        </button>
      </div>
      <div className={cn("relative", IDENTITY_OVER_BAND)}>
        {identity}
        <div data-reveal>
          <ProfileNumbers profileId={profileId} profileSlug={profileSlug} linked={linked} totals={totals} />
        </div>
        {desktop && actions && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{actions}</div>}
      </div>
      <div data-reveal>{children}</div>
    </div>
  );
}

function profileUrl(person: LinkTarget) {
  return `${window.location.origin}${linkPath("perfil", person)}`;
}

function useShareProfile(person: LinkTarget, name: string) {
  const toast = useToast();
  return async () => {
    const result = await shareLink({ title: profileShareTitle(name), url: profileUrl(person) });
    if (result === "copied") toast.show({ message: profileLabels.linkCopied });
    if (result === "failed") toast.show({ message: profileLabels.shareFailed, tone: "error" });
  };
}

function CopyProfileLink({ person }: { person: LinkTarget }) {
  const toast = useToast();
  const copy = async () => {
    const copied = await copyText(profileUrl(person));
    toast.show(copied ? { message: profileLabels.linkCopied } : { message: profileLabels.shareFailed, tone: "error" });
  };
  return (
    <Button variant="gray" onClick={() => void copy()}>
      <Link2 aria-hidden />
      {profileLabels.copyLink}
    </Button>
  );
}

export const ClosedProfileHero = personal(function ClosedProfileHero({
  profileId,
  profileSlug,
  locked,
  name,
  identity,
  backHref,
}: {
  profileId: string;
  profileSlug?: string | null;
  locked: boolean;
  name: string;
  identity: React.ReactNode;
  backHref: string;
}) {
  const { userId } = useClientSession();
  const desktop = useDesktop();
  const shareProfile = useShareProfile({ id: profileId, slug: profileSlug }, name);
  return (
    <ProfileFrame
      profileId={profileId}
      profileSlug={profileSlug}
      backHref={backHref}
      backdrop={
        <ProfileBackdrop panels={[]} seed={profileId} className={BACKDROP_BOX} />
      }
      actions={
        userId &&
        profileId !== userId && (
          <>
            {desktop && <CopyProfileLink person={{ id: profileId, slug: profileSlug }} />}
            <ProfileMenu profileId={profileId} name={name} onShare={desktop ? undefined : () => void shareProfile()} />
          </>
        )
      }
      identity={identity}
      linked={false}
    >
      <ClosedProfileNotice profileId={profileId} name={name} locked={locked} />
    </ProfileFrame>
  );
});

export function useProfileHeroReady(profileId: string) {
  const pending = [
    useProfileStats(profileId).isLoading,
    useFavorites(profileId).isLoading,
    useProfileShowcase(profileId).isLoading,
    useDiaryLogs(profileId).isLoading,
    useLists(profileId).isLoading,
  ];
  return !pending.some(Boolean);
}

export const ProfileHero = personal(function ProfileHero({
  profileId,
  profileSlug,
  mine,
  name,
  library,
  platforms,
  identity,
  backHref,
  onEditProfile,
}: {
  profileId: string;
  profileSlug?: string | null;
  mine: boolean;
  name: string;
  library: ProfileWithGames["library"];
  platforms: ProfileWithGames["platforms"];
  identity: React.ReactNode;
  backHref: string;
  onEditProfile?: () => void;
}) {
  const session = useClientSession();
  const { userId } = session;
  const queryClient = useQueryClient();
  const toast = useToast();
  const stats = useProfileStats(profileId);
  const favorites = useFavorites(profileId);
  const showcase = useProfileShowcase(profileId);
  const showcaseActions = useOwnShowcaseActions();
  const [editingFavorites, setEditingFavorites] = useState(false);
  const [editingShowcase, setEditingShowcase] = useState(false);
  const [editingGenres, setEditingGenres] = useState(false);
  const [editingPlatforms, setEditingPlatforms] = useState(false);
  const [editingTheme, setEditingTheme] = useState(false);
  const themesOn = useOwnProfileTheme(mine).data?.profile_themes === true;
  const audience = useProfileAudience();
  const myPlatforms = useMyPlatforms();
  const genres = showcase.data?.genres ?? [];
  const shareProfile = useShareProfile({ id: profileId, slug: profileSlug }, name);
  const desktop = useDesktop();
  const frameRef = useRef<HTMLDivElement>(null);

  const entries = stats.data?.visible === false ? [] : favorites.data || [];
  const shown = entries.filter((entry) => !isFavoriteHidden(entry)).map((entry) => entry.game);
  const suggested = automaticCover(entries);
  const followsFavorites = profileCoverFollowsFavorites(showcase.data);
  const needsLibrary = (mine || followsFavorites) && favorites.data !== undefined && !suggested.length;
  const logs = useDiaryLogs(needsLibrary ? profileId : null);
  const played = [...(logs.data?.entries ?? []), ...library].map((entry) => entry.game);
  const loading =
    stats.isLoading || favorites.isLoading || showcase.isLoading || (needsLibrary && logs.isLoading);
  const games = profileCoverGames(
    showcase.data,
    [...entries.map((entry) => entry.game), ...(showcase.data?.games ?? [])],
    automaticCover(entries, played),
  );
  const style = coverStyle(showcase.data);
  const panels = coverPanels(games, style, showcase.data?.framing, coverLights(showcase.data?.framing));

  async function saveShowcase(write: () => Promise<void>) {
    await write();
    setEditingShowcase(false);
  }

  return (
    <ProfileFrame
      profileId={profileId}
      profileSlug={profileSlug}
      backHref={backHref}
      backdrop={
        <>
          <div ref={frameRef} aria-hidden className={cn("pointer-events-none invisible absolute", BACKDROP_BOX)} />
          {!loading && (
            <ProfileBackdrop
              panels={panels}
              seed={profileId}
              cuts={showcase.data?.cuts}
              whole={style.whole}
              palette={coverPalette(showcase.data?.theme)}
              className={BACKDROP_BOX}
            />
          )}
        </>
      }
      actions={
        mine ? (
          <>
            <Menu>
              <MenuTrigger asChild>
                {desktop ? (
                  <Button variant="gray">
                    <Pencil aria-hidden />
                    {profileLabels.editProfile}
                    <ChevronDown aria-hidden className="text-label-2" />
                  </Button>
                ) : (
                  <button type="button" aria-label={profileLabels.editShowcase} title={profileLabels.editShowcase} className={cn("hit", overMediaButton)}>
                    <Pencil aria-hidden />
                  </button>
                )}
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem icon={<UserRound />} onSelect={() => onEditProfile?.()}>
                  {profileLabels.editIdentity}
                </MenuItem>
                <MenuItem icon={<Heart />} onSelect={() => setEditingFavorites(true)}>
                  {profileLabels.editFavorites}
                </MenuItem>
                <MenuItem icon={<Palette />} onSelect={() => setEditingShowcase(true)}>
                  {profileLabels.editCover}
                </MenuItem>
                <MenuItem icon={<Tags />} onSelect={() => setEditingGenres(true)}>
                  {profileLabels.genres}
                </MenuItem>
                <MenuItem icon={<Gamepad2 />} onSelect={() => setEditingPlatforms(true)}>
                  {profileLabels.myConsoles}
                </MenuItem>
                {themesOn && (
                  <MenuItem icon={<SwatchBook />} onSelect={() => setEditingTheme(true)}>
                    {profileLabels.profileTheme}
                  </MenuItem>
                )}
              </MenuContent>
            </Menu>
            {desktop ? (
              <CopyProfileLink person={{ id: profileId, slug: profileSlug }} />
            ) : (
              <button type="button" aria-label={profileLabels.shareProfile} title={profileLabels.shareProfile} onClick={() => void shareProfile()} className={cn("hit", overMediaButton)}>
                <Share2 aria-hidden />
              </button>
            )}
          </>
        ) : audience ? (
          <span className={desktop ? buttonClass({ variant: "gray" }) : followPill}>{followLabels[audience.follower ? "following" : "open"]}</span>
        ) : (
          profileId !== userId && (
            <>
              {desktop ? (
                <>
                  <FollowButton userId={profileId} name={name} locked={showcase.data?.locked} />
                  <CopyProfileLink person={{ id: profileId, slug: profileSlug }} />
                </>
              ) : (
                <FollowPill userId={profileId} name={name} locked={showcase.data?.locked} />
              )}
              <ProfileMenu profileId={profileId} name={name} onShare={desktop ? undefined : () => void shareProfile()} />
            </>
          )
        )
      }
      identity={identity}
      linked={!audience}
      totals
    >
      <div className="mt-3 space-y-4 sm:mt-5 min-[900px]:mt-9!">
        {loading ? <FavoritesShowcaseSkeleton /> : <FavoritesShowcase games={shown} />}
        {!desktop && <ProfileFinished profileId={profileId} />}
      </div>
      <div className="mt-8 empty:hidden">
        <ProfileTastes genres={genres} platforms={mine ? (myPlatforms.data ?? platforms) : platforms} />
      </div>
      {mine && (
        <>
          <FavoritesEditor open={editingFavorites} onOpenChange={setEditingFavorites} />
          {themesOn && <ProfileThemeSheet open={editingTheme} onOpenChange={setEditingTheme} />}
          <PlatformsSheet open={editingPlatforms} onOpenChange={setEditingPlatforms} />
          <GenresSheet
            open={editingGenres}
            onOpenChange={setEditingGenres}
            genres={genres}
            onSaved={(next) => {
              writeQuery<ProfileShowcase>(queryClient, profileKeys.showcase(session, profileId), (current) => ({ ...(current ?? DEFAULT_SHOWCASE), genres: next }));
              setEditingGenres(false);
              toast.show({ message: profileLabels.genresSaved });
            }}
          />
          <ShowcaseEditor
            open={editingShowcase}
            onOpenChange={setEditingShowcase}
            seed={profileId}
            frameRef={frameRef}
            identity={identity}
            games={games}
            suggested={suggested}
            options={loading ? undefined : favorites.data && [...entries.map((entry) => entry.game), ...(entries.length ? [] : played)]}
            showcase={showcase.data}
            read={async () => (await Promise.all([favorites.refetch(), showcase.refetch()])).every((result) => !result.isError)}
            onSave={(next) => saveShowcase(() => showcaseActions.saveCover(next))}
            onRestore={() => saveShowcase(showcaseActions.restoreCover)}
          />
        </>
      )}
    </ProfileFrame>
  );
});
