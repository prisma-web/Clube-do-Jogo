"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import { CloudOff, Crop, ImagePlus, UserRound } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
import { largestImageUrl } from "@clube-do-jogo/domain";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import { diaryKeys } from "@/lib/diary";
import { fetchPublicProfile, type PublicProfile } from "@clube-do-jogo/data";
import { audienceCode, type ProfileAudience } from "@clube-do-jogo/domain";
import type { AvatarCrop, ProfileWithGames } from "@/lib/types";
import { prefetchStaleQuery, queryKey, useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { AvatarCropEditor, DEFAULT_AVATAR_SELECTION_CROP } from "./avatar-crop-editor";
import { ZoomableImage } from "./zoomable-image";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Notice } from "./ui/form";
import { Sheet } from "./ui/sheet";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";
import { TextField } from "./ui/text-field";
import { FavoritesShowcaseSkeleton } from "./diary/favorites-showcase";
import { ProfileSections } from "./diary/profile-diary-sections";
import { ClosedProfileHero, ProfileHero } from "./diary/profile-hero";
import { ProfileAudienceProvider, SharedView, parseAudience } from "./diary/profile-audience";
import { ProfilePreviewBanner } from "./diary/profile-preview-banner";
import { useUrlDialog } from "@/hooks/use-url-state";
import { AVATAR_IMAGE, MEDIA_IMAGE_TYPES } from "@/lib/media-image";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";

const SAME_READ_MS = 3_000;
const NAME_MAX = 80;
const BIO_MAX = 50;
const AVATAR_URL_MAX = 2048;

