"use client";

import { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Check } from "lucide-react";
import {
  RSVP_LABELS,
  RSVP_REASON_MAX_LENGTH,
  leadingMeetingOption,
  sortMeetingOptions,
} from "@clube-do-jogo/domain/meetings";
import { Button } from "@/components/ui/button";
import { Notice, TextArea } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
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
  type MeetingChanges,
  type MeetingMode,
  type RsvpStatus,
} from "@/lib/meetings";
import { formatEventDate, fromLocalInputValue, toLocalInputValue } from "@/lib/when";

const MODE_OPTIONS = [
  { value: "in_person", label: MEETING_MODE_LABELS.in_person },
  { value: "online", label: MEETING_MODE_LABELS.online },
] as const;

/** Earliest value of the date fields: now, to the minute. */
const minDate = () => toLocalInputValue(new Date());

function placeLabels(mode: MeetingMode) {
  return mode === "online"
    ? { name: "Onde (opcional)", namePlaceholder: "Discord do clube", url: "Link da chamada (opcional)" }
    : { name: "Lugar (opcional)", namePlaceholder: "Café, casa de alguém…", url: "Link do mapa (opcional)" };
}

function DateField({
  label,
  value,
  onChange,
  hint,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: React.ReactNode;
  required?: boolean;
}) {
  return (
    <TextField
      label={label}
      type="datetime-local"
      value={value}
      min={minDate()}
      required={required}
      onChange={(event) => onChange(event.target.value)}
      hint={hint}
      className="tabular [color-scheme:inherit]"
    />
  );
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
  const labels = placeLabels(mode);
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

/**
 * New meeting. An admin creates it (with a date it is already scheduled; without one the club suggests and
 * votes). A member sends a proposal that an admin approves; its date and place become the first suggestions.
 */
export function MeetingCreateSheet({
  open,
  onOpenChange,
  supabase,
  clubId,
  manager,
  gameTitle,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: SupabaseClient;
  clubId: string;
  manager: boolean;
  /** Game of the open cycle, for the default title. */
  gameTitle?: string | null;
  onCreated: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<MeetingMode>("in_person");
  const [date, setDate] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [placeUrl, setPlaceUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const meeting = await createMeeting(supabase, clubId, {
        title,
        mode,
        notes,
        startsAt: fromLocalInputValue(date),
        placeName,
        placeUrl,
      });
      setTitle("");
      setDate("");
      setPlaceName("");
      setPlaceUrl("");
      setNotes("");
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
        <TextField
          label="Título (opcional)"
          value={title}
          maxLength={120}
          placeholder={gameTitle ? `Encontro de ${gameTitle}` : "Encontro do clube"}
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

/**
 * Edit: title, format and notes always; date and place only for a scheduled meeting and an admin (that
 * change notifies the club and marks the meeting as "alterado").
 */
export function MeetingEditSheet({
  open,
  onOpenChange,
  supabase,
  meeting,
  reschedule,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: SupabaseClient;
  meeting: ClubMeeting & { label: string };
  /** Date and place can be changed too. */
  reschedule: boolean;
  onSaved: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const [title, setTitle] = useState(meeting.title || "");
  const [mode, setMode] = useState<MeetingMode>(meeting.mode);
  const [date, setDate] = useState(toLocalInputValue(meeting.starts_at));
  const [placeName, setPlaceName] = useState(meeting.location_name || "");
  const [placeUrl, setPlaceUrl] = useState(meeting.location_url || "");
  const [notes, setNotes] = useState(meeting.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Each opening starts from the meeting as it is now (it may have changed while the sheet was closed).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(meeting.title || "");
      setMode(meeting.mode);
      setDate(toLocalInputValue(meeting.starts_at));
      setPlaceName(meeting.location_name || "");
      setPlaceUrl(meeting.location_url || "");
      setNotes(meeting.notes || "");
      setError("");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const changes: MeetingChanges = {};
    if (title.trim() !== (meeting.title || "")) changes.title = title.trim() || null;
    if (mode !== meeting.mode) changes.mode = mode;
    if (notes.trim() !== (meeting.notes || "")) changes.notes = notes.trim() || null;
    if (reschedule) {
      const startsAt = fromLocalInputValue(date);
      if (startsAt && startsAt !== (meeting.starts_at ? new Date(meeting.starts_at).toISOString() : null))
        changes.starts_at = startsAt;
      if (placeName.trim() !== (meeting.location_name || "")) changes.location_name = placeName.trim() || null;
      if (placeUrl.trim() !== (meeting.location_url || "")) changes.location_url = placeUrl.trim() || null;
    }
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
        <TextField
          label="Título (opcional)"
          value={title}
          maxLength={120}
          placeholder={meeting.label}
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

/** A new suggestion for the poll: a date and time, or a place. Whoever suggests already counts as "posso". */
export function SuggestOptionSheet({
  kind,
  onOpenChange,
  supabase,
  meeting,
  onAdded,
}: {
  /** Null keeps the sheet closed. */
  kind: "time" | "place" | null;
  onOpenChange: (open: boolean) => void;
  supabase: SupabaseClient;
  meeting: ClubMeeting;
  onAdded: () => void;
}) {
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Keeps the last kind on screen while the sheet animates out.
  const [shown, setShown] = useState<"time" | "place">("time");
  if (kind && kind !== shown) setShown(kind);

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

  const labels = placeLabels(meeting.mode);
  return (
    <Sheet
      open={Boolean(kind)}
      onOpenChange={onOpenChange}
      title={shown === "time" ? "Sugerir data e hora" : meeting.mode === "online" ? "Sugerir onde" : "Sugerir lugar"}
      description="Sua sugestão já conta como “posso”."
    >
      <form onSubmit={submit} className="space-y-4 pt-1">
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

const OTHER = "other";
const LATER = "later";

/**
 * The admin's decision: pick the date and the place among the suggestions (the most voted come selected)
 * or type them directly. The meeting becomes "marcado" and the club is notified.
 */
export function DecideSheet({
  open,
  onOpenChange,
  supabase,
  detail,
  onDecided,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supabase: SupabaseClient;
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
  // Each opening preselects the suggestions leading the poll at that moment.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTime(leadingMeetingOption(detail.options, "time")?.id || OTHER);
      setPlace(leadingMeetingOption(detail.options, "place")?.id || LATER);
      setError("");
    }
  }
  // A suggestion removed while the sheet is open falls back to typing.
  const timeChoice = time === OTHER || times.some((option) => option.id === time) ? time : OTHER;
  const placeChoice =
    place === OTHER || place === LATER || places.some((option) => option.id === place) ? place : LATER;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const startsAt = timeChoice === OTHER ? fromLocalInputValue(date) : null;
    if (timeChoice === OTHER && !startsAt) {
      setError("Escolha uma das datas sugeridas ou informe a data e a hora.");
      return;
    }
    if (placeChoice === OTHER && !placeName.trim()) {
      setError("Diga o nome do lugar, ou escolha “Definir depois”.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const meeting = await decideMeeting(supabase, detail.meeting.id, {
        timeOption: timeChoice === OTHER ? null : timeChoice,
        placeOption: placeChoice === OTHER || placeChoice === LATER ? null : placeChoice,
        startsAt,
        placeName: placeChoice === OTHER ? placeName : "",
        placeUrl: placeChoice === OTHER ? placeUrl : "",
      });
      onOpenChange(false);
      onDecided(meeting);
    } catch (reason) {
      setError(errorText(reason, "Não foi possível marcar o encontro."));
    } finally {
      setBusy(false);
    }
  }

  const check = <Check aria-hidden className="size-5 text-accent-text" strokeWidth={2.4} />;
  const votes = (count: number) => (count === 1 ? "1 pessoa pode" : `${count} pessoas podem`);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Decidir data e lugar" description={detail.meeting.label}>
      <form onSubmit={submit} className="space-y-6 pt-1">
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

/** Cancel (admin) or withdraw a pending proposal (its author), with an optional reason for the club. */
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
  supabase: SupabaseClient;
  meeting: ClubMeeting & { label: string };
  /** The author is withdrawing a proposal that was not approved yet. */
  withdraw: boolean;
  onCancelled: (meeting: ClubMeeting & { label: string }) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

/** The reason of an answer: optional for "Vou", suggested for "Talvez" and "Não vou" (up to 280 characters). */
export function RsvpReasonSheet({
  status,
  initial,
  onOpenChange,
  onSave,
}: {
  /** Null keeps the sheet closed. */
  status: RsvpStatus | null;
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSave: (status: RsvpStatus, reason: string) => Promise<boolean>;
}) {
  const [reason, setReason] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<RsvpStatus>("maybe");
  // Opening for an answer loads its reason; the last answer stays while the sheet animates out.
  const [loadedFor, setLoadedFor] = useState<RsvpStatus | null>(null);
  if (status !== loadedFor) {
    setLoadedFor(status);
    if (status) {
      setShown(status);
      setReason(initial);
    }
  }
  const title =
    shown === "going" ? "Algum recado?" : shown === "maybe" ? "O que falta para confirmar?" : "Quer dizer o motivo?";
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
          placeholder={
            shown === "going" ? "Levo o tabuleiro" : shown === "maybe" ? "Depende do trabalho" : "Estarei viajando"
          }
          onChange={(event) => setReason(event.target.value)}
          hint={`${reason.length} de ${RSVP_REASON_MAX_LENGTH} · aparece na lista de presença`}
          className="min-h-24"
        />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="gray" onClick={() => onOpenChange(false)}>
            Agora não
          </Button>
          <Button type="submit" loading={busy}>
            Salvar
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
