"use client";
import { useClub } from "@/components/club-provider";

import { useEffect, useMemo, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import {
  CalendarDays,
  Flag,
  Gamepad2,
  Heart,
  Library,
  Pencil,
  Save,
  UserRound,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fetchProfileWithGames } from "@/lib/data";
import { formatDate } from "@/lib/utils";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useApp } from "./app-provider";
import { Avatar } from "./ui/avatar";
import { Dialog, DialogContent, DialogTrigger } from "./ui/dialog";
import { GameListCard } from "./game-list-card";
import { FavoriteGameCard } from "./favorite-game-card";
import { PlatformCard } from "./platform-card";
import { ListSkeleton, Skeleton } from "./ui/skeleton";
import { useUrlDialog, useUrlTab } from "@/hooks/use-url-state";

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
  const [backlogParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const [completedParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const [favoritesParent] = useAutoAnimate<HTMLDivElement>({
    duration: 160,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
  const data = query.data;
  const editDialog = useUrlDialog("edit-profile", { item: profileId });
  const [activeTab, setActiveTab] = useUrlTab(
    "list",
    ["favorites", "backlog", "completed", "platforms"] as const,
    "favorites",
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

  if (query.isInitialLoading)
    return (
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 text-center">
          <Skeleton className="mx-auto size-24 rounded-full" />
          <Skeleton className="mx-auto mt-4 h-7 w-44" />
          <Skeleton className="mx-auto mt-2 h-4 w-64" />
        </div>
        <ListSkeleton />
      </div>
    );
  if (!data?.profile)
    return (
      <div className="grid min-h-[60dvh] place-items-center text-center">
        <div className="max-w-xs">
          <UserRound className="mx-auto size-9 text-zinc-700" />
          {query.error && !data ? (
            <>
              <h1 className="mt-3 text-lg font-black">
                Não foi possível carregar o perfil
              </h1>
              <p className="mt-1.5 text-sm text-zinc-500">
                Confira sua conexão e tente de novo.
              </p>
              <button
                type="button"
                onClick={() => void query.refresh()}
                className="mt-4 rounded-xl border border-white/10 px-4 py-2 text-xs font-bold text-zinc-300 hover:bg-white/5"
              >
                Tentar de novo
              </button>
            </>
          ) : (
            <>
              {/* Profiles are visible only to the person and to members of a club they share. */}
              <h1 className="mt-3 text-lg font-black">Perfil não disponível</h1>
              <p className="mt-1.5 text-sm text-zinc-500">
                Você vê o perfil de quem participa de um clube com você.
              </p>
            </>
          )}
        </div>
      </div>
    );

  const person = data.profile;
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <section className="profile-hero relative mb-7 overflow-hidden rounded-[30px] border border-white/8 bg-white/[0.025] p-6 text-center">
        <div className="profile-hero-glow pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-violet-500/10 to-transparent" />
        {own && (
          <Dialog
            open={editDialog.open}
            onOpenChange={(open) =>
              open ? editDialog.show() : editDialog.close()
            }
          >
            <DialogTrigger asChild>
              <button
                aria-label="Editar perfil"
                title="Editar perfil"
                className="profile-hero-action profile-edit-action absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-violet-200 transition hover:bg-violet-500/20 hover:text-white"
              >
                <Pencil className="size-4" />
              </button>
            </DialogTrigger>
            <DialogContent title="Editar perfil">
              <form
                noValidate
                onSubmit={(event) => void saveProfile(event)}
                className="space-y-4 p-5"
              >
                <label className="block">
                  <span className="mb-1.5 block text-[10px] font-black uppercase tracking-wider text-zinc-500">
                    Nome
                  </span>
                  <input
                    value={name}
                    maxLength={NAME_MAX}
                    autoComplete="nickname"
                    onChange={(event) => {
                      setName(event.target.value);
                      setFormError("");
                    }}
                    className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm outline-none focus:border-violet-500"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 flex items-baseline justify-between text-[10px] font-black uppercase tracking-wider text-zinc-500">
                    Sobre você
                    <span className="font-bold normal-case tracking-normal text-zinc-600">
                      {bio.length}/{BIO_MAX}
                    </span>
                  </span>
                  <textarea
                    value={bio}
                    maxLength={BIO_MAX}
                    onChange={(event) => setBio(event.target.value)}
                    rows={3}
                    className="w-full resize-none rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-sm outline-none focus:border-violet-500"
                  />
                </label>
                <div>
                  <span className="mb-1.5 block text-[10px] font-black uppercase tracking-wider text-zinc-500">
                    URL do avatar
                  </span>
                  <div className="flex items-center gap-3">
                    <Avatar
                      src={avatarProblem ? null : typedAvatar || null}
                      crop={
                        typedAvatar === person.avatar_url
                          ? person.avatar_crop
                          : null
                      }
                      name={name}
                      onImageError={setBrokenAvatar}
                      className="size-12 shrink-0"
                    />
                    <label className="relative min-w-0 flex-1">
                      <input
                        type="url"
                        inputMode="url"
                        value={avatar}
                        maxLength={AVATAR_URL_MAX}
                        aria-invalid={Boolean(avatarProblem || avatarBroken)}
                        onChange={(event) => {
                          setAvatar(event.target.value);
                          setFormError("");
                        }}
                        placeholder="https://…"
                        className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 pr-10 text-sm outline-none focus:border-violet-500"
                      />
                      {avatar && (
                        <button
                          type="button"
                          onClick={() => setAvatar("")}
                          aria-label="Limpar URL do avatar"
                          className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-zinc-500 hover:bg-white/8 hover:text-zinc-200"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                    </label>
                  </div>
                  {(avatarProblem || (avatarChanged && avatarBroken)) && (
                    <p className="mt-1.5 text-xs text-red-300">
                      {avatarProblem ||
                        "Não foi possível exibir essa imagem. Use outro link ou escolha uma imagem na página de um jogo."}
                    </p>
                  )}
                </div>
                {formError && (
                  <p role="alert" className="text-xs text-red-300">
                    {formError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-violet-600 px-4 text-sm font-extrabold disabled:opacity-50"
                >
                  <Save className="size-4" />
                  {saving ? "Salvando…" : "Salvar alterações"}
                </button>
              </form>
            </DialogContent>
          </Dialog>
        )}
        <div className="profile-avatar-wrap relative mx-auto w-fit p-2">
          <Avatar
            src={person.avatar_url}
            crop={person.avatar_crop}
            name={person.name}
            className="size-24 border-2 border-violet-400/25 text-xl shadow-xl"
          />
        </div>
        <h1 className="mt-4 text-2xl font-black tracking-tight">
          {person.name?.trim() || "Membro do clube"}
        </h1>
        {person.bio && (
          <p className="mx-auto mt-2 max-w-md break-words text-sm leading-relaxed text-zinc-400">
            {person.bio}
          </p>
        )}
        {person.created_at && (
          <div className="profile-since mt-4 flex justify-center text-[10px] font-bold text-zinc-500">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <CalendarDays className="size-3" />
              Desde {formatDate(person.created_at)}
            </span>
          </div>
        )}
      </section>

      <Tabs.Root
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as typeof activeTab)}
      >
        <Tabs.List className="app-tabs mb-5 grid grid-cols-4 rounded-2xl border border-white/8 bg-white/[0.025] p-1.5">
          <Tabs.Trigger
            value="favorites"
            className="flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[10px] font-extrabold text-zinc-500 outline-none data-[state=active]:bg-pink-500/10 data-[state=active]:text-pink-300"
          >
            <Heart className="size-4" />
            <span>{data.favorites.length} Favoritos</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="backlog"
            className="flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[10px] font-extrabold text-zinc-500 outline-none data-[state=active]:bg-violet-500/15 data-[state=active]:text-violet-300"
          >
            <Library className="size-4" />
            <span>{data.backlog.length} Jogos</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="completed"
            className="flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[10px] font-extrabold text-zinc-500 outline-none data-[state=active]:bg-emerald-500/10 data-[state=active]:text-emerald-300"
          >
            <Flag className="size-4" />
            <span>{data.completed.length} Finalizados</span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="platforms"
            className="flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[10px] font-extrabold text-zinc-500 outline-none data-[state=active]:bg-cyan-500/10 data-[state=active]:text-cyan-300"
          >
            <Gamepad2 className="size-4" />
            <span>{data.platforms.length} Consoles</span>
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content
          value="favorites"
          className="outline-none data-[state=active]:animate-fade-in"
        >
          {data.favorites.length ? (
            <div
              ref={favoritesParent}
              className="poster-game-grid grid gap-2.5 sm:gap-3"
            >
              {data.favorites.map((game) => (
                <FavoriteGameCard key={game.id} game={game} />
              ))}
            </div>
          ) : (
            <Empty text="Nenhum jogo favorito." />
          )}
        </Tabs.Content>
        <Tabs.Content
          value="backlog"
          className="outline-none data-[state=active]:animate-fade-in"
        >
          {data.backlog.length ? (
            <div ref={backlogParent} className="space-y-3">
              {data.backlog.map((game) => (
                <GameListCard key={game.id} game={game} />
              ))}
            </div>
          ) : (
            <Empty text="Nenhum jogo adicionado." />
          )}
        </Tabs.Content>
        <Tabs.Content
          value="completed"
          className="outline-none data-[state=active]:animate-fade-in"
        >
          {data.completed.length ? (
            <div ref={completedParent} className="space-y-3">
              {data.completed.map((game) => (
                <GameListCard key={game.id} game={game} />
              ))}
            </div>
          ) : (
            <Empty text="Nenhum jogo finalizado." />
          )}
        </Tabs.Content>
        <Tabs.Content
          value="platforms"
          className="outline-none data-[state=active]:animate-fade-in"
        >
          {data.platforms.length ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {data.platforms.map((platform) => (
                <PlatformCard
                  key={platform.igdb_platform_id}
                  platform={platform}
                />
              ))}
            </div>
          ) : (
            <Empty text="Nenhum console adicionado." />
          )}
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid min-h-52 place-items-center rounded-3xl border border-dashed border-white/10 text-center">
      <div>
        <Gamepad2 className="mx-auto size-8 text-zinc-700" />
        <p className="mt-3 text-sm text-zinc-500">{text}</p>
      </div>
    </div>
  );
}
