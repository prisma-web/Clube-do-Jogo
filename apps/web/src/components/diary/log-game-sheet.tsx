"use client";

import { useId, useMemo, useState } from "react";
import {
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  LOG_CRITERIA,
  LOG_REVIEW_MAX_LENGTH,
  LOG_PLATFORM_MAX_LENGTH,
  cleanLogCriteria,
  formatStarsNumber,
  isGameStatus,
  logCriteriaAverage,
  logPlatformChoices,
  type DiaryVisibility,
  type GameStatus,
  type RatingCriterion,
  type RatingDetails,
} from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { Chip, ChipRow } from "@/components/ui/chip";
import { DatePicker } from "@/components/ui/date-picker";
import { Disclosure } from "@/components/ui/disclosure";
import { Notice, TextArea } from "@/components/ui/form";
import { LikeButton } from "@/components/ui/like";
import { RowSelect } from "@/components/ui/select";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet, useDiscardGuard } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import {
  diaryErrorMessage,
  diaryKeys,
  fetchDiaryVisibility,
  fetchGameDiary,
  todayISO,
  type DiaryEntry,
  type DiaryGame,
  type GameDiary,
  type LogInput,
} from "@/lib/diary";
import { cn } from "@/lib/utils";
import { GamePicker } from "./game-picker";
import { VisibilityField } from "./parts";
import { useMyPlatforms } from "./platforms-sheet";
import { personal, useDiary } from "./scope";
import { StarRatingInput, Stars } from "./stars";
import { useDiaryActions } from "./use-diary-actions";
import { revealElement } from "@/lib/scroll-restoration";

const KEEP_STATUS = "keep";
const STATUS_OPTIONS = [
  ...GAME_STATUSES.map((value) => ({ value, label: GAME_STATUS_LABELS[value] })),
  { value: KEEP_STATUS, label: "Não alterar" },
];

function CriteriaRatings({
  details,
  onChange,
  rating,
  onUseAverage,
}: {
  details: RatingDetails;
  onChange: (key: RatingCriterion, value: number | null) => void;
  rating: number | null;
  onUseAverage: (rating: number) => void;
}) {
  const rated = LOG_CRITERIA.filter(({ key }) => details[key]).length;
  const average = logCriteriaAverage(details);
  return (
    <Disclosure
      className="-mx-4 mt-2 border-t border-separator"
      triggerClassName="min-h-11 gap-1.5 px-4 pt-1 transition-colors hover:bg-fill-4"
      chevronClassName="text-label-2"
      contentClassName="px-4 pb-1"
      defaultOpen={rated > 0}
      summary={<span className="text-body text-label">Notas por critério</span>}
      meta={rated ? `${rated} de ${LOG_CRITERIA.length}` : "Opcional"}
    >
      <ul>
        {LOG_CRITERIA.map(({ key, label }) => (
          <li key={key} className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-subhead text-label-2">{label}</span>
            <StarRatingInput compact label={label} value={details[key] ?? null} onChange={(value) => onChange(key, value)} />
          </li>
        ))}
      </ul>
      <p className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 text-footnote text-label-2">
        {average ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              Média dos critérios <Stars rating={average} size="sm" compact />
              <span className="tabular">({formatStarsNumber(average)})</span>
            </span>
            {average !== rating && (
              <button
                type="button"
                onClick={() => onUseAverage(average)}
                className="hit font-medium text-accent-text"
              >
                Usar como nota
              </button>
            )}
          </>
        ) : (
          "Cada critério é opcional. A nota geral continua sendo a sua."
        )}
      </p>
    </Disclosure>
  );
}

function suggestedStatus(current: GameStatus | null | undefined): GameStatus {
  return current && current !== "want" ? current : "playing";
}

