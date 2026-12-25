"use client";

import { useEffect, useRef, useState } from "react";
import { CloudOff, Crop, ImagePlus, UserRound } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useNav } from "@/hooks/use-nav-target";
import { largestImageUrl } from "@clube-do-jogo/domain";
import { profileFailure, profileKeys, useClientSession, useProfileWithGames, usePublicProfile, writeQuery } from "@clube-do-jogo/client";
import { useQueryClient } from "@tanstack/react-query";
import { audienceCode, AVATAR_IMAGE, avatarUrlProblem, bioTooLong, DEFAULT_AVATAR_SELECTION_CROP, MEDIA_IMAGE_TYPES, mediaImageLabels, mediaImageType, photoTitle, PROFILE_AVATAR_URL_MAX, PROFILE_BIO_MAX, PROFILE_NAME_MAX, profileClosed, profileDisplayName, profileLabels, zoomPhotoLabel, type ProfileAudience } from "@clube-do-jogo/domain";
import type { AvatarCrop, ProfileWithGames } from "@/lib/types";
import { useAppPick } from "./app-provider";
import { AvatarCropEditor } from "./avatar-crop-editor";
import { ZoomableImage } from "./zoomable-image";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Notice } from "./ui/form";
import { Sheet } from "./ui/sheet";
import { DelayedSkeleton } from "./ui/skeleton";
import { TextField } from "./ui/text-field";
import { ProfileSections } from "./diary/profile-diary-sections";
import { ClosedProfileHero, ProfileHero, useProfileHeroReady } from "./diary/profile-hero";
import { profileAvatarClass, ProfileIdentity } from "./diary/profile-identity";
import { ProfileSkeleton } from "./diary/profile-skeleton";
import { ProfileAudienceProvider, SharedView, parseAudience } from "./diary/profile-audience";
import { ProfilePreviewBanner } from "./diary/profile-preview-banner";
import { useUrlDialog } from "@/hooks/use-url-state";
import { PROFILE_COLUMN } from "./diary/profile-width";
import { cn } from "@/lib/utils";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";

const NAME_MAX = PROFILE_NAME_MAX;
const BIO_MAX = PROFILE_BIO_MAX;
const AVATAR_URL_MAX = PROFILE_AVATAR_URL_MAX;

export function ProfileView({ profileId, own = false }: { profileId: string; own?: boolean }) {
  const searchParams = useSearchParams();
  const preview = own && searchParams.get("visao") === "visitante";
  const audience = preview ? parseAudience(searchParams.get("como")) : null;
  return (
    <ProfileAudienceProvider audience={audience}>
      <ProfileScreen profileId={profileId} own={own} audience={audience} />
    </ProfileAudienceProvider>
  );
}

