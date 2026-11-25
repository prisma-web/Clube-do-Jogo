"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Crown, ExternalLink, Plus, RefreshCw, XCircle } from "lucide-react";
import {
  computeBolaoLeaderboard,
  computeBolaoProgress,
  type GotyCategory,
  type GotyFullState,
  type GotyLeaderboardEntry,
} from "@clube-do-jogo/domain";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { DateTimeField } from "@/components/ui/date-picker";
import { Disclosure } from "@/components/ui/disclosure";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { SearchField } from "@/components/ui/search-field";
import { Segmented } from "@/components/ui/segmented";
import { RowSelect } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useUrlDialog } from "@/hooks/use-url-state";
import { prefersReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import type { GotyEventPatch } from "./goty-screen";
import {
  formatGotyDeadline,
  GOTY_SECTIONS,
  gotyPhase,
  orderedCategories,
  sectionLabel,
  type GotyPhase,
} from "./use-goty";

const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

/** `YYYY-MM-DDTHH:mm` in local time, the value of a DateTimeField. */
function localInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type Verdict = "hit" | "miss" | null;

function verdict(category: GotyCategory, chosenId: string | null | undefined): Verdict {
  if (!category.winner_nominee_id || !chosenId) return null;
  return category.winner_nominee_id === chosenId ? "hit" : "miss";
}

function VerdictMark({ value }: { value: Verdict }) {
  if (!value) return null;
  const hit = value === "hit";
  const Icon = hit ? CheckCircle2 : XCircle;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-footnote font-semibold tone-text", hit ? "tone-positive" : "tone-negative")}>
      <Icon aria-hidden className="size-4" />
      {hit ? "Acertou" : "Errou"}
    </span>
  );
}

/** An empty slot: a dashed 3:4 frame the size of the cover it will hold. */
function EmptySlot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid aspect-[3/4] shrink-0 place-items-center rounded-[8px] border border-dashed border-[var(--label-4)] text-label-3",
        className,
      )}
    >
      <Plus className="size-4" />
    </span>
  );
}

/** The member's guesses as one map, plus the progress and the leaderboard, shared by the overview and the sheet. */
export function useBolao(state: GotyFullState, userId: string) {
  const myVotes = useMemo(() => state.bolaoVotes.filter((vote) => vote.user_id === userId), [state.bolaoVotes, userId]);
  const mine = useMemo(() => new Map(myVotes.map((vote) => [vote.category_id, vote.nominee_id])), [myVotes]);
  const progress = useMemo(() => computeBolaoProgress(state.categories, myVotes), [state.categories, myVotes]);
  const ordered = useMemo(() => orderedCategories(state.categories), [state.categories]);
  return { mine, progress, ordered };
}

/** The next category without a guess after `from` (wrapping), or null. */
function nextPending(ordered: readonly GotyCategory[], mine: Map<string, string>, from: number) {
  for (let step = 1; step <= ordered.length; step += 1) {
    const category = ordered[(from + step) % ordered.length];
    if (!mine.has(category.id)) return category;
  }
  return null;
}

/**
 * The Bolão at a glance: the member's progress (continue, confirm), the categories by section with the guess
 * of each, and the club's ranking. A category opens the guess sheet; after the results the ranking comes first.
 */
