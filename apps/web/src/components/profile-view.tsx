"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import { CloudOff, Gamepad2, Library, Pencil, Settings2, Trophy, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import { formatDate } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Avatar } from "./ui/avatar";
import { Button, ButtonLink } from "./ui/button";
import { EmptyState } from "./ui/empty-state";
import { Notice, TextArea } from "./ui/form";
import { BackLink } from "./ui/page";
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
import { useUrlDialog } from "@/hooks/use-url-state";
import { useTabParam } from "./ui/use-tab-param";

const NAME_MAX = 80;
const BIO_MAX = 500;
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

export function ProfileView({
  profileId,
  own = false,
}: {
  profileId: string;
  own?: boolean;
}) {
  const { clubId } = useClub();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const { isDemo, refreshProfile, updateProfile } = useApp();
  const query = useStaleQuery(
    `profile-games:${profileId}`,
    () => fetchProfileWithGames(supabase, profileId, isDemo),
    true,
    { staleTime: 120_000 },
  );
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [brokenAvatar, setBrokenAvatar] = useState<string | null>(null);
  const data = query.data;
  const editDialog = useUrlDialog("edit-profile", { item: profileId });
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
    // The avatar field already explains its own problem next to it.
    if (avatarProblem || (avatarChanged && avatarBroken)) return;
    setFormError("");
    setSaving(true);
    const avatarUrl = typedAvatar || null;
    const patch = {
      name: trimmedName.slice(0, NAME_MAX),
      bio: bio.trim().slice(0, BIO_MAX) || null,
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
    // Profiles are visible only to the person and to members of a club they share.
    return (
      <EmptyState
        icon={<UserRound />}
        title="Perfil não disponível"
        message="Você vê o perfil de quem participa de um clube com você."
      />
    );

  const person = data.profile;
  const displayName = person.name?.trim() || "Membro do clube";
  const lists = {
    backlog: { games: data.backlog, empty: "Nenhum jogo na biblioteca", icon: <Library /> },
    completed: { games: data.completed, empty: "Nenhum jogo finalizado", icon: <Trophy /> },
  } as const;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 sm:space-y-6">
      <ProfileHero profileId={profileId} own={own}>
        {!own && (
          <div className="mb-2 sm:mb-4">
            <BackLink fallbackHref="/perfil" />
          </div>
        )}
        {/* Phone: avatar beside the name and the actions under both, so the favorites and the
            numbers fit on the first screen. From sm up the avatar grows and the actions sit under the name. */}
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:gap-x-6 sm:gap-y-4">
          <Avatar
            src={person.avatar_url}
            crop={person.avatar_crop}
            name={person.name}
            className="size-[4.5rem] text-title3 sm:row-span-2 sm:size-28 sm:text-title2"
          />
          <div className="min-w-0 sm:self-end">
            <h1 className="font-display text-title2 text-label [overflow-wrap:anywhere] sm:text-large-title">
              {displayName}
            </h1>
            {person.bio && (
              <p className="mt-0.5 max-w-md text-subhead text-label-2 [overflow-wrap:anywhere] max-sm:line-clamp-3">
                {person.bio}
              </p>
            )}
            {person.created_at && (
              <p className="mt-1 text-footnote text-label-2">No clube desde {formatDate(person.created_at)}</p>
            )}
          </div>
          {!own && (
            <div className="col-span-2 flex min-h-11 sm:col-span-1 sm:col-start-2 sm:self-start">
              <FollowButton userId={profileId} name={person.name} />
            </div>
          )}
          {own && (
            <div className="col-span-2 flex gap-2 sm:col-span-1 sm:col-start-2 sm:self-start">
              <Button variant="gray" onClick={() => editDialog.show()} className="max-sm:flex-1">
                <Pencil aria-hidden />
                Editar perfil
              </Button>
              <ButtonLink variant="gray" href="/conta" className="max-sm:flex-1">
                <Settings2 aria-hidden />
                Ajustes
              </ButtonLink>
            </div>
          )}
        </header>
      </ProfileHero>

      <ProfileDiarySections profileId={profileId} own={own} />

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
            <TextArea
              label="Sobre você"
              value={bio}
              maxLength={BIO_MAX}
              rows={3}
              className="min-h-24 resize-none"
              onChange={(event) => setBio(event.target.value)}
              hint={`${bio.length}/${BIO_MAX}`}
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
              hint="Ou escolha uma imagem na galeria de um jogo."
              error={
                avatarProblem ||
                (avatarChanged && avatarBroken
                  ? "Não foi possível exibir essa imagem. Use outro link ou escolha uma imagem na página de um jogo."
                  : undefined)
              }
            />
            {formError && <Notice tone="error">{formError}</Notice>}
            <Button type="submit" block size="lg" loading={saving}>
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
      <div className="flex items-center gap-4 pt-2 sm:gap-6">
        <Skeleton className="size-[4.5rem] shrink-0 rounded-full sm:size-28" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <Skeleton className="h-7 w-44 max-w-full sm:h-8 sm:w-52" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <Skeleton className="h-4 w-36" />
        </div>
      </div>
      <Skeleton className="h-8 w-full rounded-button" />
      <PosterGrid>
        <PosterGridSkeleton count={6} />
      </PosterGrid>
    </div>
  );
}
