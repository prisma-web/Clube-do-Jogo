"use client";

import { useMemo, useState } from "react";
import { BookOpen, Crown, Flame, Gamepad2, Heart, Music, Palette, Plus, Sparkles, ThumbsDown, Users } from "lucide-react";
import {
  computePersonalCommunityWall,
  type GotyCommunityGameSummary,
  type GotyCommunityMemberShowcase,
  type GotyFullState,
  type GotyPersonalCategory,
  type GotySearchGameResult,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { useTabParam } from "@/components/ui/use-tab-param";
import { cn } from "@/lib/utils";
import { GotyPickerSheet } from "./goty-picker";

const VIEWS = ["minhas", "mural"] as const;
type View = (typeof VIEWS)[number];

const glyphs: Record<string, typeof Crown> = {
  "meu-goty": Crown,
  "melhor-narrativa": BookOpen,
  "melhor-direcao-de-arte": Palette,
  "melhor-trilha-sonora": Music,
  "melhor-gameplay": Gamepad2,
  "maior-surpresa": Sparkles,
  "melhor-multiplayer": Users,
  "jogo-que-mais-marcou": Heart,
  "maior-decepcao": ThumbsDown,
};

function Glyph({ slug, className }: { slug: string; className?: string }) {
  const Icon = glyphs[slug] ?? Flame;
  return <Icon aria-hidden className={className} />;
}

const isUuid = (value: string | null | undefined): value is string =>
  Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));
const titleKey = (title: string) => title.trim().toLocaleLowerCase("pt-BR");
const facts = (year: number | null, genres: string[], platforms: string[]) =>
  [year ? String(year) : null, ...genres.slice(0, 2), ...platforms.slice(0, 2)].filter(Boolean).join(" · ");