export function GotyBolao({
  state,
  userId,
  isAdmin,
  onOpenCategory,
  onSetConfirmation,
  onUpdateEvent,
  onSetWinner,
  onSyncCovers,
}: {
  state: GotyFullState;
  userId: string;
  isAdmin: boolean;
  onOpenCategory: (slug: string) => void;
  onSetConfirmation: (confirm: boolean) => Promise<boolean>;
  onUpdateEvent: (patch: GotyEventPatch) => void;
  onSetWinner: (categoryId: string, nomineeId: string | null) => void;
  onSyncCovers?: () => Promise<void>;
}) {
  const { mine, progress, ordered } = useBolao(state, userId);
  const phase = gotyPhase(state.event);
  const announced = state.categories.filter((category) => category.winner_nominee_id).length;
  const confirmedAt = state.bolaoSubmissions.find((item) => item.user_id === userId)?.confirmed_at ?? null;
  const leaderboard = useMemo(
    () => computeBolaoLeaderboard(state.categories, state.bolaoVotes, state.bolaoSubmissions, state.profiles),
    [state.bolaoSubmissions, state.bolaoVotes, state.categories, state.profiles],
  );
  const me = leaderboard.find((entry) => entry.user_id === userId) ?? null;
  const inspect = useUrlDialog("palpites");
  const inspected = inspect.open ? leaderboard.find((entry) => entry.user_id === inspect.getParam("item")) ?? null : null;

  const ranking = (
    <Ranking
      leaderboard={leaderboard}
      announced={announced}
      total={state.categories.length}
      userId={userId}
      onInspect={(entry) => inspect.show({ item: entry.user_id })}
    />
  );

  return (
    <div className="space-y-6">
      <Progress
        phase={phase}
        progress={progress}
        confirmedAt={confirmedAt}
        me={me}
        announced={announced}
        onContinue={() => {
          const target = nextPending(ordered, mine, -1) ?? ordered[0];
          if (target) onOpenCategory(target.slug);
        }}
        onSetConfirmation={onSetConfirmation}
      />

      {phase === "results" && ranking}

      {GOTY_SECTIONS.map((section) => {
        const categories = ordered.filter((category) => category.section === section.id);
        if (!categories.length) return null;
        const answered = categories.filter((category) => mine.has(category.id)).length;
        return (
          <ListSection
            key={section.id}
            className="goty-categories"
            title={section.label}
            action={
              <span className="tabular text-footnote text-label-3">
                {answered}/{categories.length}
              </span>
            }
          >
            {categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                chosenId={mine.get(category.id) ?? null}
                onOpen={() => onOpenCategory(category.slug)}
              />
            ))}
          </ListSection>
        );
      })}

      {phase !== "results" && ranking}

      {state.event.source_url && (
        <p className="px-4 text-footnote text-label-3">
          Indicados e categorias oficiais do{" "}
          <a
            href={state.event.source_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 font-medium text-accent-text hover:underline"
          >
            The Game Awards
            <ExternalLink aria-hidden className="size-3" />
          </a>
          .
        </p>
      )}

      {isAdmin && (
        <Apuracao
          state={state}
          announced={announced}
          onUpdateEvent={onUpdateEvent}
          onSetWinner={onSetWinner}
          onSyncCovers={onSyncCovers}
        />
      )}

      <InspectSheet entry={inspected} state={state} onClose={inspect.close} />
    </div>
  );
}

