"use client";

import { useMemo, useState } from "react";
import { Check, CheckCircle2, Crown, Lock, RefreshCw, Unlock, XCircle } from "lucide-react";
import {
  computeBolaoLeaderboard,
  computeBolaoProgress,
  isBolaoVotingOpen,
  type GotyCategory,
  type GotyCategorySection,
  type GotyFullState,
  type GotyLeaderboardEntry,
} from "@clube-do-jogo/domain";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { DateTimeField } from "@/components/ui/date-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { SearchField } from "@/components/ui/search-field";
import { Segmented } from "@/components/ui/segmented";
import { RowSelect } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useTabParam } from "@/components/ui/use-tab-param";
import { cn } from "@/lib/utils";
import { NomineeArt } from "./goty-art";
import type { GotyEventPatch } from "./goty-screen";
import { formatGotyDeadline } from "./use-goty";

const VIEWS = ["palpites", "ranking", "apuracao"] as const;
type View = (typeof VIEWS)[number];
type Filter = "all" | "pending" | "answered" | GotyCategorySection;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "Todas" },
  { id: "pending", label: "Pendentes" },
  { id: "answered", label: "Respondidas" },
  { id: "main", label: "Principais" },
  { id: "craft", label: "Arte e técnica" },
  { id: "genre", label: "Gêneros" },
  { id: "community_esports", label: "Comunidade e esports" },
];

const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