function avatarUrlProblem(value: string) {
  if (!value) return "";
  if (value.length > AVATAR_URL_MAX) return "Esse link de imagem é longo demais.";
  try {
    if (!/\s/.test(value) && new URL(value).protocol === "https:") return "";
  } catch {
  }
  return "Use um link de imagem que comece com https://.";
}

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
  const { accountId, clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { isDemo, user, refreshProfile, updateProfile } = useApp();
  const signedIn = Boolean(user);
  const card = useStaleQuery<PublicProfile | null>(
    diaryKeys.publicProfile(profileId),
    () => fetchPublicProfile(supabase, profileId),
    !isDemo,
    { staleTime: SAME_READ_MS },
  );
  const locked = card.data?.profile_locked === true;
  const closed = audience ? locked && !audience.follower : card.data?.can_view === false;
  const query = useStaleQuery(
    audience ? `profile-games:${profileId}:como:${audienceCode(audience)}` : `profile-games:${profileId}:${signedIn ? "in" : "out"}`,
    async (): Promise<ProfileWithGames> => {
      if (isDemo) return fetchProfileWithGames(supabase, profileId, isDemo);
      const [profile, library] = await Promise.all([
        prefetchStaleQuery(queryKey(accountId, clubId, diaryKeys.publicProfile(profileId)), () => fetchPublicProfile(supabase, profileId), SAME_READ_MS),
        signedIn && !audience ? fetchProfileWithGames(supabase, profileId, isDemo) : Promise.resolve(null),
      ]);
      return {
        ...(library ?? { backlog: [], completed: [], favorites: [], library: [], platforms: [], votedGameIds: [], rankingGameIds: [] }),
        profile: profile && { id: profile.id, name: profile.name, avatar_url: profile.avatar_url, avatar_crop: profile.avatar_crop, bio: profile.bio, created_at: profile.created_at },
      };
    },
    true,
    { staleTime: 120_000, revision: closed },
  );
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
  const editDialog = useUrlDialog("edit-profile", { item: profileId });
  const router = useAppRouter();
  const pathname = usePathname();
  const preview = Boolean(audience);
  const leavePreview = () => router.replace(pathname);
  const changeAudience = (next: ProfileAudience) =>
    router.replace(`${pathname}?visao=visitante&como=${audienceCode(next)}`, { scroll: false });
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
      setFormError("Informe um nome.");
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
      query.setData(next);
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
    if (!(MEDIA_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      setFormError("Use uma imagem PNG, JPEG ou WebP.");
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
      setFormError(error instanceof Error ? error.message : "Não foi possível enviar a foto agora.");
      setFramingOpen(false);
    } finally {
      setUploading(false);
    }
  }

  if (!data)
    return query.status === "error" ? (
      <EmptyState
        icon={<CloudOff />}
        title="Não foi possível carregar o perfil"
        message="Confira sua conexão e tente de novo."
        action={
          <Button variant="tinted" onClick={() => void query.refresh()}>
            Tentar de novo
          </Button>
        }
      />
    ) : (
      <DelayedSkeleton loading fallback={<ProfileSkeleton />} />
    );
  if (!data.profile)
    return (
      <EmptyState icon={<UserRound />} title="Perfil não encontrado" message="Este perfil não existe ou foi removido." />
    );

  const person = data.profile;
  const photo = person.avatar_url === brokenPhoto ? null : person.avatar_url;
  const displayName = person.name?.trim() || "Membro do clube";
  const identity = (
    <header className="flex flex-col items-center text-center">
      <ZoomableImage
        source="profile-photo"
        src={photo}
        largeSrc={photo && largestImageUrl(photo)}
        label={`Ampliar foto de ${displayName}`}
        title={`foto de ${displayName}`}
        className="flex rounded-full"
      >
        <Avatar
          src={person.avatar_url}
          crop={person.avatar_crop}
          name={person.name}
          onImageError={setBrokenPhoto}
          className="size-[5.5rem] text-title2 ring-4 ring-[var(--bg)] sm:size-28"
        />
      </ZoomableImage>
      <h1 className="font-display mt-2 max-w-full text-title2 text-label [overflow-wrap:anywhere] sm:text-large-title">
        {displayName}
      </h1>
      {person.bio && (
        <p className="mt-0.5 max-w-md truncate text-subhead text-label-2" title={person.bio}>
          {person.bio}
        </p>
      )}
    </header>
  );
  const backHref = own ? "/conta" : "/inicio";
  if (closed)
    return (
      <div className="mx-auto w-full max-w-3xl space-y-8">
        {banner}
        <ClosedProfileHero profileId={profileId} locked={locked} name={displayName} identity={identity} backHref={backHref} />
      </div>
    );
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      {banner}
      <ProfileHero
        profileId={profileId}
        mine={own && !preview}
        name={displayName}
        library={data.library}
        platforms={data.platforms}
        backHref={backHref}
        onEditProfile={() => editDialog.show()}
        identity={identity}
      />

      <SharedView profileId={profileId}>
        <ProfileSections profileId={profileId} name={displayName} linked={!preview} />
      </SharedView>

      {own && (
        <Sheet
          open={editDialog.open}
          onOpenChange={(open) => (open ? editDialog.show() : editDialog.close())}
          title="Foto, nome e frase"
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
                className="size-20 text-title3"
              />
              {typedAvatar && !avatarProblem && !avatarBroken && (
                <Button variant="plain" size="sm" onClick={() => frame({ url: typedAvatar, file: null })}>
                  <Crop aria-hidden />
                  Ajustar foto
                </Button>
              )}
            </div>
            <TextField
              label="Nome"
              value={name}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              onChange={(event) => {
                setName(event.target.value);
                setFormError("");
              }}
            />
            <TextField
              label="Frase"
              value={bio}
              maxLength={Math.max(BIO_MAX, savedBio.length)}
              onChange={(event) => setBio(event.target.value.slice(0, Math.max(BIO_MAX, savedBio.length)))}
              hint={`${bio.length}/${BIO_MAX}`}
              error={bio !== savedBio && bio.trim().length > BIO_MAX ? `Encurte para até ${BIO_MAX} caracteres.` : undefined}
            />
            <TextField
              label="Link do avatar"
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
                  ? "Envie uma foto, cole um link ou escolha uma imagem na galeria de um jogo."
                  : "Ou escolha uma imagem na galeria de um jogo."
              }
              error={
                avatarProblem ||
                (avatarChanged && avatarBroken
                  ? "Não foi possível exibir essa imagem. Use outro link ou escolha uma imagem na página de um jogo."
                  : undefined)
              }
            />
            {mediaUploadsEnabled() && !isDemo && (
              <>
                <Button variant="tinted" block loading={uploading} onClick={() => avatarFile.current?.click()}>
                  <ImagePlus aria-hidden className="size-5" />
                  Enviar foto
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
              Salvar alterações
            </Button>
          </form>
        </Sheet>
      )}
      {own && (
        <AvatarCropEditor
          imageUrl={framing?.url ?? null}
          name="Sua foto"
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

export function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6" aria-label="Carregando perfil">
      <div className="flex flex-col items-center">
        <Skeleton className="-mx-4 -mt-[calc(0.75rem+var(--page-header-safe,0px))] h-[clamp(9rem,calc(22*var(--svh)),13rem)] w-[calc(100%+2rem)] rounded-none sm:-mx-8 sm:h-56 sm:w-[calc(100%+4rem)] min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64 min-[900px]:w-full min-[900px]:rounded-t-card" />
        <Skeleton className="-mt-11 size-[5.5rem] rounded-full ring-4 ring-[var(--bg)] sm:-mt-14 sm:size-28" />
        <Skeleton className="mt-3 h-7 w-44 sm:h-8 sm:w-52" />
        <Skeleton className="mt-2 h-4 w-56 max-w-full" />
      </div>
      <FavoritesShowcaseSkeleton />
    </div>
  );
}
