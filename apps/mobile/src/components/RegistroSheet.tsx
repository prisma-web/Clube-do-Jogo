import { useEffect, useRef, useState, type RefObject } from 'react';
import { View } from 'react-native';
import { useFavorite, useFavoriteActions, useGameRegistros, useRegistroActions } from '@clube-do-jogo/client';
import {
  canWant,
  chooseDate,
  cleanLogCriteria,
  choosesResult,
  dateChoice,
  dateChoiceLabels,
  DIARY_VISIBILITY_LABELS,
  formatPartialDate,
  GAME_STATUS_LABELS,
  isOpenRegistro,
  LOG_CRITERIA,
  LOG_PLATFORM_MAX_LENGTH,
  LOG_REVIEW_MAX_LENGTH,
  logCriteriaAverage,
  logPlatformChoices,
  registroLabels,
  startLostNotice,
  todayISO,
  type DateChoice,
  type DiaryVisibility,
  type GameLog,
  type PartialDate,
  type RatingDetails,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { gameHref } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { useRatingScale } from '@/lib/rating-scale';
import { Chip, Segmented } from '@/ui/controls';
import { Calendar, MonthPicker, YearPicker } from '@/ui/date-picker';
import { Disclosure } from '@/ui/disclosure';
import { TextArea, TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { LikeButton } from '@/ui/like';
import { ListRow, ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { confirm } from '@/ui/overlayStore';
import { Popover } from '@/ui/popover';
import { RatingInput, Stars } from '@/ui/rating';
import { RowSelect } from '@/ui/select';
import { Sheet, useDiscardGuard } from '@/ui/sheet';
import { closeRegistroSheet, openRegistroSheet, registroSheet, type RegistroDraft, type RegistroGame } from './registro-store';
import { RegistroActions, RegistroRow } from './registros';
import { useGameActions } from './use-game-actions';
import { bounded, FEW_MAX } from '@/ui/bounded';

const OTHER_PLATFORM = 'outra';
const VISIBILITY_OPTIONS = (Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[]).map((value) => ({ value, label: DIARY_VISIBILITY_LABELS[value] }));

function PickedChip({ choice, selected, value, today, onChange }: { choice: 'day' | 'month' | 'year'; selected: boolean; value: PartialDate | null; today: string; onChange: (value: PartialDate) => void }) {
  const [open, setOpen] = useState(false);
  const draft = chooseDate(choice, value, today) ?? { date: today, precision: choice };
  const pick = (date: string) => {
    onChange({ date, precision: choice });
    setOpen(false);
  };
  const props = { value: draft.date, today, onPick: pick };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && choice !== 'day') onChange(draft);
      }}
      label={dateChoiceLabels[choice]}
      content={choice === 'day' ? <Calendar value={draft.date} max={today} onPick={pick} /> : choice === 'month' ? <MonthPicker {...props} /> : <YearPicker {...props} />}
    >
      <Chip role="radio" label={dateChoiceLabels[choice]} selected={selected} onPress={() => setOpen(true)} />
    </Popover>
  );
}