/** `YYYY-MM-DDTHH:mm` in local time, the value of a DateTimeField. */
function localInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function GotyBolao({
  state,
  userId,
  isAdmin,
  onSelectVote,
  onSetConfirmation,
  onUpdateEvent,
  onSetWinner,
  onSyncCovers,
}: {
  state: GotyFullState;
  userId: string;
  isAdmin: boolean;
  onSelectVote: (categoryId: string, nomineeId: string) => void;
  onSetConfirmation: (confirm: boolean) => Promise<boolean>;
  onUpdateEvent: (patch: GotyEventPatch) => void;
  onSetWinner: (categoryId: string, nomineeId: string | null) => void;
  onSyncCovers?: () => Promise<void>;
}) {
  const [rawView, setView] = useTabParam<View>("vista", VIEWS, "palpites");
  const view = rawView === "apuracao" && !isAdmin ? "palpites" : rawView;
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [inspected, setInspected] = useState<GotyLeaderboardEntry | null>(null);

  const total = state.categories.length;
  const open = isBolaoVotingOpen(state.event);
  const myVotes = useMemo(() => state.bolaoVotes.filter((vote) => vote.user_id === userId), [state.bolaoVotes, userId]);
  const mine = useMemo(() => new Map(myVotes.map((vote) => [vote.category_id, vote.nominee_id])), [myVotes]);
  const confirmedAt = state.bolaoSubmissions.find((item) => item.user_id === userId)?.confirmed_at ?? null;
  const progress = useMemo(() => computeBolaoProgress(state.categories, myVotes), [state.categories, myVotes]);
  const announced = state.categories.filter((category) => category.winner_nominee_id).length;
  const leaderboard = useMemo(
    () => computeBolaoLeaderboard(state.categories, state.bolaoVotes, state.bolaoSubmissions, state.profiles),
    [state.bolaoSubmissions, state.bolaoVotes, state.categories, state.profiles],
  );
  const me = leaderboard.find((entry) => entry.user_id === userId) ?? null;

  const shown = useMemo(() => {
    const needle = fold(search.trim());
    return state.categories.filter((category) => {
      const answered = mine.has(category.id);
      if (filter === "pending" && answered) return false;
      if (filter === "answered" && !answered) return false;
      if (filter !== "all" && filter !== "pending" && filter !== "answered" && category.section !== filter) return false;
      if (!needle) return true;
      return [category.name, category.name_pt, ...category.nominees.flatMap((n) => [n.title, n.subtitle || ""])].some((text) =>
        fold(text).includes(needle),
      );
    });
  }, [filter, mine, search, state.categories]);

  function filterCount(id: Filter) {
    if (id === "all") return total;
    if (id === "pending") return progress.missingCategoryIds.length;
    if (id === "answered") return progress.answered;
    return state.categories.filter((category) => category.section === id).length;
  }

  function jumpTo(categoryId: string) {
    setReviewOpen(false);
    setView("palpites");
    setFilter("all");
    setSearch("");
    window.setTimeout(() => {
      const target = document.getElementById(`goty-${categoryId}`);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }, 350);
  }

  const status =
    state.event.status === "results_published"
      ? "Resultados publicados"
      : open
        ? state.event.voting_closes_at
          ? `Palpites abertos até ${formatGotyDeadline(state.event.voting_closes_at)}`
          : "Palpites abertos"
        : "Palpites encerrados";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Bolão"
          size="sm"
          value={view}
          onChange={setView}
          className="flex w-full sm:w-auto"
          options={[
            { value: "palpites", label: "Palpites" },
            { value: "ranking", label: "Ranking" },
            ...(isAdmin ? [{ value: "apuracao" as const, label: "Apuração" }] : []),
          ]}
        />
        <p className="flex items-center gap-1.5 text-footnote text-label-2">
          {open ? <Unlock aria-hidden className="size-4 shrink-0" /> : <Lock aria-hidden className="size-4 shrink-0" />}
          {status}
        </p>
      </div>

      {view === "palpites" && (
        <>
          {/* Sticky below the phone's top bar: progress and the way to review/confirm stay at hand. */}
          <section
            aria-label="Seu progresso no Bolão"
            className="card sticky top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] z-30 flex items-center gap-3 px-4 py-3 shadow-[var(--glass-shadow)] min-[900px]:top-4"
          >
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 text-subhead text-label">
                <strong className="tabular font-semibold">
                  {progress.answered} de {progress.total}
                </strong>
                <span className="text-label-2">palpites</span>
                {confirmedAt && <span className="tone-positive tone-text text-footnote font-semibold">Confirmado</span>}
                {announced > 0 && me && (
                  <span className="tabular text-footnote text-label-2">
                    · {me.correctCount} {me.correctCount === 1 ? "acerto" : "acertos"}
                  </span>
                )}
              </p>
              <div
                role="progressbar"
                aria-label="Palpites preenchidos"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.answered}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill-3"
              >
                <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${progress.percent}%` }} />
              </div>
            </div>
            <Button size="sm" variant={open && !confirmedAt ? "filled" : "gray"} onClick={() => setReviewOpen(true)} className="shrink-0">
              {open && !confirmedAt ? "Revisar" : "Ver"}
            </Button>
          </section>

          <div className="space-y-2">
            <SearchField value={search} onValueChange={setSearch} label="Buscar categoria ou indicado" placeholder="Categoria ou indicado" />
            <ChipRow label="Categorias" exclusive>
              {FILTERS.map((option) => (
                <Chip key={option.id} role="radio" selected={filter === option.id} onClick={() => setFilter(option.id)}>
                  {option.label}
                  <span className="tabular opacity-70">{filterCount(option.id)}</span>
                </Chip>
              ))}
            </ChipRow>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              compact
              title="Nenhuma categoria neste filtro"
              action={
                <Button
                  variant="tinted"
                  size="sm"
                  onClick={() => {
                    setFilter("all");
                    setSearch("");
                  }}
                >
                  Ver todas
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {shown.map((category) => (
                <CategoryCard
                  key={category.id}
                  category={category}
                  selected={mine.get(category.id) ?? null}
                  open={open}
                  confirmed={Boolean(confirmedAt)}
                  onSelect={(nomineeId) => onSelectVote(category.id, nomineeId)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {view === "ranking" && (
        <Leaderboard
          leaderboard={leaderboard}
          me={me}
          announced={announced}
          total={total}
          userId={userId}
          onInspect={setInspected}
        />
      )}

      {view === "apuracao" && isAdmin && (
        <Apuracao state={state} announced={announced} onUpdateEvent={onUpdateEvent} onSetWinner={onSetWinner} onSyncCovers={onSyncCovers} />
      )}

      <ReviewSheet
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        state={state}
        mine={mine}
        progress={progress}
        votingOpen={open}
        confirmedAt={confirmedAt}
        onConfirm={onSetConfirmation}
        onJump={jumpTo}
      />
      <InspectSheet entry={inspected} state={state} total={total} onClose={() => setInspected(null)} />
    </div>
  );
}

function verdict(category: GotyCategory, chosenId: string | null | undefined) {
  if (!category.winner_nominee_id || !chosenId) return null;
  return category.winner_nominee_id === chosenId ? "hit" : "miss";
}

function VerdictMark({ value }: { value: "hit" | "miss" | null }) {
  if (value === "hit")
    return (
      <span className="tone-positive tone-text inline-flex shrink-0 items-center gap-1 text-footnote font-semibold">
        <CheckCircle2 aria-hidden className="size-4" />
        Acertou
      </span>
    );
  if (value === "miss")
    return (
      <span className="tone-negative tone-text inline-flex shrink-0 items-center gap-1 text-footnote font-semibold">
        <XCircle aria-hidden className="size-4" />
        Errou
      </span>
    );
  return null;
}

function CategoryCard({
  category,
  selected,
  open,
  confirmed,
  onSelect,
}: {
  category: GotyCategory;
  selected: string | null;
  open: boolean;
  confirmed: boolean;
  onSelect: (nomineeId: string) => void;
}) {
  const main = category.slug === "game-of-the-year";
  const result = verdict(category, selected);
  return (
    <section id={`goty-${category.id}`} aria-labelledby={`goty-${category.id}-title`} className="card scroll-mt-32 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-footnote text-label-3">
            {main ? "Categoria principal" : `Categoria ${category.display_order}`} · {category.name}
          </p>
          <h3 id={`goty-${category.id}-title`} className="font-display mt-0.5 text-title3 text-label">
            {category.name_pt}
          </h3>
          {category.description && <p className="mt-1 max-w-2xl text-subhead text-label-2">{category.description}</p>}
        </div>
        {result ? (
          <VerdictMark value={result} />
        ) : selected ? (
          <span className="tone-positive tone-text inline-flex shrink-0 items-center gap-1 text-footnote font-semibold">
            <Check aria-hidden className="size-4" />
            {confirmed ? "Confirmado" : "Salvo"}
          </span>
        ) : (
          <span className="shrink-0 text-footnote text-label-3">Pendente</span>
        )}
      </div>
      <ul
        role="radiogroup"
        aria-labelledby={`goty-${category.id}-title`}
        className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 min-[480px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]"
      >
        {category.nominees.map((nominee) => {
          const chosen = nominee.id === selected;
          const winner = nominee.id === category.winner_nominee_id;
          return (
            <li key={nominee.id} className="min-w-0">
              <button
                type="button"
                role="radio"
                aria-checked={chosen}
                disabled={!open}
                onClick={() => onSelect(nominee.id)}
                className="group block w-full min-w-0 rounded-[calc(var(--r-card)-2px)] text-left outline-none disabled:cursor-default"
              >
                <span
                  className={cn(
                    "relative block rounded-[calc(var(--r-card)-4px)] transition-shadow",
                    chosen && "shadow-[0_0_0_3px_var(--accent)]",
                    "group-focus-visible:shadow-[0_0_0_3px_var(--accent)]",
                  )}
                >
                  <NomineeArt title={nominee.title} subtitle={nominee.subtitle} imageUrl={nominee.image_url} kind={nominee.nominee_kind} />
                  {chosen && (
                    <span aria-hidden className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-accent-solid text-accent-fg">
                      <Check className="size-4" strokeWidth={3} />
                    </span>
                  )}
                  {winner && (
                    <span className="absolute inset-x-1.5 bottom-1.5 inline-flex items-center justify-center gap-1 rounded-button bg-black/65 px-2 py-1 text-caption font-semibold text-white">
                      <Crown aria-hidden className="size-3.5" />
                      Vencedor
                    </span>
                  )}
                </span>
                <span className={cn("mt-2 line-clamp-2 text-subhead [overflow-wrap:anywhere]", chosen ? "font-semibold text-label" : "text-label")}>
                  {nominee.title}
                </span>
                {nominee.subtitle && <span className="line-clamp-1 text-footnote text-label-3">{nominee.subtitle}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Leaderboard({
  leaderboard,
  me,
  announced,
  total,
  userId,
  onInspect,
}: {
  leaderboard: GotyLeaderboardEntry[];
  me: GotyLeaderboardEntry | null;
  announced: number;
  total: number;
  userId: string;
  onInspect: (entry: GotyLeaderboardEntry) => void;
}) {
  return (
    <div className="space-y-5">
      <section aria-label="Seu desempenho" className="card p-4">
        <p className="text-headline text-label">
          {announced === 0
            ? "Aguardando os vencedores"
            : me
              ? `${me.correctCount} ${me.correctCount === 1 ? "acerto" : "acertos"} em ${announced} ${announced === 1 ? "categoria apurada" : "categorias apuradas"}`
              : "Você não deu palpites"}
        </p>
        <p className="mt-1 text-subhead text-label-2">
          {announced === 0
            ? "A pontuação aparece quando os administradores registrarem os vencedores oficiais."
            : me
              ? `${me.rank}º lugar · ${me.accuracyPercent}% de acerto${me.hitGoty ? " · acertou o Jogo do Ano" : ""}`
              : "Os palpites fecharam antes do seu."}
        </p>
        {me && (
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {[
              ["Posição", announced > 0 ? `${me.rank}º` : "—"],
              ["Acertos", String(me.correctCount)],
              ["Palpites", `${me.votedCount}/${total}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-control bg-fill-4 px-2 py-2">
                <dt className="text-caption text-label-2">{label}</dt>
                <dd className="tabular mt-0.5 text-headline text-label">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {leaderboard.length === 0 ? (
        <EmptyState compact title="Ninguém deu palpites ainda" />
      ) : (
        <ListSection title={`Ranking do clube · ${announced}/${total} apuradas`} footer="Toque em alguém para ver os palpites.">
          {leaderboard.map((entry) => (
            <ListRow
              key={entry.user_id}
              onClick={() => onInspect(entry)}
              leading={
                <span className="flex items-center gap-3">
                  <Placement value={entry.rank} muted={announced === 0} />
                  <Avatar src={entry.profile.avatar_url} crop={entry.profile.avatar_crop} name={entry.profile.name} className="size-9" />
                </span>
              }
              title={
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{entry.profile.name || "Membro"}</span>
                  {entry.user_id === userId && <span className="shrink-0 text-footnote text-label-3">você</span>}
                </span>
              }
              subtitle={`${entry.votedCount}/${total} palpites · ${entry.confirmedAt ? "confirmado" : "rascunho"}${entry.hitGoty && announced > 0 ? " · acertou o Jogo do Ano" : ""}`}
              trailing={
                <span className="tabular text-right">
                  <span className="block text-headline text-label">{entry.correctCount}</span>
                  <span className="block text-caption text-label-3">{announced > 0 ? `${entry.accuracyPercent}%` : "acertos"}</span>
                </span>
              }
            />
          ))}
        </ListSection>
      )}
    </div>
  );
}

