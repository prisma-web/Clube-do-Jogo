"use client";

import { useMemo, useState } from "react";
import { BookOpen, Crown, Flame, Gamepad2, Heart, Music, Palette, ThumbsDown, Users, Zap } from "lucide-react";
import {
  computePersonalCommunityWall,
  gotyGamePageId,
  type GotyCommunityGameSummary,
  type GotyFullState,
  type GotyPersonalCategory,
  type GotyPersonalPick,
  type GotySearchGameResult,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { GameInfoLink } from "@/components/game/game-info-link";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Avatar, AvatarStack } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Counts } from "@/components/ui/counts";
import { Chip, ChipRow } from "@/components/ui/chip";
import { Disclosure } from "@/components/ui/disclosure";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { useUrlDialog, useUrlText } from "@/hooks/use-url-state";
import { gameHref } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { GotyPickerSheet } from "./goty-picker";
import { coverIndex } from "./use-goty";

const glyphs: Record<string, typeof Crown> = {
  "meu-goty": Crown,
  "melhor-narrativa": BookOpen,
  "melhor-direcao-de-arte": Palette,
  "melhor-trilha-sonora": Music,
  "melhor-gameplay": Gamepad2,
  "maior-surpresa": Zap,
  "melhor-multiplayer": Users,
  "jogo-que-mais-marcou": Heart,
  "maior-decepcao": ThumbsDown,
};

function Glyph({ slug, className }: { slug: string; className?: string }) {
  const Icon = glyphs[slug] ?? Flame;
  return <Icon aria-hidden className={className} />;
}

const titleKey = (title: string) => title.trim().toLocaleLowerCase("pt-BR");
const facts = (year: number | null, genres: string[], platforms: string[]) =>
  [year ? String(year) : null, ...genres.slice(0, 2), ...platforms.slice(0, 1)].filter(Boolean).join(" · ");
const people = (count: number) => `${count} ${count === 1 ? "pessoa" : "pessoas"}`;

const TOP_GAMES = 6;