function ProfileScreen({ profileId, own, audience }: { profileId: string; own: boolean; audience: ProfileAudience | null }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { isDemo, refreshProfile, updateProfile } = useAppPick("isDemo", "refreshProfile", "updateProfile");
  const card = usePublicProfile(profileId);
  const locked = card.data?.profile_locked === true;
  const closed = profileClosed(card.data, audience);
  const query = useProfileWithGames(profileId, audience);
  const { refetch } = query;
  const shownClosed = useRef(closed);
  useEffect(() => {
    if (shownClosed.current === closed) return;
    shownClosed.current = closed;
    void refetch();
  }, [closed, refetch]);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [avatarCrop, setAvatarCrop] = useState<AvatarCrop | null>(null);
  const [framing, setFraming] = useState<{ url: string; file: File | null } | null>(null);
  const [framingOpen, setFramingOpen] = useState(false);
  const avatarFile = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState("");
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const [brokenPhoto, setBrokenPhoto] = useState<string | null>(null);
  const data = query.data;
  const heroReady = useProfileHeroReady(profileId);
  const [revealed, setRevealed] = useState<string | null>(null);
  const reveal = revealed === profileId || closed || heroReady;
  if (data && reveal && revealed !== profileId) setRevealed(profileId);
  const editDialog = useUrlDialog("edit-profile", { item: profileId });
  const nav = useNav();
  const pathname = usePathname();
  const preview = Boolean(audience);
  const leavePreview = () => nav.replace(pathname);
  const changeAudience = (next: ProfileAudience) =>
    nav.replace(`${pathname}?visao=visitante&como=${audienceCode(next)}`, { scroll: false });
  const banner = audience && <ProfilePreviewBanner audience={audience} onChange={changeAudience} onLeave={leavePreview} />;
  const initializedEdit = useRef(false);
  const localPhoto = framing?.file ? framing.url : null;
  useEffect(() => {
    if (!localPhoto) return;
    return () => URL.revokeObjectURL(localPhoto);
  }, [localPhoto]);

  useEffect(() => {
    if (!editDialog.open) {
      initializedEdit.current = false;
      return;
    }
    if (!data?.profile || initializedEdit.current) return;
    initializedEdit.current = true;
    setName(data.profile.name || "");
    setBio(data.profile.bio || "");
    setAvatar(data.profile.avatar_url || "");
    setAvatarCrop(data.profile.avatar_crop ?? null);
    setFormError("");
  }, [data?.profile, editDialog.open]);

  const savedBio = data?.profile?.bio || "";
  const typedAvatar = avatar.trim();
  const avatarChanged = typedAvatar !== (data?.profile?.avatar_url || "");
  const avatarProblem = avatarChanged ? avatarUrlProblem(typedAvatar) : "";
  const avatarBroken = Boolean(typedAvatar) && brokenAvatar === typedAvatar;

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!data?.profile) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(profileLabels.nameMissing);
      return;
    }
    if (avatarProblem || (avatarChanged && avatarBroken)) return;
    if (bio !== savedBio && bio.trim().length > BIO_MAX) return;
    setFormError("");
    setSaving(true);
    const avatarUrl = typedAvatar || null;
    const patch = {
      name: trimmedName.slice(0, NAME_MAX),
      bio: (bio === savedBio ? bio : bio.trim()) || null,
      avatar_url: avatarUrl,
      avatar_crop: avatarUrl ? avatarCrop : null,
    };
    const next = { ...data, profile: { ...data.profile, ...patch } };
    const saved = await updateProfile(patch);
    if (saved) {
      writeQuery<ProfileWithGames>(queryClient, profileKeys.games(session, profileId, audience), next);
      await refreshProfile();
      editDialog.close();
    }
    setSaving(false);
  }

  function frame(next: { url: string; file: File | null }) {
    setFraming(next);
    setFramingOpen(true);
  }

  function pickPhoto(file: File | undefined) {
    if (!file) return;
    setFormError("");
    if (!mediaImageType(file.type)) {
      setFormError(mediaImageLabels.wrongType);
      return;
    }
    frame({ url: URL.createObjectURL(file), file });
  }

  async function saveFraming(crop: AvatarCrop) {
    if (!framing) return;
    if (!framing.file) {
      setAvatarCrop(crop);
      setFramingOpen(false);
      return;
    }
    setUploading(true);
    try {
      const { url } = await uploadPicture<{ url: string }>("/api/media/avatar", framing.file, AVATAR_IMAGE);
      setAvatar(url);
      setAvatarCrop(crop);
      setBrokenAvatar(null);
      setFramingOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : mediaImageLabels.uploadFailed);
      setFramingOpen(false);
    } finally {
      setUploading(false);
    }
  }

  if (!data || (data.profile && !reveal))
    return query.error && !data ? (
      <EmptyState
        icon={<CloudOff />}
        title={profileLabels.loadFailedTitle}
        message={profileFailure(session, query.error)}
        action={
          <Button variant="tinted" onClick={() => void query.refetch()}>
            {profileLabels.retry}
          </Button>
        }
      />
    ) : (
      <DelayedSkeleton loading fallback={<ProfileSkeleton known={data?.profile} />} />
    );
  if (!data.profile)
    return (
      <EmptyState icon={<UserRound />} title={profileLabels.notFoundTitle} message={profileLabels.notFoundMessage} />
    );

  const person = data.profile;
  const photo = person.avatar_url === brokenPhoto ? null : person.avatar_url;
  const displayName = profileDisplayName(person.name);
  const identity = (
    <ProfileIdentity
      avatar={
        <ZoomableImage
          source="profile-photo"
          src={photo}
          largeSrc={photo && largestImageUrl(photo)}
          label={zoomPhotoLabel(displayName)}
          title={photoTitle(displayName)}
          className="flex rounded-full"
        >
          <Avatar
            src={person.avatar_url}
            crop={person.avatar_crop}
            name={person.name}
            onImageError={setBrokenPhoto}
            width={176}
            className={profileAvatarClass}
          />
        </ZoomableImage>
      }
      name={displayName}
      bio={
        person.bio && (
          <p data-reveal className="mt-0.5 max-w-md truncate text-subhead text-label-2 min-[900px]:mt-1.5 min-[900px]:text-body" title={person.bio}>
            {person.bio}
          </p>
        )
      }
    />
  );
  const screenClass = cn("mx-auto w-full max-w-3xl space-y-8 min-[900px]:max-w-none", preview && "profile-previewing min-[900px]:space-y-0");
  const backHref = own ? "/conta" : "/inicio";
  if (closed)
    return (
      <div className={screenClass}>
        {banner}
        <ClosedProfileHero profileId={profileId} profileSlug={card.data?.slug} locked={locked} name={displayName} identity={identity} backHref={backHref} />
      </div>
    );
  return (
    <div className={screenClass}>
      {banner}
      <ProfileHero
        profileId={profileId}
        profileSlug={card.data?.slug}
        mine={own && !preview}
        name={displayName}
        library={data.library}
        platforms={data.platforms}
        backHref={backHref}
        onEditProfile={() => editDialog.show()}
        identity={identity}
      />

      <div data-reveal className={cn("min-[900px]:mx-auto min-[900px]:!mt-14", PROFILE_COLUMN)}>
        <SharedView profileId={profileId}>
          <ProfileSections profileId={profileId} profileSlug={card.data?.slug} name={displayName} linked={!preview} />
        </SharedView>
      </div>

      {own && (
        <Sheet
          open={editDialog.open}
          onOpenChange={(open) => (open ? editDialog.show() : editDialog.close())}
          title={profileLabels.editIdentity}
          dirty={
            Boolean(data?.profile) &&
            (name !== (data?.profile?.name || "") ||
              bio !== savedBio ||
              avatar !== (data?.profile?.avatar_url || "") ||
              JSON.stringify(avatarCrop) !== JSON.stringify(data?.profile?.avatar_crop ?? null))
          }
        >
          <form noValidate onSubmit={(event) => void saveProfile(event)} className="space-y-4 pt-1">
            <div className="flex flex-col items-center gap-1">
              <Avatar
                src={avatarProblem ? null : typedAvatar || null}
                crop={avatarCrop}
                name={name}
                onImageError={setBrokenAvatar}
                width={80}
                className="size-20 text-title3"
              />
              {typedAvatar && !avatarProblem && !avatarBroken && (
                <Button variant="plain" size="sm" onClick={() => frame({ url: typedAvatar, file: null })}>
                  <Crop aria-hidden />
                  {profileLabels.adjustPhoto}
                </Button>
              )}
            </div>
            <TextField
              label={profileLabels.name}
              value={name}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              onChange={(event) => {
                setName(event.target.value);
                setFormError("");
              }}
            />
            <TextField
              label={profileLabels.bio}
              value={bio}
              maxLength={Math.max(BIO_MAX, savedBio.length)}
              onChange={(event) => setBio(event.target.value.slice(0, Math.max(BIO_MAX, savedBio.length)))}
              hint={`${bio.length}/${BIO_MAX}`}
              error={bio !== savedBio && bio.trim().length > BIO_MAX ? bioTooLong(BIO_MAX) : undefined}
            />
            <TextField
              label={profileLabels.avatarLink}
              type="url"
              inputMode="url"
              autoCapitalize="none"
              value={avatar}
              maxLength={AVATAR_URL_MAX}
              placeholder="https://…"
              onChange={(event) => {
                setAvatar(event.target.value);
                setAvatarCrop(null);
                setFormError("");
              }}
              hint={
                mediaUploadsEnabled()
                  ? profileLabels.avatarHintUploads
                  : profileLabels.avatarHint
              }
              error={
                avatarProblem ||
                (avatarChanged && avatarBroken
                  ? profileLabels.avatarBroken
                  : undefined)
              }
            />
            {mediaUploadsEnabled() && !isDemo && (
              <>
                <Button variant="tinted" block loading={uploading} onClick={() => avatarFile.current?.click()}>
                  <ImagePlus aria-hidden className="size-5" />
                  {profileLabels.uploadPhoto}
                </Button>
                <input
                  ref={avatarFile}
                  type="file"
                  accept={MEDIA_IMAGE_TYPES.join(",")}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(event) => {
                    pickPhoto(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </>
            )}
            {formError && <Notice tone="error">{formError}</Notice>}
            <Button type="submit" block size="lg" loading={saving} disabled={uploading}>
              {profileLabels.saveChanges}
            </Button>
          </form>
        </Sheet>
      )}
      {own && (
        <AvatarCropEditor
          imageUrl={framing?.url ?? null}
          name={profileLabels.avatarCropCaption}
          crop={(!framing?.file && avatarCrop) || DEFAULT_AVATAR_SELECTION_CROP}
          open={framingOpen}
          saving={uploading}
          onOpenChange={(open) => {
            if (!open && !uploading) setFramingOpen(false);
          }}
          onSave={(crop) => void saveFraming(crop)}
        />
      )}
    </div>
  );
}
