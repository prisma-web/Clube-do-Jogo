import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useClientSession } from '@clube-do-jogo/client';
import { addMeetingOption, cancelMeeting, createMeeting, decideMeeting, errorText, updateMeeting, type LabelledMeeting } from '@clube-do-jogo/data';
import {
  DECIDE_LATER,
  DECIDE_OTHER,
  defaultMeetingGame,
  leadingMeetingOption,
  MEETING_MODE_LABELS,
  MEETING_MODES,
  meetingDecision,
  meetingDecisionVotesLabel,
  meetingEditChanges,
  meetingGameChoices,
  meetingGameLabels,
  meetingGameOf,
  meetingLabel,
  meetingPlaceLabels,
  RSVP_LABELS,
  RSVP_REASON_MAX_LENGTH,
  rsvpReasonPrompt,
  sortMeetingOptions,
  type ClubCycle,
  type ClubMeetingDetail,
  type MeetingGame,
  type MeetingMode,
  type RsvpStatus,
} from '@clube-do-jogo/domain';
import { formatEventDate, fromLocalInputValue, toLocalInputValue } from '@clube-do-jogo/domain/when';
import { haptic, Icon, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Segmented } from '@/ui/controls';
import { TextArea, TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { ListRow, ListSection } from '@/ui/list';
import { Sheet } from '@/ui/sheet';
import { DateTimeField, useDateTime } from '@/ui/date-time-field';
import { bounded, FEW_MAX } from '@/ui/bounded';
import { writer } from './pieces';

const MODE_OPTIONS = MEETING_MODES.map((value) => ({ value, label: MEETING_MODE_LABELS[value] }));

function useReset(open: boolean, reset: () => void) {
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }
}

const future = (required?: boolean) => ({ required, min: toLocalInputValue(new Date()) });

function FutureField({ label, date, hint, required, shown }: { label: string; date: ReturnType<typeof useDateTime>; hint?: string; required?: boolean; shown: boolean }) {
  return <DateTimeField label={label} {...date.field} hint={hint} min={toLocalInputValue(new Date())} error={shown ? date.error(future(required)) || undefined : undefined} />;
}

function ModeField({ value, onChange }: { value: MeetingMode; onChange: (mode: MeetingMode) => void }) {
  return (
    <View>
      <Text className="mb-1.5 px-1 text-footnote font-medium text-label-2">Formato</Text>
      <Segmented label="Formato do encontro" value={value} onChange={onChange} options={MODE_OPTIONS} block />
    </View>
  );
}

function PlaceFields({ mode, name, url, onName, onUrl }: { mode: MeetingMode; name: string; url: string; onName: (value: string) => void; onUrl: (value: string) => void }) {
  const labels = meetingPlaceLabels(mode);
  return (
    <>
      <TextField label={labels.name} value={name} maxLength={160} placeholder={labels.namePlaceholder} onChangeText={onName} />
      <TextField label={labels.url} value={url} maxLength={500} placeholder="https://" keyboardType="url" autoCapitalize="none" autoCorrect={false} spellCheck={false} onChangeText={onUrl} />
    </>
  );
}

type MeetingCycle = Pick<ClubCycle, 'id' | 'month' | 'game'> | null | undefined;

function gamePlaceholder(game: MeetingGame | null, cycle: MeetingCycle) {
  return meetingLabel({ title: null, awaiting_next_cycle: game === 'next' }, game === 'current' ? cycle?.game?.title : null);
}

function GameChoice({ value, cycle, onChange }: { value: MeetingGame | null; cycle: MeetingCycle; onChange: (game: MeetingGame) => void }) {
  const check = <Icon name="check" size={20} color="accent-text" strokeWidth={2.4} />;
  return (
    <ListSection title={meetingGameLabels.section}>
      {bounded(meetingGameChoices(Boolean(cycle?.id)), FEW_MAX).map((game) => (
        <ListRow
          key={game}
          title={meetingGameLabels.choices[game]}
          subtitle={game === 'current' ? cycle?.game?.title : game === 'next' ? meetingGameLabels.nextHint : undefined}
          selected={value === game}
          trailing={value === game ? check : undefined}
          onPress={() => {
            haptic.tick();
            onChange(game);
          }}
        />
      ))}
    </ListSection>
  );
}