export function GotyPersonal({
  state,
  everyone,
  audienceFilter,
  userId,
  onSavePick,
  onClearPick,
}: {
  state: GotyFullState;
  everyone: GotyFullState;
  audienceFilter: React.ReactNode;
  userId: string;
  onSavePick: (categoryId: string, game: GotySearchGameResult) => Promise<boolean>;
  onClearPick: (categoryId: string) => Promise<void>;
}) {
  const open = state.event.personal_voting_open;
  const pickerDialog = useUrlDialog("goty-escolha");
  const pickingId = pickerDialog.open ? pickerDialog.getParam("item") : null;
  const picking = (open && state.personalCategories.find((category) => category.id === pickingId)) || null;
  const setPicking = (category: GotyPersonalCategory | null) => (category ? pickerDialog.show({ item: category.id }) : pickerDialog.close());
  const cover = useMemo(() => coverIndex(state.categories), [state.categories]);
  const myPicks = useMemo(() => state.personalPicks.filter((pick) => pick.user_id === userId), [state.personalPicks, userId]);
  const myPick = useMemo(() => new Map(myPicks.map((pick) => [pick.category_id, pick])), [myPicks]);
  const [main, ...others] = state.personalCategories;
  const mainPick = main ? myPick.get(main.id) ?? null : null;
  const mainGameId = gotyGamePageId(mainPick?.game_id);
  const choose = open ? setPicking : undefined;

  return (
    <div className="space-y-8">
      <section aria-labelledby="goty-shelf" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3 px-1">
          <h2 id="goty-shelf" className="font-display text-title3 text-label">
            Suas escolhas
          </h2>
          <span className="tabular text-footnote text-label-2">
            {myPicks.length} de {state.personalCategories.length}
          </span>
        </div>
        {!open && <p className="px-1 text-subhead text-label-2">As escolhas do Seu GOTY estão fechadas.</p>}

        {main && (
          <div className="card flex items-center gap-4 p-4">
            <button
              type="button"
              disabled={!open}
              onClick={() => choose?.(main)}
              aria-label={mainPick ? `Trocar ${main.name}: ${mainPick.game_title}` : `Escolher ${main.name}`}
              className="w-28 shrink-0 rounded-[calc(var(--r-card)-4px)] outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:cursor-default sm:w-32"
            >
              {mainPick ? (
                <Poster src={cover(mainPick)} title={mainPick.game_title} className="w-full" />
              ) : (
                <Slot slug={main.slug} large />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-footnote font-medium text-label-2">
                <Crown aria-hidden className="rating-star size-4" />
                {main.name}
              </p>
              <h3 className="font-display mt-1 text-title3 text-label [overflow-wrap:anywhere]">
                {mainPick ? mainPick.game_title : "Qual foi o seu jogo do ano?"}
              </h3>
              <p className="mt-1 line-clamp-3 text-subhead text-label-2">
                {mainPick ? facts(mainPick.game_release_year, mainPick.game_genres, mainPick.game_platforms) : main.description}
              </p>
              <div className="mt-3 flex items-center gap-1 empty:hidden">
                {open && (
                  <Button size="sm" variant={mainPick ? "gray" : "filled"} onClick={() => setPicking(main)}>
                    {mainPick ? "Trocar" : "Escolher"}
                  </Button>
                )}
                {mainPick && mainGameId && <GameInfoLink gameId={mainGameId} title={mainPick.game_title} />}
              </div>
            </div>
          </div>
        )}

        <ul className="grid grid-cols-2 gap-x-3 gap-y-5 pt-2 sm:grid-cols-4 lg:grid-cols-8">
          {others.map((category) => {
            const pick = myPick.get(category.id) ?? null;
            const pickGameId = gotyGamePageId(pick?.game_id);
            return (
              <li key={category.id} className="relative min-w-0">
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => choose?.(category)}
                  className="group block w-full min-w-0 whitespace-normal text-left outline-none disabled:cursor-default"
                >
                  <span aria-hidden className="block rounded-[calc(var(--r-card)-4px)] outline outline-2 -outline-offset-2 outline-transparent group-focus-visible:outline-[var(--accent)]">
                    {pick ? <Poster src={cover(pick)} title={pick.game_title} className="w-full" /> : <Slot slug={category.slug} />}
                  </span>
                  <span className="mt-2 flex items-start gap-1 text-caption text-label-2">
                    <Glyph slug={category.slug} className="mt-px size-3 shrink-0" />
                    <span className="line-clamp-2">{category.name}</span>
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 line-clamp-1 text-footnote [overflow-wrap:anywhere]",
                      pick ? "font-medium text-label" : open ? "text-accent-text" : "text-label-3",
                    )}
                  >
                    {pick ? pick.game_title : open ? "Escolher" : "Sem escolha"}
                  </span>
                </button>
                {pick && pickGameId && (
                  <GameInfoLink gameId={pickGameId} title={pick.game_title} variant="glass" size="sm" className="absolute left-1.5 top-1.5" />
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <Wall state={state} everyone={everyone} audienceFilter={audienceFilter} userId={userId} cover={cover} myPicks={myPicks} onChoose={choose ? () => main && choose(main) : undefined} />

      <GotyPickerSheet
        category={picking}
        current={picking ? myPick.get(picking.id) ?? null : null}
        currentCover={picking && myPick.get(picking.id) ? cover(myPick.get(picking.id)!) : null}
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
    </div>
  );
}

function Slot({ slug, large }: { slug: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className="grid aspect-[3/4] w-full place-items-center rounded-[calc(var(--r-card)-4px)] border border-dashed border-[var(--label-4)] text-label-3 transition-colors group-hover:bg-fill-4"
    >
      <Glyph slug={slug} className={large ? "size-7" : "size-5"} />
    </span>
  );
}

function Wall({
  state,
  everyone,
  audienceFilter,
  userId,
  cover,
  myPicks,
  onChoose,
}: {
  state: GotyFullState;
  everyone: GotyFullState;
  audienceFilter: React.ReactNode;
  userId: string;
  cover: ReturnType<typeof coverIndex>;
  myPicks: GotyPersonalPick[];
  onChoose?: () => void;
}) {
  const [categoryParam, setCategoryParam] = useUrlText("categoria");
  const category = state.personalCategories.some((item) => item.id === categoryParam) ? categoryParam : "all";
  const setCategory = (next: string) => setCategoryParam(next === "all" ? "" : next);
  const gameDialog = useUrlDialog("goty-jogo");
  const memberDialog = useUrlDialog("goty-membro");
  const myTitles = useMemo(() => new Set(myPicks.map((pick) => titleKey(pick.game_title))), [myPicks]);
  const fullWall = useMemo(
    () => computePersonalCommunityWall(state.personalPicks, state.personalCategories, state.profiles),
    [state.personalCategories, state.personalPicks, state.profiles],
  );
  const wall = useMemo(
    () =>
      category === "all"
        ? fullWall
        : computePersonalCommunityWall(
            state.personalPicks.filter((pick) => pick.category_id === category),
            state.personalCategories,
            state.profiles,
          ),
    [category, fullWall, state.personalCategories, state.personalPicks, state.profiles],
  );
  const total = state.personalCategories.length;
  const game = gameDialog.open ? fullWall.topGames.find((item) => item.key === gameDialog.getParam("item")) ?? null : null;
  const memberId = memberDialog.open ? memberDialog.getParam("item") : null;
  const member = useMemo(
    () =>
      memberId
        ? computePersonalCommunityWall(everyone.personalPicks, everyone.personalCategories, everyone.profiles).memberShowcases.find(
            (item) => item.user_id === memberId,
          ) ?? null
        : null,
    [everyone, memberId],
  );
  const head = wall.topGames.slice(0, TOP_GAMES);
  const rest = wall.topGames.slice(TOP_GAMES);

  const gameCard = (summary: GotyCommunityGameSummary, index: number) => {
    const pageId = gotyGamePageId(summary.game_id);
    return (
      <li key={summary.key} className="relative min-w-0">
        <button type="button" onClick={() => gameDialog.show({ item: summary.key })} className="group block w-full min-w-0 whitespace-normal text-left">
          <span aria-hidden className="relative block">
            <Poster src={cover(summary)} title={summary.title} className="w-full" />
            <span className="tabular absolute left-1.5 top-1.5 inline-flex min-w-6 items-center justify-center gap-1 rounded-button bg-black/65 px-1.5 py-0.5 text-caption font-semibold text-white">
              {index === 0 && category === "all" && summary.uniqueMembersCount > 1 && <Crown aria-hidden className="size-3" />}
              {summary.uniqueMembersCount}
            </span>
          </span>
          <span className="mt-2 line-clamp-2 text-footnote font-medium text-label [overflow-wrap:anywhere] group-hover:underline">
            {summary.title}
            <span className="sr-only">, {people(summary.uniqueMembersCount)}</span>
          </span>
          <span className="mt-1 flex min-h-5 items-center gap-1.5">
            <AvatarStack people={summary.members} max={3} size="size-5" ring="var(--bg)" />
            {myTitles.has(titleKey(summary.title)) && <span className="truncate text-caption text-accent-text">você também</span>}
          </span>
        </button>
        {pageId && <GameInfoLink gameId={pageId} title={summary.title} variant="glass" size="sm" className="absolute right-1.5 top-1.5" />}
      </li>
    );
  };

  return (
    <section aria-labelledby="goty-wall" className="space-y-4">
      <div className="px-1">
        <h2 id="goty-wall" className="font-display text-title3 text-label">
          Mural
        </h2>
        {fullWall.totalParticipants ? (
          <Counts
            className="mt-2"
            items={[
              { value: fullWall.totalParticipants, label: fullWall.totalParticipants === 1 ? "pessoa" : "pessoas" },
              { value: fullWall.totalPicks, label: fullWall.totalPicks === 1 ? "escolha" : "escolhas" },
            ]}
          />
        ) : (
          <p className="mt-0.5 text-subhead text-label-2">As escolhas dos seus clubes e de quem você segue aparecem aqui.</p>
        )}
      </div>

      {audienceFilter}

      {fullWall.totalPicks > 0 && (
        <ChipRow label="Categoria do mural" exclusive>
          <Chip role="radio" selected={category === "all"} onClick={() => setCategory("all")}>
            Todas
          </Chip>
          {state.personalCategories.map((item) => (
            <Chip key={item.id} role="radio" selected={category === item.id} onClick={() => setCategory(item.id)}>
              <Glyph slug={item.slug} />
              {item.name}
            </Chip>
          ))}
        </ChipRow>
      )}

      {wall.topGames.length === 0 ? (
        <div className="card flex flex-col items-start gap-3 p-4">
          <p className="text-subhead text-label-2">
            {fullWall.totalPicks ? "Ninguém escolheu nesta categoria ainda." : "Ninguém fez escolhas ainda."}
          </p>
          {onChoose && (
            <Button size="sm" variant="tinted" onClick={onChoose}>
              Fazer a sua
            </Button>
          )}
        </div>
      ) : (
        <div>
          <h3 className="list-title mb-2 px-1">Mais escolhidos</h3>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">{head.map(gameCard)}</ul>
          {rest.length > 0 && (
            <Disclosure
              summary={<span className="text-subhead font-medium text-accent-text">Ver mais {rest.length}</span>}
              triggerClassName="mt-2 min-h-11 px-1"
              chevronClassName="text-accent-text"
              contentClassName="pt-3"
            >
              <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">
                {rest.map((summary, index) => gameCard(summary, index + TOP_GAMES))}
              </ul>
            </Disclosure>
          )}
        </div>
      )}

      {fullWall.memberShowcases.length > 0 && (
        <ListSection title="Escolhas de cada pessoa">
          {fullWall.memberShowcases.map((showcase) => {
            const shared =
              showcase.user_id === userId
                ? 0
                : new Set(showcase.picks.map(({ pick }) => titleKey(pick.game_title)).filter((t) => myTitles.has(t))).size;
            const featured = showcase.mainGotyPick ?? showcase.picks[0]?.pick ?? null;
            return (
              <ListRow
                key={showcase.user_id}
                onClick={() => memberDialog.show({ item: showcase.user_id })}
                leading={<Avatar src={showcase.profile.avatar_url} crop={showcase.profile.avatar_crop} name={showcase.profile.name} className="size-9" />}
                title={
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate">{showcase.profile.name || "Membro"}</span>
                    {showcase.user_id === userId && <span className="shrink-0 text-footnote text-label-3">você</span>}
                  </span>
                }
                subtitle={showcase.mainGotyPick ? showcase.mainGotyPick.game_title : `${showcase.picksCount} de ${total} categorias`}
                trailing={
                  <>
                    <Counts align="center" items={[{ value: shared, label: "em comum" }]} />
                    {featured && <Poster thumb src={cover(featured)} title={featured.game_title} className="my-1.5 w-8" />}
                  </>
                }
              />
            );
          })}
        </ListSection>
      )}

      <GameSheet game={game} cover={cover} onClose={gameDialog.close} />
      <MemberSheet
        member={member}
        total={total}
        userId={userId}
        myTitles={myTitles}
        cover={cover}
        onClose={memberDialog.close}
      />
    </section>
  );
}

function GameSheet({
  game,
  cover,
  onClose,
}: {
  game: GotyCommunityGameSummary | null;
  cover: ReturnType<typeof coverIndex>;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<GotyCommunityGameSummary | null>(null);
  if (game && game !== shown) setShown(game);
  const current = game ?? shown;
  const pageId = gotyGamePageId(current?.game_id);
  return (
    <Sheet
      open={Boolean(game)}
      onOpenChange={(next) => !next && onClose()}
      title={current?.title || "Jogo"}
      description={current ? people(current.uniqueMembersCount) : undefined}
    >
      {current && (
        <div className="space-y-4 pb-2 pt-1">
          {pageId && (
            <Link href={gameHref(pageId)} className="card flex items-center gap-3 p-3 transition-colors hover:bg-fill-4">
              <Poster thumb src={cover(current)} title={current.title} className="w-12" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-headline text-label">{current.title}</span>
                <span className="block text-subhead font-medium text-accent-text">Abrir a página do jogo</span>
              </span>
            </Link>
          )}
          <ListSection>
            {current.picks.map((detail) => (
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
  );
}

function MemberSheet({
  member,
  total,
  userId,
  myTitles,
  cover,
  onClose,
}: {
  member: ReturnType<typeof computePersonalCommunityWall>["memberShowcases"][number] | null;
  total: number;
  userId: string;
  myTitles: Set<string>;
  cover: ReturnType<typeof coverIndex>;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<typeof member>(null);
  if (member && member !== shown) setShown(member);
  const current = member ?? shown;
  return (
    <Sheet
      open={Boolean(member)}
      onOpenChange={(next) => !next && onClose()}
      title={current ? `Seu GOTY de ${current.profile.name || "Membro"}` : "Seu GOTY"}
      description={current ? `${current.picksCount} de ${total} categorias` : undefined}
    >
      {current && (
        <div className="space-y-4 pb-2 pt-1">
          <div className="flex items-center gap-3">
            <PersonAvatar person={current.profile} decorative avatarClassName="size-10" />
            <PersonLink person={current.profile} className="text-headline text-label" />
          </div>
          <ListSection>
            {current.picks.map(({ category, pick }) => {
              const shared = current.user_id !== userId && myTitles.has(titleKey(pick.game_title));
              return (
                <ListRow
                  key={category.id}
                  leading={<Poster thumb src={cover(pick)} title={pick.game_title} gameId={gotyGamePageId(pick.game_id)} className="my-1.5 w-10" />}
                  title={pick.game_title}
                  subtitle={
                    <span className="inline-flex items-center gap-1">
                      <Glyph slug={category.slug} className="size-3.5" />
                      {category.name}
                    </span>
                  }
                  trailing={shared ? <span className="text-footnote text-accent-text">em comum</span> : undefined}
                />
              );
            })}
          </ListSection>
        </div>
      )}
    </Sheet>
  );
}
