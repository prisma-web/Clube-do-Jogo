"use client";

import { useMemo, useState } from "react";
import type { DataSupabaseClient } from "@clube-do-jogo/data";
import { Check } from "lucide-react";
import type { ClubCycle } from "@clube-do-jogo/domain";
import { meetingGameLabels } from "@clube-do-jogo/domain/labels";
import {
  DECIDE_LATER,
  DECIDE_OTHER,
  RSVP_LABELS,
  RSVP_REASON_MAX_LENGTH,
  leadingMeetingOption,
  meetingDecision,
  meetingDecisionVotesLabel,
  defaultMeetingGame,
  meetingEditChanges,
  meetingGameChoices,
  meetingGameOf,
  meetingLabel,
  meetingPlaceLabels,
  rsvpReasonPrompt,
  sortMeetingOptions,
  type MeetingGame,
} from "@clube-do-jogo/domain/meetings";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/ui/date-picker";
import { Notice, TextArea } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { DiscardGuard, Sheet, SheetClose } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useOnOpen } from "@/hooks/use-on-open";
import { errorText } from "@/lib/club-rpc";
import {
  MEETING_MODE_LABELS,
  addMeetingOption,
  cancelMeeting,
  createMeeting,
  decideMeeting,
  updateMeeting,
  type ClubMeeting,
  type ClubMeetingDetail,
  type MeetingMode,
  type RsvpStatus,
} from "@/lib/meetings";
import { formatEventDate, fromLocalInputValue, toLocalInputValue } from "@/lib/when";

const MODE_OPTIONS = [
  { value: "in_person", label: MEETING_MODE_LABELS.in_person },
  { value: "online", label: MEETING_MODE_LABELS.online },
] as const;

function DateField(props: Omit<React.ComponentProps<typeof DateTimeField>, "min">) {
  return <DateTimeField {...props} min={toLocalInputValue(new Date())} />;
}

function PlaceFields({
  mode,
  name,
  url,
  onName,
  onUrl,
}: {
  mode: MeetingMode;
  name: string;
  url: string;
  onName: (value: string) => void;
  onUrl: (value: string) => void;
}) {
  const labels = meetingPlaceLabels(mode);
  return (
    <>
      <TextField
        label={labels.name}
        value={name}
        maxLength={160}
        placeholder={labels.namePlaceholder}
        onChange={(event) => onName(event.target.value)}
      />
      <TextField
        label={labels.url}
        type="url"
        inputMode="url"
        value={url}
        maxLength={500}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => onUrl(event.target.value)}
      />
    </>
  );
}

type MeetingCycle = Pick<ClubCycle, "id" | "month" | "game"> | null | undefined;

function gamePlaceholder(game: MeetingGame | null, cycle: MeetingCycle) {
  return meetingLabel({ title: null, awaiting_next_cycle: game === "next" }, game === "current" ? cycle?.game?.title : null);
}

function GameChoice({
  value,
  cycle,
  onChange,
}: {
  value: MeetingGame | null;
  cycle: MeetingCycle;
  onChange: (game: MeetingGame) => void;
}) {
  const check = <Check aria-hidden className="size-5 text-accent-text" strokeWidth={2.4} />;
  return (
    <ListSection title={meetingGameLabels.section}>
      {meetingGameChoices(Boolean(cycle?.id)).map((game) => (
        <ListRow
          key={game}
          title={meetingGameLabels.choices[game]}
          subtitle={game === "current" ? cycle?.game?.title : game === "next" ? meetingGameLabels.nextHint : undefined}
          selected={value === game}
          trailing={value === game ? check : undefined}
          onClick={() => onChange(game)}
        />
      ))}
    </ListSection>
  );
}