export function MeetingCreateSheet({ open, onClose, clubId, manager, cycle, onCreated }: { open: boolean; onClose: () => void; clubId: string; manager: boolean; cycle: MeetingCycle; onCreated: (meeting: LabelledMeeting) => void }) {
  const session = useClientSession();
  const [title, setTitle] = useState('');
  const [pickedGame, setPickedGame] = useState<MeetingGame | null>(null);
  const [mode, setMode] = useState<MeetingMode>('in_person');
  const date = useDateTime('');
  const [placeName, setPlaceName] = useState('');
  const [placeUrl, setPlaceUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const startsAt = fromLocalInputValue(date.value);
  const game = pickedGame ?? defaultMeetingGame(startsAt, cycle?.id ? cycle.month : null);
  useReset(open, () => {
    setTitle('');
    setPickedGame(null);
    setMode('in_person');
    date.reset('');
    setPlaceName('');
    setPlaceUrl('');
    setNotes('');
    setError('');
    setChecked(false);
  });

  async function submit() {
    setChecked(true);
    if (date.error(future())) return;
    setBusy(true);
    setError('');
    try {
      const meeting = await createMeeting(writer(session), clubId, { title, mode, notes, startsAt, placeName, placeUrl, game });
      haptic.done();
      onClose();
      onCreated(meeting);
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível criar o encontro.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={manager ? 'Novo encontro' : 'Propor encontro'} description={manager ? undefined : 'Um administrador aprova a proposta.'} dirty={!!(title || date.touched || placeName || placeUrl || notes || pickedGame || mode !== 'in_person')} size="full">
      <View className="gap-4 pt-1">
        <TextField label="Título (opcional)" value={title} maxLength={120} placeholder={gamePlaceholder(game, cycle)} onChangeText={setTitle} />
        <ModeField value={mode} onChange={setMode} />
        <FutureField
          label={manager ? 'Data e hora (opcional)' : 'Sugestão de data (opcional)'}
          date={date}
          shown={checked}
          hint={manager ? 'Com data, o encontro já fica marcado. Sem data, o clube sugere e vota.' : 'Vira a primeira sugestão da enquete.'}
        />
        <GameChoice value={game} cycle={cycle} onChange={setPickedGame} />
        <PlaceFields mode={mode} name={placeName} url={placeUrl} onName={setPlaceName} onUrl={setPlaceUrl} />
        <TextArea label="Observações (opcional)" value={notes} maxLength={2000} onChangeText={setNotes} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button block loading={busy} title={manager ? (date.value ? 'Marcar encontro' : 'Criar encontro') : 'Enviar proposta'} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

export function MeetingEditSheet({ open, onClose, meeting, cycle, reschedule, onSaved }: { open: boolean; onClose: () => void; meeting: LabelledMeeting; cycle: MeetingCycle; reschedule: boolean; onSaved: (meeting: LabelledMeeting) => void }) {
  const session = useClientSession();
  const initialGame = meetingGameOf(meeting, cycle?.id ?? null);
  const [title, setTitle] = useState(meeting.title || '');
  const [game, setGame] = useState<MeetingGame | null>(initialGame);
  const [mode, setMode] = useState<MeetingMode>(meeting.mode);
  const date = useDateTime(toLocalInputValue(meeting.starts_at));
  const [placeName, setPlaceName] = useState(meeting.location_name || '');
  const [placeUrl, setPlaceUrl] = useState(meeting.location_url || '');
  const [notes, setNotes] = useState(meeting.notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  useReset(open, () => {
    setTitle(meeting.title || '');
    setGame(initialGame);
    setMode(meeting.mode);
    date.reset(toLocalInputValue(meeting.starts_at));
    setPlaceName(meeting.location_name || '');
    setPlaceUrl(meeting.location_url || '');
    setNotes(meeting.notes || '');
    setError('');
    setChecked(false);
  });
  const dirty = title !== (meeting.title || '') || game !== initialGame || mode !== meeting.mode || date.value !== toLocalInputValue(meeting.starts_at) || placeName !== (meeting.location_name || '') || placeUrl !== (meeting.location_url || '') || notes !== (meeting.notes || '');

  async function submit() {
    setChecked(true);
    if (reschedule && date.error(future(true))) return;
    const changes = meetingEditChanges(meeting, { title, mode, notes, startsAt: fromLocalInputValue(date.value), placeName, placeUrl, game }, reschedule, initialGame);
    if (!Object.keys(changes).length) return onClose();
    setBusy(true);
    setError('');
    try {
      const saved = await updateMeeting(writer(session), meeting.id, changes);
      haptic.done();
      onClose();
      onSaved(saved);
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível salvar o encontro.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Editar encontro" dirty={dirty} size="full">
      <View className="gap-4 pt-1">
        <TextField label="Título (opcional)" value={title} maxLength={120} placeholder={game === initialGame ? meeting.label : gamePlaceholder(game, cycle)} onChangeText={setTitle} />
        <ModeField value={mode} onChange={setMode} />
        {reschedule ? (
          <>
            <FutureField label="Data e hora" date={date} required shown={checked} hint="Mudar a data ou o lugar avisa o clube e recomeça os lembretes." />
            <PlaceFields mode={mode} name={placeName} url={placeUrl} onName={setPlaceName} onUrl={setPlaceUrl} />
          </>
        ) : null}
        <GameChoice value={game} cycle={cycle} onChange={setGame} />
        <TextArea label="Observações (opcional)" value={notes} maxLength={2000} onChangeText={setNotes} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button block loading={busy} title="Salvar" onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

export function SuggestOptionSheet({ kind, onClose, meeting, onAdded }: { kind: 'time' | 'place' | null; onClose: () => void; meeting: LabelledMeeting; onAdded: () => void }) {
  const session = useClientSession();
  const date = useDateTime('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shown, setShown] = useState<'time' | 'place'>('time');
  if (kind && kind !== shown) setShown(kind);
  useReset(!!kind, () => {
    date.reset('');
    setName('');
    setUrl('');
    setError('');
  });

  async function submit() {
    const startsAt = fromLocalInputValue(date.value);
    const invalid = shown === 'time' ? date.error(future(true)) : '';
    if (shown === 'time' ? invalid || !startsAt : !name.trim()) {
      setError(shown === 'time' ? invalid || 'Escolha a data e a hora.' : 'Diga o nome do lugar.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await addMeetingOption(writer(session), meeting.id, shown === 'time' ? { kind: 'time', startsAt: startsAt! } : { kind: 'place', name, url });
      haptic.done();
      date.reset('');
      setName('');
      setUrl('');
      onClose();
      onAdded();
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível adicionar a sugestão.'));
    } finally {
      setBusy(false);
    }
  }

  const labels = meetingPlaceLabels(meeting.mode);
  return (
    <Sheet open={!!kind} onClose={onClose} title={shown === 'time' ? 'Sugerir data e hora' : labels.suggest} description="Sua sugestão já conta como “posso”." dirty={!!(date.touched || name || url)}>
      <View className="gap-4 pt-1">
        {shown === 'time' ? (
          <DateTimeField label="Data e hora" {...date.field} min={toLocalInputValue(new Date())} />
        ) : (
          <>
            <TextField label={meeting.mode === 'online' ? 'Onde' : 'Lugar'} value={name} maxLength={160} placeholder={labels.namePlaceholder} onChangeText={setName} />
            <TextField label={labels.url} value={url} maxLength={500} placeholder="https://" keyboardType="url" autoCapitalize="none" autoCorrect={false} spellCheck={false} onChangeText={setUrl} />
          </>
        )}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button block loading={busy} title="Sugerir" onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

export function DecideSheet({ open, onClose, detail, onDecided }: { open: boolean; onClose: () => void; detail: ClubMeetingDetail; onDecided: (meeting: LabelledMeeting) => void }) {
  const session = useClientSession();
  const options = useMemo(() => sortMeetingOptions(detail.options), [detail.options]);
  const times = options.filter((option) => option.kind === 'time');
  const places = options.filter((option) => option.kind === 'place');
  const [time, setTime] = useState<string>(() => leadingMeetingOption(detail.options, 'time')?.id || DECIDE_OTHER);
  const [place, setPlace] = useState<string>(() => leadingMeetingOption(detail.options, 'place')?.id || DECIDE_LATER);
  const date = useDateTime('');
  const [placeName, setPlaceName] = useState('');
  const [placeUrl, setPlaceUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useReset(open, () => {
    setTime(leadingMeetingOption(detail.options, 'time')?.id || DECIDE_OTHER);
    setPlace(leadingMeetingOption(detail.options, 'place')?.id || DECIDE_LATER);
    date.reset('');
    setPlaceName('');
    setPlaceUrl('');
    setError('');
  });
  const timeChoice = time === DECIDE_OTHER || times.some((option) => option.id === time) ? time : DECIDE_OTHER;
  const placeChoice = place === DECIDE_OTHER || place === DECIDE_LATER || places.some((option) => option.id === place) ? place : DECIDE_LATER;

  async function submit() {
    if (timeChoice === DECIDE_OTHER) {
      const invalid = date.error(future());
      if (invalid) return setError(invalid);
    }
    const checked = meetingDecision(detail.options, { time: timeChoice, place: placeChoice, startsAt: timeChoice === DECIDE_OTHER ? fromLocalInputValue(date.value) : null, placeName, placeUrl });
    if (!checked.ok) return setError(checked.error);
    setBusy(true);
    setError('');
    try {
      const meeting = await decideMeeting(writer(session), detail.meeting.id, checked.decision);
      haptic.done();
      onClose();
      onDecided(meeting);
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível marcar o encontro.'));
    } finally {
      setBusy(false);
    }
  }

  const check = <Icon name="check" size={20} color="accent-text" strokeWidth={2.4} />;
  const row = (id: string, title: string, subtitle: string | undefined, selected: boolean, pick: () => void) => (
    <ListRow
      key={id}
      title={title}
      subtitle={subtitle}
      selected={selected}
      trailing={selected ? check : undefined}
      onPress={() => {
        haptic.tick();
        pick();
      }}
    />
  );
  return (
    <Sheet open={open} onClose={onClose} title="Decidir data e lugar" description={detail.meeting.label} size="full">
      <View className="gap-6 pt-1">
        <ListSection title="Data e hora">
          {times.map((option) => row(option.id, formatEventDate(option.starts_at!), meetingDecisionVotesLabel(option.votes), timeChoice === option.id, () => setTime(option.id)))}
          {row(DECIDE_OTHER, 'Outra data', undefined, timeChoice === DECIDE_OTHER, () => setTime(DECIDE_OTHER))}
        </ListSection>
        {timeChoice === DECIDE_OTHER ? <DateTimeField label="Data e hora" {...date.field} min={toLocalInputValue(new Date())} /> : null}
        <ListSection title={detail.meeting.mode === 'online' ? 'Onde' : 'Lugar'}>
          {places.map((option) => row(option.id, option.location_name || '', meetingDecisionVotesLabel(option.votes), placeChoice === option.id, () => setPlace(option.id)))}
          {row(DECIDE_OTHER, 'Outro lugar', undefined, placeChoice === DECIDE_OTHER, () => setPlace(DECIDE_OTHER))}
          {row(DECIDE_LATER, 'Definir depois', undefined, placeChoice === DECIDE_LATER, () => setPlace(DECIDE_LATER))}
        </ListSection>
        {placeChoice === DECIDE_OTHER ? (
          <View className="gap-4">
            <PlaceFields mode={detail.meeting.mode} name={placeName} url={placeUrl} onName={setPlaceName} onUrl={setPlaceUrl} />
          </View>
        ) : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button block loading={busy} title="Marcar encontro" onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

export function CancelMeetingSheet({ open, onClose, meeting, withdraw, onCancelled }: { open: boolean; onClose: () => void; meeting: LabelledMeeting; withdraw: boolean; onCancelled: (meeting: LabelledMeeting) => void }) {
  const session = useClientSession();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useReset(open, () => {
    setReason('');
    setError('');
  });

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const cancelled = await cancelMeeting(writer(session), meeting.id, reason);
      haptic.warn();
      onClose();
      onCancelled(cancelled);
    } catch (failure) {
      setError(errorText(failure, 'Não foi possível cancelar o encontro.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={withdraw ? 'Retirar proposta' : 'Cancelar encontro'} description={meeting.label} dirty={!!reason}>
      <View className="gap-4 pt-1">
        <Text className="px-1 text-subhead text-label-2">
          {withdraw
            ? 'A proposta sai da lista do clube. Não dá para desfazer.'
            : meeting.status === 'scheduled'
              ? 'O clube é avisado, e quem já tinha respondido recebe uma notificação. Não dá para desfazer.'
              : 'O clube é avisado. Não dá para desfazer.'}
        </Text>
        <TextArea label="Motivo (opcional)" value={reason} maxLength={280} onChangeText={setReason} hint={`${reason.length} de 280`} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button variant="destructive" block loading={busy} title={withdraw ? 'Retirar proposta' : 'Cancelar encontro'} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

export function RsvpReasonSheet({ status, initial, onClose, onSave }: { status: RsvpStatus | null; initial: string; onClose: () => void; onSave: (status: RsvpStatus, reason: string) => Promise<boolean> }) {
  const [reason, setReason] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<RsvpStatus>('maybe');
  const [loadedFor, setLoadedFor] = useState<RsvpStatus | null>(null);
  if (status !== loadedFor) {
    setLoadedFor(status);
    if (status) {
      setShown(status);
      setReason(initial);
    }
  }
  const prompt = rsvpReasonPrompt(shown);
  return (
    <Sheet open={!!status} onClose={onClose} title={prompt.title} description={`Sua resposta: ${RSVP_LABELS[shown]}. A justificativa é opcional.`} dirty={reason !== initial}>
      <View className="gap-4 pt-1">
        <TextArea label="Justificativa" value={reason} maxLength={RSVP_REASON_MAX_LENGTH} placeholder={prompt.placeholder} onChangeText={setReason} hint={`${reason.length} de ${RSVP_REASON_MAX_LENGTH} · aparece na lista de presença`} />
        <View className="flex-row gap-2">
          <Button grow={1} variant="gray" title="Agora não" onPress={onClose} />
          <Button
            grow={1}
            loading={busy}
            title="Salvar"
            onPress={async () => {
              setBusy(true);
              const saved = await onSave(shown, reason);
              setBusy(false);
              if (saved) onClose();
            }}
          />
        </View>
      </View>
    </Sheet>
  );
}