/** Position with a discreet medal for the first three (as in the club's voting ranking). */
function Placement({ value, muted }: { value: number; muted: boolean }) {
  return (
    <span
      aria-label={`${value}º lugar`}
      className={cn(
        "tabular grid size-7 shrink-0 place-items-center rounded-full text-footnote",
        !muted && value === 1 && "bg-[color-mix(in_srgb,var(--yellow)_34%,transparent)] font-semibold text-label",
        !muted && value === 2 && "bg-fill font-semibold text-label",
        !muted && value === 3 && "bg-[color-mix(in_srgb,var(--orange)_30%,transparent)] font-semibold text-label",
        (muted || value > 3) && "text-label-2",
      )}
    >
      {value}
    </span>
  );
}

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
  const categories = needle
    ? state.categories.filter((c) =>
        [c.name, c.name_pt, ...c.nominees.map((n) => n.title)].some((text) => fold(text).includes(needle)),
      )
    : state.categories;
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h3 className="px-4 text-footnote font-medium uppercase tracking-wide text-label-2">Bolão</h3>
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
        <p className="px-4 text-footnote text-label-3">
          Aberto aceita palpites até o prazo. Encerrado trava os palpites. Apurado mostra os resultados como finais.
        </p>
      </section>

      <section className="card space-y-3 p-4">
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
        <div className="flex items-end justify-between gap-3 px-4">
          <h3 className="text-footnote font-medium uppercase tracking-wide text-label-2">Vencedores oficiais</h3>
          <span className="tabular text-footnote text-label-2">
            {announced}/{state.categories.length}
          </span>
        </div>
        <SearchField value={search} onValueChange={setSearch} label="Buscar categoria" placeholder="Categoria" />
        <ListSection>
          {categories.map((category) => (
            <ListRow
              key={category.id}
              title={category.name_pt}
              subtitle={category.name}
              trailing={
                <RowSelect
                  label={`Vencedor de ${category.name_pt}`}
                  placeholder="Não definido"
                  value={category.winner_nominee_id || ""}
                  onValueChange={(value) => onSetWinner(category.id, value || null)}
                  options={[
                    { value: "", label: "Não definido" },
                    ...category.nominees.map((nominee) => ({ value: nominee.id, label: nominee.title })),
                  ]}
                />
              }
            />
          ))}
        </ListSection>
      </section>
    </div>
  );
}