export function MeetingCreateSheet({
  open,
  onOpenChange,
  supabase,
  clubId,
  manager,
  cycle,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  clubId: string;
  manager: boolean;
  cycle: MeetingCycle;
  onCreated: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [pickedGame, setPickedGame] = useState<MeetingGame | null>(null);
  const [mode, setMode] = useState<MeetingMode>("in_person");
  const [date, setDate] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [placeUrl, setPlaceUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const startsAt = fromLocalInputValue(date);
  const game = pickedGame ?? defaultMeetingGame(startsAt, cycle?.id ? cycle.month : null);
  useOnOpen(open, () => {
    setTitle("");
    setPickedGame(null);
    setMode("in_person");
    setDate("");
    setPlaceName("");
    setPlaceUrl("");
    setNotes("");
    setError("");
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const meeting = await createMeeting(supabase, clubId, {
        title,
        mode,
        notes,
        startsAt,
        placeName,
        placeUrl,
        game,
      });
      onOpenChange(false);
      onCreated(meeting);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível criar o encontro."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={manager ? "Novo encontro" : "Propor encontro"}
      description={manager ? undefined : "Um administrador aprova a proposta."}
    >
      <form onSubmit={submit} className="space-y-4 pt-1">
        <DiscardGuard value={{ title, mode, date, placeName, placeUrl, notes, pickedGame }} />
        <TextField
          label="Título (opcional)"
          value={title}
          maxLength={120}
          placeholder={gamePlaceholder(game, cycle)}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div>
          <p className="mb-1.5 px-1 text-footnote font-medium text-label-2">Formato</p>
          <Segmented
            label="Formato do encontro"
            value={mode}
            onChange={setMode}
            options={MODE_OPTIONS}
            className="flex w-full"
          />
        </div>
        <DateField
          label={manager ? "Data e hora (opcional)" : "Sugestão de data (opcional)"}
          value={date}
          onChange={setDate}
          hint={
            manager
              ? "Com data, o encontro já fica marcado. Sem data, o clube sugere e vota."
              : "Vira a primeira sugestão da enquete."
          }
        />
        <GameChoice value={game} cycle={cycle} onChange={setPickedGame} />
        <PlaceFields mode={mode} name={placeName} url={placeUrl} onName={setPlaceName} onUrl={setPlaceUrl} />
        <TextArea
          label="Observações (opcional)"
          value={notes}
          maxLength={2000}
          onChange={(event) => setNotes(event.target.value)}
          className="min-h-20"
        />
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block loading={busy}>
          {manager ? (date ? "Marcar encontro" : "Criar encontro") : "Enviar proposta"}
        </Button>
      </form>
    </Sheet>
  );
}

export function MeetingEditSheet({
  open,
  onOpenChange,
  supabase,
  meeting,
  cycle,
  reschedule,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  meeting: ClubMeeting & { label: string };
  cycle: MeetingCycle;
  reschedule: boolean;
  onSaved: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const initialGame = meetingGameOf(meeting, cycle?.id ?? null);
  const [title, setTitle] = useState(meeting.title || "");
  const [game, setGame] = useState<MeetingGame | null>(initialGame);
  const [mode, setMode] = useState<MeetingMode>(meeting.mode);
  const [date, setDate] = useState(toLocalInputValue(meeting.starts_at));
  const [placeName, setPlaceName] = useState(meeting.location_name || "");
  const [placeUrl, setPlaceUrl] = useState(meeting.location_url || "");
  const [notes, setNotes] = useState(meeting.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOnOpen(open, () => {
    setTitle(meeting.title || "");
    setGame(initialGame);
    setMode(meeting.mode);
    setDate(toLocalInputValue(meeting.starts_at));
    setPlaceName(meeting.location_name || "");
    setPlaceUrl(meeting.location_url || "");
    setNotes(meeting.notes || "");
    setError("");
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const changes = meetingEditChanges(
      meeting,
      { title, mode, notes, startsAt: fromLocalInputValue(date), placeName, placeUrl, game },
      reschedule,
      initialGame,
    );
    if (!Object.keys(changes).length) return onOpenChange(false);
    setBusy(true);
    setError("");
    try {
      const saved = await updateMeeting(supabase, meeting.id, changes);
      onOpenChange(false);
      onSaved(saved);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível salvar o encontro."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Editar encontro">
      <form onSubmit={submit} className="space-y-4 pt-1">
        <DiscardGuard value={{ title, mode, date, placeName, placeUrl, notes, game }} />
        <TextField
          label="Título (opcional)"
          value={title}
          maxLength={120}
          placeholder={game === initialGame ? meeting.label : gamePlaceholder(game, cycle)}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div>
          <p className="mb-1.5 px-1 text-footnote font-medium text-label-2">Formato</p>
          <Segmented
            label="Formato do encontro"
            value={mode}
            onChange={setMode}
            options={MODE_OPTIONS}
            className="flex w-full"
          />
        </div>
        {reschedule && (
          <>
            <DateField
              label="Data e hora"
              value={date}
              onChange={setDate}
              required
              hint="Mudar a data ou o lugar avisa o clube e recomeça os lembretes."
            />
            <PlaceFields mode={mode} name={placeName} url={placeUrl} onName={setPlaceName} onUrl={setPlaceUrl} />
          </>
        )}
        <GameChoice value={game} cycle={cycle} onChange={setGame} />
        <TextArea
          label="Observações (opcional)"
          value={notes}
          maxLength={2000}
          onChange={(event) => setNotes(event.target.value)}
          className="min-h-20"
        />
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block loading={busy}>
          Salvar
        </Button>
      </form>
    </Sheet>
  );
}

export function SuggestOptionSheet({
  kind,
  onOpenChange,
  supabase,
  meeting,
  onAdded,
}: {
  kind: "time" | "place" | null;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  meeting: ClubMeeting;
  onAdded: () => void;
}) {
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<"time" | "place">("time");
  if (kind && kind !== shown) setShown(kind);
  useOnOpen(Boolean(kind), () => {
    setDate("");
    setName("");
    setUrl("");
    setError("");
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const startsAt = fromLocalInputValue(date);
    if (shown === "time" ? !startsAt : !name.trim()) {
      setError(shown === "time" ? "Escolha a data e a hora." : "Diga o nome do lugar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await addMeetingOption(
        supabase,
        meeting.id,
        shown === "time" ? { kind: "time", startsAt: startsAt! } : { kind: "place", name, url },
      );
      setDate("");
      setName("");
      setUrl("");
      onOpenChange(false);
      onAdded();
    } catch (reason) {
      setError(errorText(reason, "Não foi possível adicionar a sugestão."));
    } finally {
      setBusy(false);
    }
  }

  const labels = meetingPlaceLabels(meeting.mode);
  return (
    <Sheet
      open={Boolean(kind)}
      onOpenChange={onOpenChange}
      title={shown === "time" ? "Sugerir data e hora" : meeting.mode === "online" ? "Sugerir onde" : "Sugerir lugar"}
      description="Sua sugestão já conta como “posso”."
    >
      <form onSubmit={submit} className="space-y-4 pt-1">
        <DiscardGuard value={{ date, name, url }} />
        {shown === "time" ? (
          <DateField label="Data e hora" value={date} onChange={setDate} required />
        ) : (
          <>
            <TextField
              label={meeting.mode === "online" ? "Onde" : "Lugar"}
              value={name}
              maxLength={160}
              required
              placeholder={labels.namePlaceholder}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              label={labels.url}
              type="url"
              inputMode="url"
              value={url}
              maxLength={500}
              placeholder="https://"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setUrl(event.target.value)}
            />
          </>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block loading={busy}>
          Sugerir
        </Button>
      </form>
    </Sheet>
  );
}

const OTHER = DECIDE_OTHER;
const LATER = DECIDE_LATER;

export function DecideSheet({
  open,
  onOpenChange,
  supabase,
  detail,
  onDecided,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  detail: ClubMeetingDetail;
  onDecided: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const options = useMemo(() => sortMeetingOptions(detail.options), [detail.options]);
  const times = options.filter((option) => option.kind === "time");
  const places = options.filter((option) => option.kind === "place");
  const [time, setTime] = useState<string>(() => leadingMeetingOption(detail.options, "time")?.id || OTHER);
  const [place, setPlace] = useState<string>(() => leadingMeetingOption(detail.options, "place")?.id || LATER);
  const [date, setDate] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [placeUrl, setPlaceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOnOpen(open, () => {
    setTime(leadingMeetingOption(detail.options, "time")?.id || OTHER);
    setPlace(leadingMeetingOption(detail.options, "place")?.id || LATER);
    setDate("");
    setPlaceName("");
    setPlaceUrl("");
    setError("");
  });
  const timeChoice = time === OTHER || times.some((option) => option.id === time) ? time : OTHER;
  const placeChoice =
    place === OTHER || place === LATER || places.some((option) => option.id === place) ? place : LATER;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const checked = meetingDecision(detail.options, {
      time: timeChoice,
      place: placeChoice,
      startsAt: timeChoice === OTHER ? fromLocalInputValue(date) : null,
      placeName,
      placeUrl,
    });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const meeting = await decideMeeting(supabase, detail.meeting.id, checked.decision);
      onOpenChange(false);
      onDecided(meeting);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível marcar o encontro."));
    } finally {
      setBusy(false);
    }
  }

  const check = <Check aria-hidden className="size-5 text-accent-text" strokeWidth={2.4} />;
  const votes = meetingDecisionVotesLabel;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Decidir data e lugar" description={detail.meeting.label}>
      <form onSubmit={submit} className="space-y-6 pt-1">
        <DiscardGuard value={{ time, place, date, placeName, placeUrl }} />
        <ListSection title="Data e hora">
          {times.map((option) => (
            <ListRow
              key={option.id}
              title={formatEventDate(option.starts_at!)}
              subtitle={votes(option.votes)}
              selected={timeChoice === option.id}
              trailing={timeChoice === option.id ? check : undefined}
              onClick={() => setTime(option.id)}
            />
          ))}
          <ListRow
            title="Outra data"
            selected={timeChoice === OTHER}
            trailing={timeChoice === OTHER ? check : undefined}
            onClick={() => setTime(OTHER)}
          />
        </ListSection>
        {timeChoice === OTHER && <DateField label="Data e hora" value={date} onChange={setDate} />}

        <ListSection title={detail.meeting.mode === "online" ? "Onde" : "Lugar"}>
          {places.map((option) => (
            <ListRow
              key={option.id}
              title={option.location_name}
              subtitle={votes(option.votes)}
              selected={placeChoice === option.id}
              trailing={placeChoice === option.id ? check : undefined}
              onClick={() => setPlace(option.id)}
            />
          ))}
          <ListRow
            title="Outro lugar"
            selected={placeChoice === OTHER}
            trailing={placeChoice === OTHER ? check : undefined}
            onClick={() => setPlace(OTHER)}
          />
          <ListRow
            title="Definir depois"
            selected={placeChoice === LATER}
            trailing={placeChoice === LATER ? check : undefined}
            onClick={() => setPlace(LATER)}
          />
        </ListSection>
        {placeChoice === OTHER && (
          <div className="space-y-4">
            <PlaceFields
              mode={detail.meeting.mode}
              name={placeName}
              url={placeUrl}
              onName={setPlaceName}
              onUrl={setPlaceUrl}
            />
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" block loading={busy}>
          Marcar encontro
        </Button>
      </form>
    </Sheet>
  );
}

export function CancelMeetingSheet({
  open,
  onOpenChange,
  supabase,
  meeting,
  withdraw,
  onCancelled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: DataSupabaseClient;
  meeting: ClubMeeting & { label: string };
  withdraw: boolean;
  onCancelled: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOnOpen(open, () => {
    setReason("");
    setError("");
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const cancelled = await cancelMeeting(supabase, meeting.id, reason);
      onOpenChange(false);
      onCancelled(cancelled);
    } catch (failure) {
      setError(errorText(failure, "Não foi possível cancelar o encontro."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={withdraw ? "Retirar proposta" : "Cancelar encontro"}
      description={meeting.label}
    >
      <form onSubmit={submit} className="space-y-4 pt-1">
        <DiscardGuard value={reason} />
        <p className="px-1 text-subhead text-label-2">
          {withdraw
            ? "A proposta sai da lista do clube. Não dá para desfazer."
            : meeting.status === "scheduled"
              ? "O clube é avisado, e quem já tinha respondido recebe uma notificação. Não dá para desfazer."
              : "O clube é avisado. Não dá para desfazer."}
        </p>
        <TextArea
          label="Motivo (opcional)"
          value={reason}
          maxLength={280}
          onChange={(event) => setReason(event.target.value)}
          hint={`${reason.length} de 280`}
          className="min-h-20"
        />
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" variant="destructive" block loading={busy}>
          {withdraw ? "Retirar proposta" : "Cancelar encontro"}
        </Button>
      </form>
    </Sheet>
  );
}

export function RsvpReasonSheet({
  status,
  initial,
  onOpenChange,
  onSave,
}: {
  status: RsvpStatus | null;
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSave: (status: RsvpStatus, reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<RsvpStatus>("maybe");
  const [loadedFor, setLoadedFor] = useState<RsvpStatus | null>(null);
  if (status !== loadedFor) {
    setLoadedFor(status);
    if (status) {
      setShown(status);
      setReason(initial);
    }
  }
  const prompt = rsvpReasonPrompt(shown);
  const title = prompt.title;
  return (
    <Sheet
      open={Boolean(status)}
      onOpenChange={onOpenChange}
      title={title}
      description={`Sua resposta: ${RSVP_LABELS[shown]}. A justificativa é opcional.`}
    >
      <form
        className="space-y-4 pt-1"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          const saved = await onSave(shown, reason);
          setBusy(false);
          if (saved) onOpenChange(false);
        }}
      >
        <TextArea
          label="Justificativa"
          value={reason}
          maxLength={RSVP_REASON_MAX_LENGTH}
          placeholder={prompt.placeholder}
          onChange={(event) => setReason(event.target.value)}
          hint={`${reason.length} de ${RSVP_REASON_MAX_LENGTH} · aparece na lista de presença`}
          className="min-h-24"
        />
        <DiscardGuard value={reason} />
        <div className="grid grid-cols-2 gap-2">
          <SheetClose asChild>
            <Button variant="gray">Agora não</Button>
          </SheetClose>
          <Button type="submit" loading={busy}>
            Salvar
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