/** Seu GOTY: each member's own game of the year by category, and the club's wall with everyone's picks. */
export function GotyPersonal({
  state,
  userId,
  onSavePick,
  onClearPick,
}: {
  state: GotyFullState;
  userId: string;
  onSavePick: (categoryId: string, game: GotySearchGameResult) => Promise<boolean>;
  onClearPick: (categoryId: string) => Promise<void>;
}) {
  const [view, setView] = useTabParam<View>("secao", VIEWS, "minhas");
  const [picking, setPicking] = useState<GotyPersonalCategory | null>(null);
  const [wallCategory, setWallCategory] = useState("all");
  const [game, setGame] = useState<GotyCommunityGameSummary | null>(null);
  const [member, setMember] = useState<GotyCommunityMemberShowcase | null>(null);
  const open = state.event.personal_voting_open;

  const myPicks = useMemo(() => state.personalPicks.filter((pick) => pick.user_id === userId), [state.personalPicks, userId]);
  const myPick = useMemo(() => new Map(myPicks.map((pick) => [pick.category_id, pick])), [myPicks]);
  const myTitles = useMemo(() => new Set(myPicks.map((pick) => titleKey(pick.game_title))), [myPicks]);
  const fullWall = useMemo(
    () => computePersonalCommunityWall(state.personalPicks, state.personalCategories, state.profiles),
    [state.personalCategories, state.personalPicks, state.profiles],
  );
  const wall = useMemo(
    () =>
      wallCategory === "all"
        ? fullWall
        : computePersonalCommunityWall(
            state.personalPicks.filter((pick) => pick.category_id === wallCategory),
            state.personalCategories,
            state.profiles,
          ),
    [fullWall, state.personalCategories, state.personalPicks, state.profiles, wallCategory],
  );
  const [main, ...others] = state.personalCategories;
  const mainPick = main ? myPick.get(main.id) ?? null : null;
  const totalCategories = state.personalCategories.length;

  return (
    <div className="space-y-5">
      <Segmented
        label="Seu GOTY"
        size="sm"
        value={view}
        onChange={setView}
        className="flex w-full sm:w-auto"
        options={[
          { value: "minhas", label: `Suas escolhas · ${myPicks.length}/${totalCategories}` },
          { value: "mural", label: `Mural do clube · ${fullWall.totalParticipants}` },
        ]}
      />

      {view === "minhas" && (
        <div className="space-y-6">
          {!open && <p className="px-4 text-footnote text-label-3">As escolhas do Seu GOTY estão fechadas.</p>}
          {main && (
            <section aria-label={main.name} className="card flex items-center gap-4 p-4">
              {mainPick ? (
                <Poster src={mainPick.game_image_url} title={mainPick.game_title} className="w-24 sm:w-28" />
              ) : (
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => setPicking(main)}
                  aria-label={`Escolher ${main.name}`}
                  className="grid aspect-[3/4] w-24 shrink-0 place-items-center rounded-[calc(var(--r-card)-4px)] bg-fill-3 text-label-2 shadow-[inset_0_0_0_1.5px_var(--separator)] transition-colors hover:bg-fill-2 disabled:opacity-40 sm:w-28"
                >
                  <Plus aria-hidden className="size-6" />
                </button>
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-footnote text-label-2">
                  <Crown aria-hidden className="size-4" />
                  {main.name}
                </p>
                <h3 className="font-display mt-1 text-title3 text-label [overflow-wrap:anywhere]">
                  {mainPick ? mainPick.game_title : "Qual foi o seu jogo do ano?"}
                </h3>
                <p className="mt-1 text-subhead text-label-2">
                  {mainPick ? facts(mainPick.game_release_year, mainPick.game_genres, mainPick.game_platforms) : main.description}
                </p>
                {open && (
                  <Button size="sm" variant={mainPick ? "gray" : "filled"} className="mt-3" onClick={() => setPicking(main)}>
                    {mainPick ? "Trocar" : "Escolher"}
                  </Button>
                )}
              </div>
            </section>
          )}

          <ListSection title="Outras categorias">
            {others.map((category) => {
              const pick = myPick.get(category.id) ?? null;
              return (
                <ListRow
                  key={category.id}
                  onClick={open ? () => setPicking(category) : undefined}
                  chevron={open}
                  leading={
                    pick ? (
                      <Poster thumb src={pick.game_image_url} title={pick.game_title} className="my-1.5 w-10" />
                    ) : (
                      <span className="my-1.5 grid aspect-[3/4] w-10 place-items-center rounded-[8px] bg-fill-3 text-label-2">
                        <Glyph slug={category.slug} className="size-4" />
                      </span>
                    )
                  }
                  title={category.name}
                  subtitle={
                    pick ? (
                      <span className="text-label">{pick.game_title}</span>
                    ) : (
                      <span className="line-clamp-2 whitespace-normal">{category.description}</span>
                    )
                  }
                />
              );
            })}
          </ListSection>
        </div>
      )}

      {view === "mural" && (
        <div className="space-y-6">
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Membros", fullWall.totalParticipants],
              ["Escolhas", fullWall.totalPicks],
              ["Jogos", fullWall.topGames.length],
            ].map(([label, value]) => (
              <div key={label} className="card px-2 py-3">
                <dt className="text-caption text-label-2">{label}</dt>
                <dd className="tabular mt-0.5 text-title3 text-label">{value}</dd>
              </div>
            ))}
          </dl>

          <ChipRow label="Categoria do mural" exclusive>
            <Chip role="radio" selected={wallCategory === "all"} onClick={() => setWallCategory("all")}>
              Todas
            </Chip>
            {state.personalCategories.map((category) => (
              <Chip key={category.id} role="radio" selected={wallCategory === category.id} onClick={() => setWallCategory(category.id)}>
                <Glyph slug={category.slug} />
                {category.name}
              </Chip>
            ))}
          </ChipRow>

          <section aria-labelledby="goty-wall-games" className="space-y-3">
            <h3 id="goty-wall-games" className="px-4 text-footnote font-medium uppercase tracking-wide text-label-2">
              Mais escolhidos
            </h3>
            {wall.topGames.length === 0 ? (
              <EmptyState
                compact
                title="Ninguém escolheu nesta categoria"
                action={
                  <Button variant="tinted" size="sm" onClick={() => setView("minhas")}>
                    Fazer suas escolhas
                  </Button>
                }
              />
            ) : (
              <ul className="grid grid-cols-2 gap-x-3 gap-y-5 min-[480px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
                {wall.topGames.map((summary, index) => (
                  <li key={summary.key} className="min-w-0">
                    <button type="button" onClick={() => setGame(summary)} className="block w-full min-w-0 text-left">
                      <span className="relative block">
                        <Poster src={summary.image_url} title={summary.title} className="w-full" />
                        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-button bg-black/65 px-2 py-0.5 text-caption font-semibold text-white">
                          {index === 0 && wallCategory === "all" && <Crown aria-hidden className="size-3.5" />}
                          {summary.uniqueMembersCount} {summary.uniqueMembersCount === 1 ? "membro" : "membros"}
                        </span>
                      </span>
                      <span className="mt-2 line-clamp-2 text-subhead text-label [overflow-wrap:anywhere]">{summary.title}</span>
                      <span className="mt-1 flex items-center gap-1.5">
                        <AvatarStack people={summary.members} max={4} size="size-5" ring="var(--bg)" />
                        {myTitles.has(titleKey(summary.title)) && <span className="truncate text-footnote text-accent-text">você também</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {fullWall.memberShowcases.length > 0 && (
            <ListSection title="Escolhas de cada membro">
              {fullWall.memberShowcases.map((showcase) => {
                const shared =
                  showcase.user_id === userId
                    ? 0
                    : new Set(showcase.picks.map(({ pick }) => titleKey(pick.game_title)).filter((t) => myTitles.has(t))).size;
                const cover = showcase.mainGotyPick ?? showcase.picks[0]?.pick ?? null;
                return (
                  <ListRow
                    key={showcase.user_id}
                    onClick={() => setMember(showcase)}
                    leading={
                      <span className="flex items-center gap-2.5">
                        <Avatar src={showcase.profile.avatar_url} crop={showcase.profile.avatar_crop} name={showcase.profile.name} className="size-9" />
                      </span>
                    }
                    title={
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{showcase.profile.name || "Membro"}</span>
                        {showcase.user_id === userId && <span className="shrink-0 text-footnote text-label-3">você</span>}
                      </span>
                    }
                    subtitle={
                      showcase.mainGotyPick
                        ? `Meu GOTY: ${showcase.mainGotyPick.game_title}`
                        : `${showcase.picksCount} de ${totalCategories} categorias`
                    }
                    trailing={
                      <span className="flex items-center gap-2">
                        {shared > 0 && (
                          <span className="hidden text-footnote text-accent-text min-[400px]:inline">
                            {shared} em comum
                          </span>
                        )}
                        {cover && <Poster thumb src={cover.game_image_url} title={cover.game_title} className="my-1.5 w-8" />}
                      </span>
                    }
                  />
                );
              })}
            </ListSection>
          )}
        </div>
      )}

      <GotyPickerSheet
        category={picking}
        current={picking ? myPick.get(picking.id) ?? null : null}
        onClose={() => setPicking(null)}
        onPick={async (choice) => {
          if (!picking) return false;
          return onSavePick(picking.id, choice);
        }}
        onClear={async () => {
          if (!picking) return;
          const category = picking.id;
          setPicking(null);
          await onClearPick(category);
        }}
      />

      <Sheet
        open={Boolean(game)}
        onOpenChange={(next) => !next && setGame(null)}
        title={game?.title || "Jogo"}
        description={
          game
            ? `${game.uniqueMembersCount} ${game.uniqueMembersCount === 1 ? "membro" : "membros"} · ${game.totalPicks} ${game.totalPicks === 1 ? "categoria" : "categorias"}`
            : undefined
        }
      >
        {game && (
          <div className="space-y-4 pb-2 pt-1">
            {isUuid(game.game_id) && (
              <Link href={`/jogos/${game.game_id}`} className="flex items-center gap-3 px-4">
                <Poster thumb src={game.image_url} title={game.title} className="w-12" />
                <span className="min-w-0">
                  <span className="block truncate text-headline text-label">{game.title}</span>
                  <span className="block text-subhead font-medium text-accent-text">Abrir a página do jogo</span>
                </span>
              </Link>
            )}
            <ListSection>
              {game.picks.map((detail) => (
                <ListRow
                  key={`${detail.user_id}:${detail.category_id}`}
                  leading={<PersonAvatar person={detail.profile} decorative avatarClassName="my-1.5 size-9" />}
                  title={<PersonLink person={detail.profile} className="text-label" />}
                  subtitle={
                    <span className="inline-flex items-center gap-1">
                      <Glyph slug={detail.category_slug} className="size-3.5" />
                      {detail.category_name}
                    </span>
                  }
                />
              ))}
            </ListSection>
          </div>
        )}
      </Sheet>

      <Sheet
        open={Boolean(member)}
        onOpenChange={(next) => !next && setMember(null)}
        title={member ? `Seu GOTY de ${member.profile.name || "Membro"}` : "Seu GOTY"}
        description={member ? `${member.picksCount} de ${totalCategories} categorias` : undefined}
      >
        {member && (
          <div className="space-y-4 pb-2 pt-1">
            <div className="flex items-center gap-3 px-4">
              <PersonAvatar person={member.profile} decorative avatarClassName="size-10" />
              <PersonLink person={member.profile} className="text-headline text-label" />
            </div>
            <ListSection>
              {member.picks.map(({ category, pick }) => {
                const shared = member.user_id !== userId && myTitles.has(titleKey(pick.game_title));
                return (
                  <ListRow
                    key={category.id}
                    leading={<Poster thumb src={pick.game_image_url} title={pick.game_title} className="my-1.5 w-10" />}
                    title={<span className="block truncate">{pick.game_title}</span>}
                    subtitle={
                      <span className="inline-flex items-center gap-1">
                        <Glyph slug={category.slug} className="size-3.5" />
                        {category.name}
                      </span>
                    }
                    trailing={shared ? <span className={cn("text-footnote text-accent-text")}>em comum</span> : undefined}
                  />
                );
              })}
            </ListSection>
          </div>
        )}
      </Sheet>
    </div>
  );
}
