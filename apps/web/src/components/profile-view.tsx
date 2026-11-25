"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CloudOff, Gamepad2, ImagePlus, Library, Lock, Plus, Trophy, UserRound } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import { audienceCode, fetchPublicProfile, type ProfileAudience } from "@/lib/diary";
import type { ProfileWithGames } from "@/lib/types";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Notice } from "./ui/form";
import { PosterGrid } from "./ui/poster";
import { PosterGridSkeleton } from "./ui/poster-card";
import { Segmented } from "./ui/segmented";
import { Sheet } from "./ui/sheet";
import { DelayedSkeleton, Skeleton } from "./ui/skeleton";
import { TextField } from "./ui/text-field";
import { FavoriteGameCard } from "./favorite-game-card";
import { PlatformCard } from "./platform-card";
import { FollowButton } from "./diary/follow-button";
import { ProfileDiarySections } from "./diary/profile-diary-sections";
import { ProfileHero } from "./diary/profile-hero";
import { ProfileAudienceProvider, parseAudience, useLibraryAccess } from "./diary/profile-audience";
import { ProfilePreviewBanner } from "./diary/profile-preview-banner";
import { useUrlDialog } from "@/hooks/use-url-state";
import { useTabParam } from "./ui/use-tab-param";
import { AVATAR_IMAGE, MEDIA_IMAGE_TYPES } from "@/lib/media-image";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";

const NAME_MAX = 80;
/** New bios are one short line; longer ones saved before stay as they are until edited. */
const BIO_MAX = 50;
const AVATAR_URL_MAX = 2048;

/** A typed avatar must be an absolute https image URL; anything else would never render. */
function avatarUrlProblem(value: string) {
  if (!value) return "";
  if (value.length > AVATAR_URL_MAX) return "Esse link de imagem é longo demais.";
  try {
    if (!/\s/.test(value) && new URL(value).protocol === "https:") return "";
  } catch {
    // handled below
  }
  return "Use um link de imagem que comece com https://.";
}