function Progress({
  phase,
  progress,
  confirmedAt,
  me,
  announced,
  onContinue,
  onSetConfirmation,
}: {
  phase: GotyPhase;
  progress: ReturnType<typeof computeBolaoProgress>;
  confirmedAt: string | null;
  me: GotyLeaderboardEntry | null;
  announced: number;
  onContinue: () => void;
  onSetConfirmation: (confirm: boolean) => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = phase === "open";
  const missing = progress.missingCategoryIds.length;
  const scored = announced > 0 && me;
  const line = scored
    ? `${me.rank}º lugar · ${me.accuracyPercent}% de acerto${me.hitGoty ? " · acertou o Jogo do Ano" : ""}`
    : confirmedAt
      ? `Confirmado em ${formatGotyDeadline(confirmedAt)}`
      : open
        ? progress.answered === 0
          ? "Um palpite por categoria. Cada um fica salvo na hora."
          : missing
            ? `${missing === 1 ? "Falta 1 categoria" : `Faltam ${missing} categorias`}`
            : "Todas as categorias têm palpite"
        : phase === "upcoming"
          ? "Os palpites ainda não abriram"
          : announced
            ? "Você não deu palpites"
            : "Aguardando os vencedores";
  return (
    <section aria-label="Seu progresso no Bolão" className="card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-headline text-label">
          {scored ? (
            <>
              <span className="tabular">{me.correctCount}</span> {me.correctCount === 1 ? "acerto" : "acertos"}
              <span className="font-normal text-label-2">
                {" "}
                em {announced} {announced === 1 ? "apurada" : "apuradas"}
              </span>
            </>
          ) : (
            <>
              <span className="tabular">
                {progress.answered} de {progress.total}
              </span>{" "}
              palpites
            </>
          )}
        </p>
        {confirmedAt && !scored && (
          <span className="tone-positive tone-text inline-flex items-center gap-1 text-footnote font-semibold">
            <Check aria-hidden className="size-4" />
            Confirmado
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={scored ? "Acertos" : "Palpites dados"}
        aria-valuemin={0}
        aria-valuemax={scored ? announced : progress.total}
        aria-valuenow={scored ? me.correctCount : progress.answered}
        className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-fill-3"
      >
        <div
          className={cn("h-full rounded-full transition-[width] duration-500", scored ? "bg-[var(--green)]" : "bg-accent")}
          style={{ width: `${scored ? Math.round((me.correctCount / announced) * 100) : progress.percent}%` }}
        />
      </div>
      <p className="mt-2 text-subhead text-label-2">{line}</p>
      {open && (
        <div className="mt-4 flex items-center gap-2">
          {missing > 0 && !confirmedAt && (
            <Button onClick={onContinue} className="flex-1">
              {progress.answered === 0 ? "Começar" : "Continuar"}
              <ChevronRight aria-hidden />
            </Button>
          )}
          {confirmedAt ? (
            <Button
              variant="gray"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await onSetConfirmation(false).finally(() => setBusy(false));
              }}
            >
              Reabrir para ajustes
            </Button>
          ) : (
            progress.answered > 0 && (
              <Button
                variant={missing ? "gray" : "filled"}
                onClick={() => (missing ? setConfirming(true) : void onSetConfirmation(true))}
                className={missing ? undefined : "flex-1"}
              >
                {missing ? "Confirmar" : "Confirmar palpites"}
              </Button>
            )
          )}
        </div>
      )}
      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        title="Confirmar com categorias em branco?"
        message={`${missing === 1 ? "Falta 1 categoria" : `Faltam ${missing} categorias`}. Confirmar avisa o clube que você terminou; dá para reabrir até o prazo.`}
        confirmLabel="Confirmar"
        onConfirm={() => onSetConfirmation(true)}
      />
    </section>
  );
}

function CategoryRow({
  category,
  chosenId,
  onOpen,
}: {
  category: GotyCategory;
  chosenId: string | null;
  onOpen: () => void;
}) {
  const chosen = category.nominees.find((nominee) => nominee.id === chosenId) ?? null;
  const winner = category.nominees.find((nominee) => nominee.id === category.winner_nominee_id) ?? null;
  return (
    <ListRow
      onClick={onOpen}
      chevron
      leading={
        <span aria-hidden className="contents">
          {chosen ? (
            <NomineeArt title={chosen.title} imageUrl={chosen.image_url} kind={chosen.nominee_kind} compact className="my-1.5 w-10" />
          ) : (
            <EmptySlot className="my-1.5 w-10" />
          )}
        </span>
      }
      title={category.name_pt}
      subtitle={
        <>
          <span className={chosen ? "text-label-2" : "text-label-3"}>{chosen ? chosen.title : "Sem palpite"}</span>
          {winner && winner.id !== chosen?.id && <span className="text-label-3"> · Vencedor: {winner.title}</span>}
        </>
      }
      trailing={<VerdictMark value={verdict(category, chosenId)} />}
    />
  );
}

/**
 * One category at a time, in a sheet (`?modal=palpite&item=<slug>`; moving between categories replaces the
 * entry, so Back closes the sheet). The nominees as covers in three columns, so a category fits a 360 px phone
 * without scrolling. Answering a category for the first time moves on to the next one without a guess.
 */
export function GotyGuessSheet({
  state,
  userId,
  onSelectVote,
}: {
  state: GotyFullState;
  userId: string;
  onSelectVote: (categoryId: string, nomineeId: string) => void;
}) {
  const dialog = useUrlDialog("palpite");
  const { mine, progress, ordered } = useBolao(state, userId);
  const phase = gotyPhase(state.event);
  const open = phase === "open";
  const slug = dialog.open ? dialog.getParam("item") : null;
  const index = Math.max(0, ordered.findIndex((category) => category.slug === slug));
  const category = ordered[index] ?? null;
  const advance = useRef<number | null>(null);
  const cancelAdvance = () => {
    if (advance.current) window.clearTimeout(advance.current);
    advance.current = null;
  };
  useEffect(
    () => () => {
      if (advance.current) window.clearTimeout(advance.current);
    },
    [],
  );
  // Remember the category so the sheet keeps its content while it slides away.
  const [shown, setShown] = useState<GotyCategory | null>(null);
  if (category && dialog.open && category !== shown) setShown(category);
  const current = dialog.open ? category : shown;
  if (!current) return null;

  const go = (target: GotyCategory | undefined) => {
    cancelAdvance();
    if (target) dialog.setParam("item", target.slug);
  };
  const chosenId = mine.get(current.id) ?? null;
  const result = verdict(current, chosenId);
  const winner = current.nominees.find((nominee) => nominee.id === current.winner_nominee_id) ?? null;
  const last = index === ordered.length - 1;

  function choose(nomineeId: string) {
    const first = !mine.has(current!.id);
    onSelectVote(current!.id, nomineeId);
    if (!first) return;
    const after = new Map(mine).set(current!.id, nomineeId);
    const target = nextPending(ordered, after, index);
    if (!target) return;
    cancelAdvance();
    advance.current = window.setTimeout(() => go(target), prefersReducedMotion() ? 250 : 450);
  }

  return (
    <Sheet
      open={dialog.open}
      onOpenChange={(next) => {
        if (!next) {
          cancelAdvance();
          dialog.close();
        }
      }}
      title={current.name_pt}
      description={`${index + 1} de ${ordered.length} · ${sectionLabel(current.section)}`}
    >
      <div className="pt-1">
        {current.description && <p className="text-subhead text-label-2">{current.description}</p>}
        <p className="mt-1 text-footnote text-label-3" lang="en">
          {current.name}
        </p>
        {(winner || phase === "closed") && (
          <p className="mt-3 flex min-h-6 flex-wrap items-center gap-x-2 text-subhead text-label">
            {winner ? (
              <>
                <Crown aria-hidden className="rating-star size-4 fill-current" />
                <span className="min-w-0">Vencedor: {winner.title}</span>
                <VerdictMark value={result} />
              </>
            ) : (
              <span className="text-label-2">Palpites encerrados. O vencedor aparece aqui depois da cerimônia.</span>
            )}
          </p>
        )}

        <ul
          role="radiogroup"
          aria-label={current.name_pt}
          className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-4 sm:gap-x-3"
        >
          {current.nominees.map((nominee) => {
            const chosen = nominee.id === chosenId;
            const isWinner = nominee.id === current.winner_nominee_id;
            return (
              <li key={nominee.id} className="min-w-0">
                <button
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  disabled={!open}
                  onClick={() => choose(nominee.id)}
                  className={cn(
                    "group block w-full min-w-0 whitespace-normal text-left outline-none transition-opacity disabled:cursor-default",
                    winner && !isWinner && !chosen && "opacity-50",
                  )}
                >
                  <span
                    className={cn(
                      "relative block rounded-[calc(var(--r-card)-4px)] outline outline-2 outline-offset-2 transition-[outline-color] duration-150",
                      chosen ? "outline-[var(--accent)]" : "outline-transparent group-focus-visible:outline-[var(--accent)]",
                    )}
                  >
                    <NomineeArt
                      title={nominee.title}
                      subtitle={nominee.subtitle}
                      imageUrl={nominee.image_url}
                      kind={nominee.nominee_kind}
                    />
                    {chosen && (
                      <span aria-hidden className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-accent-solid text-accent-fg">
                        <Check className="size-4" strokeWidth={3} />
                      </span>
                    )}
                    {isWinner && (
                      <span className="absolute inset-x-1.5 bottom-1.5 inline-flex items-center justify-center gap-1 rounded-button bg-black/65 px-2 py-0.5 text-caption font-semibold text-white">
                        <Crown aria-hidden className="size-3.5" />
                        Vencedor
                      </span>
                    )}
                  </span>
                  <span className={cn("mt-2 line-clamp-2 text-footnote text-label [overflow-wrap:anywhere]", chosen && "font-semibold")}>
                    {nominee.title}
                  </span>
                  {nominee.subtitle && <span className="mt-0.5 line-clamp-1 text-caption text-label-3">{nominee.subtitle}</span>}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="sticky bottom-0 -mx-4 mt-5 flex items-center gap-2 bg-bg px-4 pb-1 pt-3 hairline-t">
          <Button
            variant="gray"
            aria-label="Categoria anterior"
            disabled={index === 0}
            onClick={() => go(ordered[index - 1])}
            className="w-11 px-0"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="tabular min-w-0 flex-1 text-center text-footnote text-label-2">
            {progress.answered} de {progress.total} palpites
          </span>
          {last ? (
            <Button onClick={() => dialog.close()} className="px-5">
              Concluir
            </Button>
          ) : (
            <Button
              variant={chosenId || !open ? "filled" : "gray"}
              onClick={() => go(ordered[index + 1])}
              className="px-4"
            >
              {chosenId || !open ? "Próxima" : "Pular"}
              <ChevronRight aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function Ranking({
  leaderboard,
  announced,
  total,
  userId,
  onInspect,
}: {
  leaderboard: GotyLeaderboardEntry[];
  announced: number;
  total: number;
  userId: string;
  onInspect: (entry: GotyLeaderboardEntry) => void;
}) {
  const scored = announced > 0;
  const head = leaderboard.slice(0, 5);
  const rest = leaderboard.slice(5);
  const row = (entry: GotyLeaderboardEntry) => (
    <ListRow
      key={entry.user_id}
      onClick={() => onInspect(entry)}
      leading={
        <span className="flex items-center gap-3">
          {scored && <Placement value={entry.rank} />}
          <Avatar src={entry.profile.avatar_url} crop={entry.profile.avatar_crop} name={entry.profile.name} className="size-9" />
        </span>
      }
      title={
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{entry.profile.name || "Membro"}</span>
          {entry.user_id === userId && <span className="shrink-0 text-footnote text-label-3">você</span>}
        </span>
      }
      subtitle={`${entry.votedCount} de ${total} palpites${entry.confirmedAt ? " · confirmado" : ""}${scored && entry.hitGoty ? " · acertou o Jogo do Ano" : ""}`}
      trailing={
        scored ? (
          <span className="tabular text-right">
            <span className="block text-headline text-label">{entry.correctCount}</span>
            <span className="block text-caption text-label-3">{entry.correctCount === 1 ? "acerto" : "acertos"}</span>
          </span>
        ) : undefined
      }
    />
  );
  if (!leaderboard.length)
    return (
      <ListSection title={scored ? "Ranking do clube" : "Quem está palpitando"}>
        <li className="px-4 py-3 text-subhead text-label-2">Ninguém deu palpites ainda.</li>
      </ListSection>
    );
  return (
    <div>
      <ListSection
        title={scored ? "Ranking do clube" : "Quem está palpitando"}
        action={scored ? <span className="tabular text-footnote text-label-3">{announced}/{total} apuradas</span> : undefined}
        footer={
          rest.length
            ? undefined
            : scored
              ? "Toque em alguém para ver os palpites."
              : "A pontuação começa quando os vencedores forem registrados. Toque em alguém para ver os palpites."
        }
      >
        {head.map(row)}
      </ListSection>
      {rest.length > 0 && (
        <Disclosure
          summary={<span className="text-subhead font-medium text-accent-text">Ver mais {rest.length}</span>}
          triggerClassName="min-h-11 px-4"
          chevronClassName="text-accent-text"
          contentClassName="pt-1"
        >
          <ListSection>{rest.map(row)}</ListSection>
        </Disclosure>
      )}
    </div>
  );
}

/** Position with a discreet medal for the first three (as in the club's voting ranking). */
function Placement({ value }: { value: number }) {
  return (
    <span
      aria-label={`${value}º lugar`}
      className={cn(
        "tabular grid size-7 shrink-0 place-items-center rounded-full text-footnote",
        value === 1 && "bg-[color-mix(in_srgb,var(--yellow)_34%,transparent)] font-semibold text-label",
        value === 2 && "bg-fill font-semibold text-label",
        value === 3 && "bg-[color-mix(in_srgb,var(--orange)_30%,transparent)] font-semibold text-label",
        value > 3 && "text-label-2",
      )}
    >
      {value}
    </span>
  );
}

function InspectSheet({
  entry,
  state,
  onClose,
}: {
  entry: GotyLeaderboardEntry | null;
  state: GotyFullState;
  onClose: () => void;
}) {
  const [shown, setShown] = useState<GotyLeaderboardEntry | null>(null);
  if (entry && entry !== shown) setShown(entry);
  const person = entry ?? shown;
  const picks = useMemo(
    () =>
      new Map(
        state.bolaoVotes.filter((vote) => vote.user_id === person?.user_id).map((vote) => [vote.category_id, vote.nominee_id]),
      ),
    [person, state.bolaoVotes],
  );
  const ordered = useMemo(() => orderedCategories(state.categories), [state.categories]);
  const name = person?.profile.name || "Membro";
  return (
    <Sheet
      open={Boolean(entry)}
      onOpenChange={(next) => !next && onClose()}
      title={`Palpites de ${name}`}
      description={
        person
          ? `${person.votedCount} de ${state.categories.length} palpites${person.announcedCount ? ` · ${person.correctCount} ${person.correctCount === 1 ? "acerto" : "acertos"}` : ""}`
          : undefined
      }
    >
      {person && (
        <div className="space-y-4 pb-2 pt-1">
          <div className="flex items-center gap-3">
            <PersonAvatar person={person.profile} decorative avatarClassName="size-10" />
            <PersonLink person={person.profile} className="text-headline text-label" />
          </div>
          <ListSection className="goty-categories">
            {ordered.map((category) => {
              const pick = category.nominees.find((n) => n.id === picks.get(category.id)) ?? null;
              const winner = category.nominees.find((n) => n.id === category.winner_nominee_id) ?? null;
              return (
                <ListRow
                  key={category.id}
                  leading={
                    pick ? (
                      <NomineeArt title={pick.title} imageUrl={pick.image_url} kind={pick.nominee_kind} compact className="my-1.5 w-9" />
                    ) : (
                      <EmptySlot className="my-1.5 w-9" />
                    )
                  }
                  title={<span className="text-subhead text-label-2">{category.name_pt}</span>}
                  subtitle={
                    <>
                      <span className={pick ? "text-label" : "text-label-3"}>{pick ? pick.title : "Sem palpite"}</span>
                      {winner && winner.id !== pick?.id && <span className="text-label-3"> · Vencedor: {winner.title}</span>}
                    </>
                  }
                  trailing={<VerdictMark value={verdict(category, pick?.id)} />}
                />
              );
            })}
          </ListSection>
        </div>
      )}
    </Sheet>
  );
}

/** Administrators: the Bolão's state and deadline, Seu GOTY open or closed, covers and the official winners. */
function Apuracao({
  state,
  announced,
  onUpdateEvent,
  onSetWinner,
  onSyncCovers,
}: {
  state: GotyFullState;
  announced: number;
  onUpdateEvent: (patch: GotyEventPatch) => void;
  onSetWinner: (categoryId: string, nomineeId: string | null) => void;
  onSyncCovers?: () => Promise<void>;
}) {
  const [deadline, setDeadline] = useState(() => localInput(state.event.voting_closes_at));
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);
  const saved = localInput(state.event.voting_closes_at);
  const needle = fold(search.trim());
  const categories = orderedCategories(state.categories).filter(
    (c) => !needle || [c.name, c.name_pt, ...c.nominees.map((n) => n.title)].some((text) => fold(text).includes(needle)),
  );
  return (
    <Disclosure
      className="card"
      summary={
        <span className="min-w-0">
          <span className="block text-body text-label">Apuração</span>
          <span className="block text-subhead text-label-2">Administradores do clube</span>
        </span>
      }
      meta={<span className="tabular text-subhead text-label-2">{announced}/{state.categories.length}</span>}
      triggerClassName="min-h-[3.25rem] px-4 py-2.5"
      contentClassName="space-y-6 px-4 pb-4 pt-2"
    >
      <section className="space-y-2">
        <h3 className="text-footnote font-medium uppercase tracking-wide text-label-2">Bolão</h3>
        <Segmented
          label="Estado do Bolão"
          value={state.event.status}
          onChange={(status) => onUpdateEvent({ status })}
          className="flex w-full"
          options={[
            { value: "open", label: "Aberto" },
            { value: "locked", label: "Encerrado" },
            { value: "results_published", label: "Apurado" },
          ]}
        />
        <p className="text-footnote text-label-3">
          Aberto aceita palpites até o prazo. Encerrado trava os palpites. Apurado mostra os resultados como finais.
        </p>
      </section>

      <section className="space-y-3">
        <DateTimeField label="Prazo dos palpites" value={deadline} onChange={setDeadline} />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!deadline || deadline === saved}
            onClick={() => onUpdateEvent({ votingClosesAt: new Date(deadline).toISOString() })}
          >
            Salvar prazo
          </Button>
          {state.event.voting_closes_at && (
            <Button
              size="sm"
              variant="plain"
              onClick={() => {
                setDeadline("");
                onUpdateEvent({ votingClosesAt: null });
              }}
            >
              Sem prazo
            </Button>
          )}
        </div>
      </section>

      <ListSection footer="Independente do Bolão: as escolhas pessoais podem continuar abertas depois da cerimônia.">
        <ListRow
          title="Seu GOTY aceita escolhas"
          trailing={
            <Switch
              label="Seu GOTY aceita escolhas"
              checked={state.event.personal_voting_open}
              onCheckedChange={(personalVotingOpen) => onUpdateEvent({ personalVotingOpen })}
            />
          }
        />
      </ListSection>

      {onSyncCovers && (
        <Button
          variant="gray"
          size="sm"
          loading={syncing}
          onClick={async () => {
            setSyncing(true);
            await onSyncCovers().finally(() => setSyncing(false));
          }}
        >
          <RefreshCw aria-hidden />
          Buscar capas no catálogo
        </Button>
      )}

      <section className="space-y-2">
        <h3 className="text-footnote font-medium uppercase tracking-wide text-label-2">Vencedores oficiais</h3>
        <SearchField value={search} onValueChange={setSearch} label="Buscar categoria" placeholder="Categoria" />
        <ListSection>
          {categories.map((category) => {
            const winner = category.nominees.find((n) => n.id === category.winner_nominee_id) ?? null;
            return (
              <ListRow
                key={category.id}
                leading={
                  winner ? (
                    <Poster thumb src={winner.image_url} title={winner.title} className="my-1.5 w-9" />
                  ) : (
                    <EmptySlot className="my-1.5 w-9" />
                  )
                }
                title={category.name_pt}
                trailing={
                  <RowSelect
                    label={`Vencedor de ${category.name_pt}`}
                    placeholder="Definir"
                    value={category.winner_nominee_id || ""}
                    onValueChange={(value) => onSetWinner(category.id, value || null)}
                    options={[
                      { value: "", label: "Não definido" },
                      ...category.nominees.map((nominee) => ({ value: nominee.id, label: nominee.title })),
                    ]}
                  />
                }
              />
            );
          })}
        </ListSection>
      </section>
    </Disclosure>
  );
}