function ReviewSheet({
  open,
  onOpenChange,
  state,
  mine,
  progress,
  votingOpen,
  confirmedAt,
  onConfirm,
  onJump,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: GotyFullState;
  mine: Map<string, string>;
  progress: ReturnType<typeof computeBolaoProgress>;
  votingOpen: boolean;
  confirmedAt: string | null;
  onConfirm: (confirm: boolean) => Promise<boolean>;
  onJump: (categoryId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Seus palpites"
      description={`${progress.answered} de ${progress.total} categorias`}
      trailing={
        votingOpen ? (
          <Button
            size="sm"
            variant={confirmedAt ? "gray" : "filled"}
            loading={busy}
            disabled={progress.answered === 0}
            onClick={async () => {
              setBusy(true);
              const saved = await onConfirm(!confirmedAt).finally(() => setBusy(false));
              if (saved && !confirmedAt) onOpenChange(false);
            }}
          >
            {confirmedAt ? "Reabrir" : "Confirmar"}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4 pb-2 pt-1">
        {votingOpen && !progress.isComplete && (
          <Notice tone="warning">
            {progress.missingCategoryIds.length === 1
              ? "Falta 1 categoria. Você pode confirmar assim mesmo."
              : `Faltam ${progress.missingCategoryIds.length} categorias. Você pode confirmar assim mesmo.`}
          </Notice>
        )}
        <p className="px-4 text-footnote text-label-3">
          {confirmedAt
            ? `Confirmado em ${formatGotyDeadline(confirmedAt)}.`
            : "Cada palpite já fica salvo. Confirmar avisa ao clube que você terminou."}
        </p>
        <ListSection>
          {state.categories.map((category) => {
            const chosen = category.nominees.find((n) => n.id === mine.get(category.id)) ?? null;
            const winner = category.nominees.find((n) => n.id === category.winner_nominee_id) ?? null;
            return (
              <ListRow
                key={category.id}
                onClick={votingOpen ? () => onJump(category.id) : undefined}
                chevron={votingOpen}
                title={<span className="text-footnote text-label-2">{category.display_order}. {category.name_pt}</span>}
                subtitle={
                  <span className="block">
                    <span className={cn("block truncate text-subhead", chosen ? "text-label" : "text-label-3")}>
                      {chosen ? chosen.title : "Sem palpite"}
                    </span>
                    {winner && <span className="block truncate text-footnote text-label-2">Vencedor: {winner.title}</span>}
                  </span>
                }
                trailing={<VerdictMark value={verdict(category, chosen?.id)} />}
              />
            );
          })}
        </ListSection>
      </div>
    </Sheet>
  );
}

function InspectSheet({
  entry,
  state,
  total,
  onClose,
}: {
  entry: GotyLeaderboardEntry | null;
  state: GotyFullState;
  total: number;
  onClose: () => void;
}) {
  const picks = useMemo(
    () =>
      new Map(
        state.bolaoVotes.filter((vote) => vote.user_id === entry?.user_id).map((vote) => [vote.category_id, vote.nominee_id]),
      ),
    [entry, state.bolaoVotes],
  );
  const name = entry?.profile.name || "Membro";
  return (
    <Sheet
      open={Boolean(entry)}
      onOpenChange={(next) => !next && onClose()}
      title={`Palpites de ${name}`}
      description={entry ? `${entry.correctCount} ${entry.correctCount === 1 ? "acerto" : "acertos"} · ${entry.votedCount}/${total} palpites` : undefined}
    >
      {entry && (
        <div className="space-y-4 pb-2 pt-1">
          <div className="flex items-center gap-3 px-4">
            <PersonAvatar person={entry.profile} decorative avatarClassName="size-10" />
            <PersonLink person={entry.profile} className="text-headline text-label" />
          </div>
          <ListSection>
            {state.categories.map((category) => {
              const pick = category.nominees.find((n) => n.id === picks.get(category.id)) ?? null;
              const winner = category.nominees.find((n) => n.id === category.winner_nominee_id) ?? null;
              return (
                <ListRow
                  key={category.id}
                  title={<span className="text-footnote text-label-2">{category.display_order}. {category.name_pt}</span>}
                  subtitle={
                    <span className="block">
                      <span className={cn("block truncate text-subhead", pick ? "text-label" : "text-label-3")}>
                        {pick ? pick.title : "Sem palpite"}
                      </span>
                      {winner && <span className="block truncate text-footnote text-label-2">Vencedor: {winner.title}</span>}
                    </span>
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
