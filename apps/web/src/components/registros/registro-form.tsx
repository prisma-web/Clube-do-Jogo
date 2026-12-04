"use client";

import { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, NotebookText } from "lucide-react";
import {
  choosesResult,
  cleanLogCriteria,
  DIARY_VISIBILITY_LABELS,
  GAME_STATUS_LABELS,
  isOpenRegistro,
  LOG_CRITERIA,
  LOG_PLATFORM_MAX_LENGTH,
  LOG_REVIEW_MAX_LENGTH,
  logCriteriaAverage,
  logPlatformChoices,
  notesOfRegistro,
  registroLabels,
  startLostNotice,
  todayISO,
  type DiaryVisibility,
  type GameLog,
  type RatingDetails,
  type RegistroForm,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { gameHref } from "@/components/diary/parts";
import { useMyPlatforms } from "@/components/diary/platforms-sheet";
import { RatingInput, Stars } from "@/components/diary/stars";
import { useFavorite } from "@/components/diary/use-favorite";
import { useNoteTimes } from "@/components/notes/use-note-times";
import { Chip } from "@/components/ui/chip";
import { Confirm } from "@/components/ui/confirm";
import { Disclosure } from "@/components/ui/disclosure";
import { Notice, TextArea } from "@/components/ui/form";
import { LikeButton } from "@/components/ui/like";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Segmented } from "@/components/ui/segmented";
import { RowSelect } from "@/components/ui/select";
import { useDiscardGuard } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useRatingScale } from "@/hooks/use-rating-scale";
import type { DiaryGame } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { RegistroNotes } from "./registro-notes";
import { closeRegistroSheet, type RegistroDraft } from "./registro-store";
import { WhenField } from "./when-field";

const OTHER_PLATFORM = "outra";
const VISIBILITY_OPTIONS = (Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[]).map((value) => ({ value, label: DIARY_VISIBILITY_LABELS[value] }));

function Criteria({ details, onChange }: { details: RatingDetails | null; onChange: (details: RatingDetails | null, average: number | null) => void }) {
  const average = logCriteriaAverage(details);
  return (
    <li>
      <Disclosure
        triggerClassName="min-h-11 px-4 transition-colors hover:bg-fill-4"
        contentClassName="px-4 pb-2"
        summary={<span className="text-body text-label">Notas por critério</span>}
        meta={<Stars rating={average} size="sm" />}
      >
        <ul>
          {LOG_CRITERIA.map(({ key, label }) => (
            <li key={key} className="flex min-w-0 items-center justify-between gap-2">
              <span className="w-[4.75rem] shrink-0 truncate text-subhead text-label-2">{label}</span>
              <RatingInput
                compact
                label={label}
                value={details?.[key] ?? null}
                onChange={(value) => {
                  const next = cleanLogCriteria({ ...details, [key]: value });
                  onChange(next, logCriteriaAverage(next));
                }}
              />
            </li>
          ))}
        </ul>
      </Disclosure>
    </li>
  );
}

function PlatformRows({ game, value, onChange }: { game: DiaryGame; value: string | null; onChange: (value: string | null) => void }) {
  const owned = useMyPlatforms();
  const { options, custom } = useMemo(
    () => logPlatformChoices({ gamePlatforms: game.platforms, owned: (owned.data || []).map((item) => item.abbreviation || item.name), current: value }),
    [game.platforms, owned.data, value],
  );
  const [writing, setWriting] = useState(Boolean(custom));
  return (
    <>
      <ListRow
        title={registroLabels.platform}
        trailing={
          <RowSelect
            label={registroLabels.platform}
            value={writing ? OTHER_PLATFORM : (value ?? "")}
            options={[{ value: "", label: "Nenhuma" }, ...options.map((option) => ({ value: option, label: option })), { value: OTHER_PLATFORM, label: "Outra" }]}
            onValueChange={(next) => {
              setWriting(next === OTHER_PLATFORM);
              onChange(next === OTHER_PLATFORM ? null : next || null);
            }}
          />
        }
      />
      {writing && (
        <li className="p-3">
          <TextField
            label="Qual plataforma?"
            autoFocus={!value}
            value={value ?? ""}
            onChange={(event) => onChange(event.target.value || null)}
            maxLength={LOG_PLATFORM_MAX_LENGTH}
            autoComplete="off"
          />
        </li>
      )}
    </>
  );
}