function WhenField({ label, value, today, onChange, defaultOpen, notice }: { label: string; value: PartialDate | null; today: string; onChange: (value: PartialDate | null) => void; defaultOpen?: boolean; notice?: string | null }) {
  const current = dateChoice(value, today);
  const shown = value && current !== 'today' && current !== 'yesterday' ? formatPartialDate(value, today) : dateChoiceLabels[current];
  return (
    <View>
      <Disclosure defaultOpen={defaultOpen} triggerClassName="min-h-12 px-4" contentClassName="px-4 pb-3.5" summary={<Text className="text-body">{label}</Text>} meta={<Text className="text-body">{shown}</Text>}>
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
          {bounded(Object.keys(dateChoiceLabels) as DateChoice[], FEW_MAX).map((choice) =>
            choice === 'day' || choice === 'month' || choice === 'year' ? (
              <PickedChip key={choice} choice={choice} selected={choice === current} value={value} today={today} onChange={onChange} />
            ) : (
              <Chip key={choice} role="radio" label={dateChoiceLabels[choice]} selected={choice === current} onPress={() => onChange(chooseDate(choice, value, today))} />
            ),
          )}
        </View>
      </Disclosure>
      {notice ? (
        <Text accessibilityRole="alert" className="px-4 pb-3 text-footnote text-sys-orange">
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

function Criteria({ details, onChange }: { details: RatingDetails | null; onChange: (details: RatingDetails | null, average: number | null) => void }) {
  const average = logCriteriaAverage(details);
  return (
    <Disclosure triggerClassName="min-h-11 px-4" contentClassName="px-4 pb-2" summary={<Text className="text-body">Notas por critério</Text>} meta={<Stars rating={average} size="sm" />}>
      {LOG_CRITERIA.map(({ key, label }) => (
        <View key={key} className="min-w-0 flex-row items-center justify-between gap-2">
          <Text numberOfLines={1} className="w-[4.75rem] shrink-0 text-subhead text-label-2">
            {label}
          </Text>
          <RatingInput
            compact
            label={label}
            value={details?.[key] ?? null}
            onChange={(rating) => {
              const next = cleanLogCriteria({ ...details, [key]: rating });
              onChange(next, logCriteriaAverage(next));
            }}
          />
        </View>
      ))}
    </Disclosure>
  );
}

function PlatformRows({ game, value, onChange }: { game: RegistroGame; value: string | null; onChange: (value: string | null) => void }) {
  const { options, custom } = logPlatformChoices({ gamePlatforms: game.platforms, owned: [], current: value });
  const [writing, setWriting] = useState(Boolean(custom));
  return (
    <>
      <ListRow
        title={registroLabels.platform}
        trailing={
          <RowSelect
            label={registroLabels.platform}
            value={writing ? OTHER_PLATFORM : (value ?? '')}
            options={[{ value: '', label: 'Nenhuma' }, ...options.map((option) => ({ value: option, label: option })), { value: OTHER_PLATFORM, label: 'Outra' }]}
            onValueChange={(next) => {
              setWriting(next === OTHER_PLATFORM);
              onChange(next === OTHER_PLATFORM ? null : next || null);
            }}
          />
        }
      />
      {writing ? (
        <View className="p-3">
          <TextField label="Qual plataforma?" autoFocus={!value} value={value ?? ''} onChangeText={(text) => onChange(text || null)} maxLength={LOG_PLATFORM_MAX_LENGTH} autoComplete="off" />
        </View>
      ) : null}
    </>
  );
}

function RegistroFormFields({ draft, onSave, onRemove, saveRef }: { draft: RegistroDraft; onSave: (form: RegistroForm, favorite: boolean | undefined) => void; onRemove: (registro: GameLog) => void; saveRef: RefObject<() => void> }) {
  const { game, before, closing, error } = draft;
  const [form, setForm] = useState(draft.form);
  const change = (next: Partial<RegistroForm>) => setForm((current) => ({ ...current, ...next }));
  const savedFavorite = useFavorite(game.id).data;
  const [favoriteChoice, setFavoriteChoice] = useState(draft.favorite);
  const favorite = favoriteChoice ?? savedFavorite ?? false;
  const [today] = useState(() => todayISO());
  const [scale] = useRatingScale();
  const registro = before.registros.find(({ id }) => id === form.id);
  const open = form.status !== null && isOpenRegistro({ status_after: form.status });
  const dropped = form.status === 'abandoned';
  const written = Boolean(form.review.trim());
  useDiscardGuard({ review: form.review.trim() });
  useEffect(() => {
    saveRef.current = () => onSave({ ...form, spoiler: written && form.spoiler }, favoriteChoice === savedFavorite ? undefined : favoriteChoice);
  });
  return (
    <View className="gap-4 pb-2">
      <View className="min-w-0 flex-row items-center gap-3">
        <Press
          feedback="none"
          label={game.title}
          onPress={() => {
            closeRegistroSheet();
            go(gameHref(game.id));
          }}
          className="min-w-0 flex-1 flex-row items-center gap-3"
        >
          <Poster src={game.image_url} title={game.title} thumb width={44} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={2} className="text-headline">
              {game.title}
            </Text>
            {game.release_year ? <Text className="tabular text-footnote text-label-2">{game.release_year}</Text> : null}
          </View>
        </Press>
        <LikeButton liked={favorite} onLikedChange={setFavoriteChoice} className="size-11 items-center justify-center rounded-full bg-fill-3" />
      </View>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <ListSection>
        {!closing ? <WhenField label={registroLabels.started} value={form.start} today={today} onChange={(start) => change({ start })} /> : null}
        {!open ? <WhenField label={dropped ? registroLabels.dropped : registroLabels.finished} value={form.end} today={today} onChange={(end) => change({ end })} defaultOpen={closing} notice={startLostNotice(form, today)} /> : null}
        {choosesResult(form) ? (
          <ListRow
            title={registroLabels.result}
            trailing={
              <Segmented
                label={registroLabels.result}
                size="sm"
                value={form.status ?? ''}
                onChange={(status) => status && change({ status: status as 'finished' | 'completed' })}
                options={(['finished', 'completed'] as const).map((value) => ({ value, label: GAME_STATUS_LABELS[value] }))}
              />
            }
          />
        ) : null}
        <View className={`min-h-14 gap-x-3 py-1 pl-4 pr-2 ${scale === 5 ? 'flex-row items-center justify-between' : 'pt-3'}`}>
          <Text className="text-body">{registroLabels.rating}</Text>
          <RatingInput label={registroLabels.rating} value={form.rating} onChange={(rating) => change({ rating })} />
        </View>
      </ListSection>
      <TextArea
        label={dropped ? registroLabels.dropReview : registroLabels.review}
        action={written ? <Chip size="sm" label="Contém spoiler" selected={form.spoiler} onPress={() => change({ spoiler: !form.spoiler })} /> : <View className="h-7" />}
        value={form.review}
        onChangeText={(review) => change({ review })}
        maxLength={LOG_REVIEW_MAX_LENGTH}
        placeholder="Opcional"
      />
      <ListSection>
        <PlatformRows game={game} value={form.platform} onChange={(platform) => change({ platform })} />
        <ListRow title={registroLabels.visibility} trailing={<RowSelect label={registroLabels.visibility} value={form.visibility} options={VISIBILITY_OPTIONS} onValueChange={(visibility) => change({ visibility })} />} />
        <Criteria
          details={form.ratingDetails}
          onChange={(ratingDetails, average) => {
            const followed = !form.rating || form.rating === logCriteriaAverage(form.ratingDetails);
            change({ ratingDetails, ...(followed && { rating: average }) });
          }}
        />
      </ListSection>
      {registro && !closing ? (
        <ListSection>
          <ListRow
            destructive
            chevron={false}
            title={registroLabels.remove}
            onPress={async () => {
              if (!registro.review || (await confirm({ title: 'Apagar registro?', message: 'A resenha também será apagada.', confirm: 'Apagar', destructive: true }))) onRemove(registro);
            }}
          />
        </ListSection>
      ) : null}
    </View>
  );
}

function GameMoment({ game }: { game: RegistroGame }) {
  const registros = useGameRegistros(game.id);
  const { want, edit } = useGameActions();
  const status = registros.data?.status ?? null;
  const latest = registros.data?.registros[0];
  return (
    <View className="gap-4 pb-2">
      <View className="min-w-0 flex-row items-center gap-3">
        <Poster src={game.image_url} title={game.title} thumb width={48} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={2} className="text-headline">
            {game.title}
          </Text>
          <Text className="min-h-[1.125rem] text-footnote text-label-2">{status ? GAME_STATUS_LABELS[status] : game.release_year}</Text>
        </View>
      </View>
      <View className="min-h-11">{registros.data ? <RegistroActions game={game} registros={registros.data} onRun={(action) => !action.opensForm && closeRegistroSheet()} /> : null}</View>
      {registros.data && canWant(status) ? (
        <Button
          variant={status ? 'tinted' : 'gray'}
          block
          title={status ? `Tirar de ${GAME_STATUS_LABELS.want}` : GAME_STATUS_LABELS.want}
          onPress={() => {
            closeRegistroSheet();
            void want(game, !status);
          }}
        />
      ) : null}
      {latest ? (
        <ListSection>
          <RegistroRow registro={latest} onOpen={() => void edit(game, latest)} />
        </ListSection>
      ) : null}
    </View>
  );
}

export function RegistroSheet() {
  const { open, step, seq } = registroSheet.useValue();
  const { saveForm, remove } = useRegistroActions();
  const { setFavorite } = useFavoriteActions();
  const form = step.kind === 'form' ? step : null;
  const save = useRef(() => {});
  return (
    <Sheet
      open={open}
      onClose={closeRegistroSheet}
      title={form?.title ?? 'Registrar um jogo'}
      cancel={Boolean(form)}
      trailing={form ? <Button size="sm" title="Salvar" onPress={() => save.current()} /> : undefined}
    >
      {form ? (
        <RegistroFormFields
          key={seq}
          draft={form}
          saveRef={save}
          onSave={(next, favorite) => {
            closeRegistroSheet();
            saveForm(form.game.id, next, form.before, {
              onFail: (error) => openRegistroSheet({ ...form, form: next, favorite, error }),
            });
            if (favorite !== undefined) void setFavorite(form.game, favorite, { quiet: true });
          }}
          onRemove={(registro) => {
            closeRegistroSheet();
            remove(form.game.id, registro, form.before);
          }}
        />
      ) : step.kind === 'moment' ? (
        <GameMoment key={step.game.id} game={step.game} />
      ) : (
        <View className="py-6">
          <Text className="text-center text-subhead text-label-2">Escolha um jogo na busca para registrar.</Text>
        </View>
      )}
    </Sheet>
  );
}
