"use client";

import { useId, useMemo, useState } from "react";
import { Heart } from "lucide-react";
import {
  GAME_STATUSES,
  GAME_STATUS_LABELS,
  LOG_REVIEW_MAX_LENGTH,
  isGameStatus,
  type DiaryVisibility,
  type GameStatus,
} from "@clube-do-jogo/domain";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Notice, RowSelect, TextArea } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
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
import { StarRatingInput, heartColor } from "./stars";
import { useDiaryActions } from "./use-diary-actions";

const KEEP_STATUS = "keep";

/** The status a new session suggests: what the game already has, or "Jogando" for a new or wished game. */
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
  // Fields with a default that arrives later (current status, preferred visibility) stay "untouched"
  // until the person changes them, so a late answer never overwrites a choice.
  const [statusChoice, setStatusChoice] = useState<GameStatus | typeof KEEP_STATUS | null>(
    entry ? entry.status_after || KEEP_STATUS : null,
  );
  const [visibilityChoice, setVisibilityChoice] = useState<DiaryVisibility | null>(entry?.visibility ?? null);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [liked, setLiked] = useState(entry?.liked ?? false);
  const [review, setReview] = useState(entry?.review || "");
  const [spoiler, setSpoiler] = useState(entry?.spoiler ?? false);
  const [platform, setPlatform] = useState(entry?.platform || "");
  const [replay, setReplay] = useState(entry?.replay ?? false);
  const [error, setError] = useState("");

  const status = statusChoice ?? suggestedStatus(mine.data?.status);
  const visibility = visibilityChoice ?? preferred.data ?? "followers";
  const sessions = (mine.data?.logs || []).filter((log) => log.id !== entry?.id).length;
  const platformOptions = useMemo(() => {
    const owned = (consoles.data || []).map((item) => item.abbreviation || item.name);
    const names = [...owned, ...(game.platforms || [])];
    return Array.from(new Set(names.map((name) => name.trim()).filter(Boolean))).slice(0, 8);
  }, [consoles.data, game.platforms]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const input: LogInput = {
      played_on: playedOn,
      status_after: status === KEEP_STATUS ? null : status,
      rating,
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
            {[game.release_year, sessions ? `${sessions} ${sessions === 1 ? "registro anterior" : "registros anteriores"}` : null]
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
        // The form scrolls: bring the message into view wherever the person was.
        <div ref={(node) => node?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <section className="card px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-subhead text-label-2">Nota</h3>
          <button
            type="button"
            aria-pressed={liked}
            onClick={() => setLiked((value) => !value)}
            className={cn(
              "hit inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subhead transition-colors duration-150 press:scale-[0.96]",
              liked ? "bg-[color-mix(in_srgb,var(--pink)_16%,transparent)] font-semibold text-label" : "bg-fill-3 text-label-2 hover:text-label",
            )}
          >
            <Heart aria-hidden className={cn("size-4", liked && "fill-current", liked && heartColor)} />
            {liked ? "Curti" : "Curtir"}
          </button>
        </div>
        <div className="mt-1">
          <StarRatingInput value={rating} onChange={setRating} />
        </div>
      </section>

      <ListSection>
        <ListRow
          title={<label htmlFor={`${formId}-date`}>Jogado em</label>}
          trailing={
            <input
              id={`${formId}-date`}
              type="date"
              required
              value={playedOn}
              max={todayISO()}
              onChange={(event) => setPlayedOn(event.target.value)}
              className="h-9 rounded-control bg-fill-3 px-2.5 text-body text-label outline-none focus-visible:shadow-[0_0_0_2px_var(--accent)]"
            />
          }
        />
        <ListRow
          title="Status depois"
          trailing={
            <RowSelect
              label="Status depois da sessão"
              value={status}
              onChange={(event) => setStatusChoice(isGameStatus(event.target.value) ? event.target.value : KEEP_STATUS)}
            >
              {GAME_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {GAME_STATUS_LABELS[option]}
                </option>
              ))}
              <option value={KEEP_STATUS}>Não alterar</option>
            </RowSelect>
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
        <TextField
          label="Plataforma"
          value={platform}
          onChange={(event) => setPlatform(event.target.value)}
          maxLength={80}
          placeholder="Onde você jogou (opcional)"
          autoComplete="off"
        />
        {platformOptions.length > 0 && (
          <div role="group" aria-label="Sugestões de plataforma" className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1">
            {platformOptions.map((option) => (
              <Chip key={option} selected={platform.trim() === option} onClick={() => setPlatform(platform.trim() === option ? "" : option)}>
                {option}
              </Chip>
            ))}
          </div>
        )}
      </div>

      <VisibilityField value={visibility} onChange={setVisibilityChoice} />
    </form>
  );
}

/**
 * "Registrar": one session of a game in the diary. Date played (today by default), status after the
 * session, half-star rating, ♥, review with a spoiler mark, platform, replay and visibility.
 *
 * - `game`: the game to log. Without it the sheet first asks which game (the Diário "+").
 * - `entry`: an existing log to edit instead.
 * The sheet waits for the server before closing, so a failed save never loses what was typed.
 */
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
  // While the sheet animates out, keep showing what it had (the caller usually clears `entry` on close).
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