/**
 * A profile. Someone else's shows what you may see of it; your own (`own`) shows everything and its
 * editing. "Ver como os outros veem" (`?visao=visitante&como=<audience>`) is your own profile drawn
 * exactly as another person's, with only what that visitor may see: every query then asks the server
 * for your rows as that visitor reads them (`ProfileAudienceProvider`).
 */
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
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { isDemo, user, refreshProfile, updateProfile } = useApp();
  const signedIn = Boolean(user);
  const query = useStaleQuery(
    audience ? `profile-games:${profileId}:como:${audienceCode(audience)}` : `profile-games:${profileId}:${signedIn ? "in" : "out"}`,
    async (): Promise<ProfileWithGames> => {
      if (isDemo) return fetchProfileWithGames(supabase, profileId, isDemo);
      // The profile is public, the same for everyone (public_profile); the library needs an account
      // and follows its own setting, and the imagined visitor of the preview never reads it.
      const [profile, library] = await Promise.all([
        fetchPublicProfile(supabase, profileId),
        signedIn && !audience ? fetchProfileWithGames(supabase, profileId, isDemo) : Promise.resolve(null),
      ]);
      return {
        ...(library ?? { backlog: [], completed: [], favorites: [], library: [], platforms: [], votedGameIds: [], rankingGameIds: [] }),
        profile: profile && { id: profile.id, name: profile.name, avatar_url: profile.avatar_url, avatar_crop: profile.avatar_crop, bio: profile.bio, created_at: profile.created_at },
      };
    },
    true,
    { staleTime: 120_000 },
  );
  const libraryAccess = useLibraryAccess(profileId);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [saving, setSaving] = useState(false);
  // "Enviar foto" (media bucket configured): the compressed file becomes the avatar link below.
  const [uploading, setUploading] = useState(false);
  const avatarFile = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState("");
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const data = query.data;
  const editDialog = useUrlDialog("edit-profile", { item: profileId });
  const router = useRouter();
  const pathname = usePathname();
  // "Ver como os outros veem": your own profile drawn exactly as a visitor's, until "Sair".
  const preview = Boolean(audience);
  const leavePreview = () => router.replace(pathname);
  const changeAudience = (next: ProfileAudience) =>
    router.replace(`${pathname}?visao=visitante&como=${audienceCode(next)}`, { scroll: false });
  const banner = audience && <ProfilePreviewBanner audience={audience} onChange={changeAudience} onLeave={leavePreview} />;
  const [activeTab, setActiveTab] = useTabParam(
    "list",
    ["backlog", "completed", "platforms"] as const,
    "backlog",
  );
  const initializedEdit = useRef(false);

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
    setFormError("");
  }, [data?.profile, editDialog.open]);

  const savedBio = data?.profile?.bio || "";
  const typedAvatar = avatar.trim();
  // The saved avatar may be a gallery image (same-origin path); only a changed URL is re-validated.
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
    // The avatar and bio fields already explain their own problems next to them.
    if (avatarProblem || (avatarChanged && avatarBroken)) return;
    if (bio !== savedBio && bio.trim().length > BIO_MAX) return;
    setFormError("");
    setSaving(true);
    const avatarUrl = typedAvatar || null;
    const patch = {
      name: trimmedName.slice(0, NAME_MAX),
      bio: (bio === savedBio ? bio : bio.trim()) || null,
      avatar_url: avatarUrl,
      // A new image starts centered; the saved framing only applies to the image it was made for.
      avatar_crop:
        avatarUrl === data.profile.avatar_url
          ? (data.profile.avatar_crop ?? null)
          : null,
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

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setFormError("");
    try {
      const { url } = await uploadPicture<{ url: string }>("/api/media/avatar", file, AVATAR_IMAGE);
      setAvatar(url);
      setBrokenAvatar(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Não foi possível enviar a foto agora.");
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
    // Profiles are public: only an id that is not (or no longer) an account lands here.
    return (
      <EmptyState icon={<UserRound />} title="Perfil não encontrado" message="Este perfil não existe ou foi removido." />
    );

  const person = data.profile;
  const displayName = person.name?.trim() || "Membro do clube";
  // An empty shelf of someone whose library you may not read is private, not empty.
  const closed = libraryAccess === false;
  const lists = {
    backlog: { games: data.backlog, empty: "Nenhum jogo na biblioteca", icon: <Library /> },
    completed: { games: data.completed, empty: "Nenhum jogo finalizado", icon: <Trophy /> },
  } as const;
  const privateShelf = (
    <EmptyState
      compact
      icon={<Lock />}
      title="Biblioteca privada"
      message={preview ? "Este visitante não vê sua biblioteca." : `${displayName} não compartilha a biblioteca com você.`}
    />
  );
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 sm:space-y-6">
      {banner}
      <ProfileHero
        profileId={profileId}
        mine={own && !preview}
        backHref={own ? undefined : "/perfil"}
        onEditProfile={() => editDialog.show()}
        onPreview={() => router.push(`${pathname}?visao=visitante`)}
        identity={
          <header className="flex flex-col items-center text-center">
            <Avatar
              src={person.avatar_url}
              crop={person.avatar_crop}
              name={person.name}
              className="size-[5.5rem] text-title2 ring-4 ring-[var(--bg)] sm:size-28"
            />
            <h1 className="font-display mt-2 max-w-full text-title2 text-label [overflow-wrap:anywhere] sm:text-large-title">
              {displayName}
            </h1>
            {person.bio && (
              <p className="mt-0.5 max-w-md truncate text-subhead text-label-2" title={person.bio}>
                {person.bio}
              </p>
            )}
            {!own && (
              <div className="mt-3 flex min-h-11 justify-center">
                <FollowButton userId={profileId} name={person.name} />
              </div>
            )}
            {preview && (
              // What the visitor sees here (a follower: "Seguindo"); it does nothing on your own profile.
              <Button className="mt-3 w-[8.25rem] px-0" variant={audience?.follower ? "gray" : "filled"} disabled aria-disabled>
                {audience?.follower ? <Check aria-hidden /> : <Plus aria-hidden />}
                {audience?.follower ? "Seguindo" : "Seguir"}
              </Button>
            )}
          </header>
        }
      />

      <ProfileDiarySections profileId={profileId} own={own && !preview} name={displayName} />

      <Segmented
        label="Listas do perfil"
        value={activeTab}
        onChange={setActiveTab}
        size="sm"
        className="flex w-full"
        options={[
          { value: "backlog", label: "Jogos" },
          { value: "completed", label: "Finalizados" },
          { value: "platforms", label: "Consoles" },
        ]}
      />

      <section className="min-h-[40dvh]">
        {activeTab === "platforms" ? (
          data.platforms.length ? (
            <>
              <ListCount count={data.platforms.length} one="console" many="consoles" />
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {data.platforms.map((platform) => (
                  <PlatformCard key={platform.igdb_platform_id} platform={platform} />
                ))}
              </ul>
            </>
          ) : closed ? (
            privateShelf
          ) : (
            <EmptyState compact icon={<Gamepad2 />} title="Nenhum console adicionado" />
          )
        ) : lists[activeTab].games.length ? (
          <>
            <ListCount count={lists[activeTab].games.length} one="jogo" many="jogos" />
            <PosterGrid>
              {lists[activeTab].games.map((game) => (
                <FavoriteGameCard key={game.id} game={game} />
              ))}
            </PosterGrid>
          </>
        ) : closed ? (
          privateShelf
        ) : (
          <EmptyState compact icon={lists[activeTab].icon} title={lists[activeTab].empty} />
        )}
      </section>

      {own && (
        <Sheet
          open={editDialog.open}
          onOpenChange={(open) => (open ? editDialog.show() : editDialog.close())}
          title="Editar perfil"
        >
          <form noValidate onSubmit={(event) => void saveProfile(event)} className="space-y-4 pt-1">
            <div className="flex justify-center">
              <Avatar
                src={avatarProblem ? null : typedAvatar || null}
                crop={typedAvatar === person.avatar_url ? person.avatar_crop : null}
                name={name}
                onImageError={setBrokenAvatar}
                className="size-20 text-title3"
              />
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
              label="Sobre você"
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
                    void uploadAvatar(event.target.files?.[0]);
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
    </div>
  );
}

function ListCount({ count, one, many }: { count: number; one: string; many: string }) {
  return (
    <p className="mb-3 text-footnote text-label-2">
      <span className="tabular">{count}</span> {count === 1 ? one : many}
    </p>
  );
}

/** A geometria do perfil (avatar, nome, abas, grade), para os dados chegarem sem salto. */
export function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6" aria-label="Carregando perfil">
      <div className="flex flex-col items-center">
        <Skeleton className="-mx-4 -mt-3 h-[clamp(8.5rem,21svh,11rem)] w-[calc(100%+2rem)] rounded-none sm:-mx-8 sm:h-56 sm:w-[calc(100%+4rem)] min-[900px]:mx-0 min-[900px]:mt-0 min-[900px]:h-64 min-[900px]:w-full min-[900px]:rounded-t-card" />
        <Skeleton className="-mt-11 size-[5.5rem] rounded-full ring-4 ring-[var(--bg)] sm:-mt-14 sm:size-28" />
        <Skeleton className="mt-3 h-7 w-44 sm:h-8 sm:w-52" />
        <Skeleton className="mt-2 h-4 w-56 max-w-full" />
      </div>
      <Skeleton className="h-8 w-full rounded-button" />
      <PosterGrid>
        <PosterGridSkeleton count={6} />
      </PosterGrid>
    </div>
  );
}