function LogForm({
  formId,
  game,
  entry,
  onChangeGame,
  onBusy,
  onDone,
}: {
  formId: string;
  game: DiaryGame;
  entry?: DiaryEntry | null;
  onChangeGame?: () => void;
  onBusy: (busy: boolean) => void;
  onDone: (entry: DiaryEntry) => void;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const actions = useDiaryActions();
  const mine = useStaleQuery<GameDiary>(
    diaryKeys.game(game.id),
    () => (isDemo ? Promise.resolve({ status: null, logs: [] }) : fetchGameDiary(supabase, userId!, game.id)),
    Boolean(userId),
  );
  const preferred = useStaleQuery<DiaryVisibility>(
    diaryKeys.visibility,
    () => (isDemo ? Promise.resolve("followers") : fetchDiaryVisibility(supabase, userId!)),
    Boolean(userId) && !entry,
    { staleTime: 300_000, persist: true },
  );
  const consoles = useMyPlatforms();

  const [playedOn, setPlayedOn] = useState(entry?.played_on || todayISO());
  const [statusChoice, setStatusChoice] = useState<GameStatus | typeof KEEP_STATUS | null>(
    entry ? entry.status_after || KEEP_STATUS : null,
  );
  const [visibilityChoice, setVisibilityChoice] = useState<DiaryVisibility | null>(entry?.visibility ?? null);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [details, setDetails] = useState<RatingDetails>(entry?.rating_details ?? {});
  const [liked, setLiked] = useState(entry?.liked ?? false);
  const [review, setReview] = useState(entry?.review || "");
  const [spoiler, setSpoiler] = useState(entry?.spoiler ?? false);
  const [platform, setPlatform] = useState(entry?.platform || "");
  const [replay, setReplay] = useState(entry?.replay ?? false);
  const [error, setError] = useState("");
  useDiscardGuard({ playedOn, statusChoice, visibilityChoice, rating, details, liked, review, spoiler, platform, replay });

  const status = statusChoice ?? suggestedStatus(mine.data?.status);
  const visibility = visibilityChoice ?? preferred.data ?? "followers";
  const sessions = (mine.data?.logs || []).filter((log) => log.id !== entry?.id).length;
  const { options: platformOptions } = useMemo(
    () => logPlatformChoices({ gamePlatforms: game.platforms, owned: (consoles.data || []).map((item) => item.abbreviation || item.name) }),
    [consoles.data, game.platforms],
  );
  const savedCustom = useMemo(() => logPlatformChoices({ gamePlatforms: game.platforms, current: entry?.platform }).custom, [game.platforms, entry?.platform]);
  const [customOpen, setCustomOpen] = useState(Boolean(savedCustom));
  const isOption = platformOptions.includes(platform.trim());
  const showCustom = customOpen || (Boolean(platform.trim()) && !isOption);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const input: LogInput = {
      played_on: playedOn,
      status_after: status === KEEP_STATUS ? null : status,
      rating,
      rating_details: cleanLogCriteria(details),
      liked,
      review: review.trim() || null,
      spoiler: Boolean(review.trim()) && spoiler,
      platform: platform.trim() || null,
      replay,
      visibility,
    };
    setError("");
    onBusy(true);
    try {
      onDone(entry ? await actions.editLog(entry, input) : await actions.createLog(game, input, mine.data?.status ?? null));
    } catch (failure) {
      setError(diaryErrorMessage(failure, "Não foi possível salvar o registro. Tente de novo."));
    } finally {
      onBusy(false);
    }
  }

  return (
    <form id={formId} onSubmit={submit} className="space-y-5">
      <div className="flex min-w-0 items-center gap-3 px-1">
        <Poster src={game.image_url} title={game.title} thumb className="w-12" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline text-label">{game.title}</p>
          <p className="h-[1.125rem] truncate text-footnote text-label-2">
            {[game.release_year, sessions ? `${sessions}× no diário` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {onChangeGame && (
          <Button variant="plain" size="sm" onClick={onChangeGame}>
            Trocar
          </Button>
        )}
      </div>

      {error && (
        <div ref={(node) => revealElement(node, "nearest")}>
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <section className="card px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-subhead text-label-2">Nota</h3>
          <LikeButton
            liked={liked}
            onLikedChange={setLiked}
            heartClassName="text-[1rem]"
            className={cn(
              "hit inline-flex h-9 items-center gap-1.5 rounded-button px-3.5 text-subhead transition-colors duration-150 press:scale-[0.96]",
              liked ? "bg-[color-mix(in_srgb,var(--pink)_16%,transparent)] font-semibold text-label" : "bg-fill-3 text-label-2 hover:text-label",
            )}
          >
            {liked ? "Curti" : "Curtir"}
          </LikeButton>
        </div>
        <div className="mt-1">
          <StarRatingInput value={rating} onChange={setRating} />
        </div>
        <CriteriaRatings
          details={details}
          onChange={(key, value) => setDetails((current) => ({ ...current, [key]: value }))}
          rating={rating}
          onUseAverage={setRating}
        />
      </section>

      <ListSection>
        <ListRow
          title={<label htmlFor={`${formId}-date`}>Jogado em</label>}
          trailing={<DatePicker id={`${formId}-date`} label="Jogado em" value={playedOn} max={todayISO()} onChange={setPlayedOn} />}
        />
        <ListRow
          title="Status depois"
          trailing={
            <RowSelect
              label="Status depois da sessão"
              value={status}
              options={STATUS_OPTIONS}
              onValueChange={(next) => setStatusChoice(isGameStatus(next) ? next : KEEP_STATUS)}
            />
          }
        />
        <ListRow title="Rejogando" trailing={<Switch checked={replay} onCheckedChange={setReplay} label="Rejogando" />} />
      </ListSection>

      <div>
        <TextArea
          label="Resenha"
          value={review}
          onChange={(event) => setReview(event.target.value)}
          maxLength={LOG_REVIEW_MAX_LENGTH}
          placeholder="O que você achou? (opcional)"
          hint={review.length > LOG_REVIEW_MAX_LENGTH - 500 ? `${review.length} de ${LOG_REVIEW_MAX_LENGTH} caracteres` : undefined}
        />
        <div className="mt-2 flex min-h-11 items-center justify-between gap-3 px-1">
          <span className={cn("text-body", review.trim() ? "text-label" : "text-label-3")}>Contém spoilers</span>
          <Switch checked={spoiler && Boolean(review.trim())} onCheckedChange={setSpoiler} disabled={!review.trim()} label="A resenha contém spoilers" />
        </div>
      </div>

      <div>
        <h3 className="mb-1.5 px-4 text-footnote font-medium text-label-2">Plataforma</h3>
        <ChipRow label="Plataforma em que você jogou">
          {platformOptions.map((option) => (
            <Chip
              key={option}
              selected={!showCustom && platform.trim() === option}
              onClick={() => {
                setCustomOpen(false);
                setPlatform(platform.trim() === option ? "" : option);
              }}
            >
              {option}
            </Chip>
          ))}
          <Chip
            selected={showCustom}
            onClick={() => {
              if (showCustom) {
                setCustomOpen(false);
                if (!isOption) setPlatform("");
              } else {
                setCustomOpen(true);
                setPlatform("");
              }
            }}
          >
            Outro…
          </Chip>
        </ChipRow>
        {showCustom && (
          <TextField
            label="Qual plataforma?"
            autoFocus={customOpen}
            containerClassName="mt-2"
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
            maxLength={LOG_PLATFORM_MAX_LENGTH}
            placeholder="Escreva a plataforma"
            autoComplete="off"
          />
        )}
      </div>

      <VisibilityField value={visibility} onChange={setVisibilityChoice} />
    </form>
  );
}

export const LogGameSheet = personal(function LogGameSheet({
  open,
  onOpenChange,
  game,
  entry,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game?: DiaryGame | null;
  entry?: DiaryEntry | null;
  onSaved?: (entry: DiaryEntry) => void;
}) {
  const formId = useId();
  const [picked, setPicked] = useState<DiaryGame | null>(null);
  const [busy, setBusy] = useState(false);
  const current = entry?.game || game || picked || null;
  const [last, setLast] = useState({ target: current, entry: entry || null });
  if (open && (last.target !== current || last.entry !== (entry || null))) setLast({ target: current, entry: entry || null });
  const target = open ? current : last.target;
  const shownEntry = open ? entry || null : last.entry;

  const change = (next: boolean) => {
    if (busy) return;
    onOpenChange(next);
    if (!next) setPicked(null);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={change}
      title={shownEntry ? "Editar registro" : target ? "Registrar" : "Registrar um jogo"}
      trailing={
        target ? (
          <Button type="submit" form={formId} size="sm" loading={busy}>
            Salvar
          </Button>
        ) : undefined
      }
    >
      {target ? (
        <LogForm
          key={shownEntry?.id || target.id}
          formId={formId}
          game={target}
          entry={shownEntry}
          onChangeGame={!shownEntry && !game ? () => setPicked(null) : undefined}
          onBusy={setBusy}
          onDone={(saved) => {
            setBusy(false);
            onOpenChange(false);
            setPicked(null);
            onSaved?.(saved);
          }}
        />
      ) : (
        <GamePicker onPick={setPicked} />
      )}
    </Sheet>
  );
});