export function RegistroFormFields({
  formId,
  draft,
  onSave,
  onRemove,
}: {
  formId: string;
  draft: RegistroDraft;
  onSave: (form: RegistroForm, favorite: boolean | undefined) => void;
  onRemove: (registro: GameLog) => void;
}) {
  const { game, before, closing, error } = draft;
  const [scale] = useRatingScale();
  const [form, setForm] = useState(draft.form);
  const change = (next: Partial<RegistroForm>) => setForm((current) => ({ ...current, ...next }));
  const savedFavorite = useFavorite(game.id).data;
  const [favoriteChoice, setFavoriteChoice] = useState(draft.favorite);
  const favorite = favoriteChoice ?? savedFavorite ?? false;
  const [confirming, setConfirming] = useState(false);
  const [readingNotes, setReadingNotes] = useState(false);
  const [today] = useState(() => todayISO());
  const onGamePage = usePathname().startsWith(gameHref(game.id));
  const noteTimes = useNoteTimes(game.id).data;
  const registro = before.registros.find(({ id }) => id === form.id);
  const notes = registro && noteTimes ? notesOfRegistro(noteTimes, registro, before.registros) : [];
  const open = form.status !== null && isOpenRegistro({ status_after: form.status });
  const dropped = form.status === "abandoned";
  const written = Boolean(form.review.trim());
  useDiscardGuard({ review: form.review.trim() });
  const dirty = JSON.stringify(form) !== JSON.stringify(draft.form) || favoriteChoice !== undefined;

  const heading = (
    <>
      <Poster src={game.image_url} title={game.title} thumb className="w-11" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">{game.title}</span>
        {game.release_year && <span className="tabular block text-footnote text-label-2">{game.release_year}</span>}
      </span>
    </>
  );

  return (
    <form
      id={formId}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...form, spoiler: written && form.spoiler }, favoriteChoice === savedFavorite ? undefined : favoriteChoice);
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {onGamePage || dirty ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">{heading}</div>
        ) : (
          <Link href={gameHref(game.id)} onClick={closeRegistroSheet} className="flex min-w-0 flex-1 items-center gap-3 rounded-control">
            {heading}
          </Link>
        )}
        <LikeButton
          liked={favorite}
          onLikedChange={setFavoriteChoice}
          aria-label="Favorito"
          heartClassName="text-[1.375rem]"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-fill-3 text-label-2 transition-colors hover:text-label press:scale-95"
        />
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <ListSection>
        {!closing && (
          <WhenField label={registroLabels.started} value={form.start} today={today} onChange={(start) => change({ start })} />
        )}
        {!open && (
          <WhenField
            label={dropped ? registroLabels.dropped : registroLabels.finished}
            value={form.end}
            today={today}
            onChange={(end) => change({ end })}
            defaultOpen={closing}
            notice={startLostNotice(form, today)}
          />
        )}
        {choosesResult(form) && (
          <ListRow
            title={registroLabels.result}
            trailing={
              <Segmented
                label={registroLabels.result}
                size="sm"
                value={form.status ?? ""}
                onChange={(status) => status && change({ status })}
                options={(["finished", "completed"] as const).map((value) => ({ value, label: GAME_STATUS_LABELS[value] }))}
              />
            }
          />
        )}
        <li className={cn("flex min-h-14 gap-x-3 py-1 pl-4 pr-2", scale === 5 ? "items-center justify-between" : "flex-col pt-3")}>
          <span className="text-body text-label">{registroLabels.rating}</span>
          <RatingInput label={registroLabels.rating} value={form.rating} onChange={(rating) => change({ rating })} />
        </li>
      </ListSection>

      <div>
        <TextArea
          label={dropped ? registroLabels.dropReview : registroLabels.review}
          action={
            <Chip
              selected={form.spoiler}
              className={cn("h-7 px-3 text-footnote", !written && "invisible")}
              onClick={() => change({ spoiler: !form.spoiler })}
            >
              Contém spoiler
            </Chip>
          }
          value={form.review}
          onChange={(event) => change({ review: event.target.value })}
          maxLength={LOG_REVIEW_MAX_LENGTH}
          placeholder="Opcional"
          className="min-h-24"
        />
        {notes.length > 0 && (
          <button
            type="button"
            onClick={() => setReadingNotes(true)}
            className="ml-4 inline-flex min-h-11 items-center gap-1.5 text-subhead text-accent-text"
          >
            <NotebookText aria-hidden className="size-4" />
            {notes.length === 1 ? "1 anotação" : `${notes.length} anotações`}
            <ChevronRight aria-hidden className="-ml-1 size-4" />
          </button>
        )}
      </div>

      <ListSection>
        <PlatformRows game={game} value={form.platform} onChange={(platform) => change({ platform })} />
        <ListRow
          title={registroLabels.visibility}
          trailing={
            <RowSelect
              label={registroLabels.visibility}
              value={form.visibility}
              options={VISIBILITY_OPTIONS}
              onValueChange={(visibility) => change({ visibility })}
            />
          }
        />
        <Criteria
          details={form.ratingDetails}
          onChange={(ratingDetails, average) => {
            const followed = !form.rating || form.rating === logCriteriaAverage(form.ratingDetails);
            change({ ratingDetails, ...(followed && { rating: average }) });
          }}
        />
      </ListSection>

      {registro && !closing && (
        <ListSection>
          <ListRow
            destructive
            title={registroLabels.remove}
            onClick={() => (registro.review ? setConfirming(true) : onRemove(registro))}
          />
        </ListSection>
      )}
      {registro && (
        <>
          <Confirm
            open={confirming}
            onOpenChange={setConfirming}
            title="Apagar registro?"
            message="A resenha também será apagada."
            confirmLabel="Apagar"
            destructive
            onConfirm={() => onRemove(registro)}
          />
          <RegistroNotes open={readingNotes} onOpenChange={setReadingNotes} game={game} registro={registro} registros={before.registros} />
        </>
      )}
    </form>
  );
}
