import { useEffect, useRef, useState, type RefObject } from 'react';
import { View } from 'react-native';
import { useFavorite, useFavoriteActions, useGameRegistros, useRegistroActions } from '@clube-do-jogo/client';
import {
  canWant,
  chooseDate,
  choosesResult,
  dateChoice,
  dateChoiceLabels,
  DIARY_VISIBILITY_LABELS,
  formatPartialDate,
  GAME_STATUS_LABELS,
  isOpenRegistro,
  LOG_REVIEW_MAX_LENGTH,
  registroLabels,
  startLostNotice,
  todayISO,
  type DateChoice,
  type DiaryVisibility,
  type GameLog,
  type PartialDate,
  type RegistroForm,
} from '@clube-do-jogo/domain';
import { gameHref } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Chip, ChipRow, Segmented } from '@/ui/controls';
import { TextArea } from '@/ui/fields';
import { LikeButton } from '@/ui/like';
import { ListRow, ListSection } from '@/ui/list';
import { Poster } from '@/ui/media';
import { confirm } from '@/ui/overlayStore';
import { RatingInput } from '@/ui/rating';
import { Sheet } from '@/ui/sheet';
import { closeRegistroSheet, openRegistroSheet, registroSheet, type RegistroDraft, type RegistroGame } from './registro-store';
import { RegistroActions, RegistroRow } from './registros';
import { useGameActions } from './use-game-actions';

const CHOICES: DateChoice[] = ['today', 'yesterday', 'day', 'month', 'year', 'none'];
const VISIBILITY = Object.keys(DIARY_VISIBILITY_LABELS) as DiaryVisibility[];

function WhenField({ label, value, today, onChange, notice }: { label: string; value: PartialDate | null; today: string; onChange: (value: PartialDate | null) => void; notice?: string | null }) {
  const choice = dateChoice(value, today);
  return (
    <View className="px-4 py-2.5">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-body">{label}</Text>
        <Text className="text-body text-label-2">{value ? formatPartialDate(value, today) : dateChoiceLabels.none}</Text>
      </View>
      <View className="mt-2">
        <ChipRow label={label}>
          {CHOICES.map((c) => (
            <Chip key={c} role="radio" label={dateChoiceLabels[c]} selected={c === choice} onPress={() => onChange(chooseDate(c, value, today))} />
          ))}
        </ChipRow>
      </View>
      {notice ? <Text className="mt-1.5 text-footnote text-label-2">{notice}</Text> : null}
    </View>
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
  const registro = before.registros.find(({ id }) => id === form.id);
  const open = form.status !== null && isOpenRegistro({ status_after: form.status });
  const dropped = form.status === 'abandoned';
  const written = Boolean(form.review.trim());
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
      {error ? (
        <View accessibilityRole="alert" className="rounded-control bg-sys-red/15 px-4 py-3">
          <Text className="text-subhead text-sys-red">{error}</Text>
        </View>
      ) : null}
      <ListSection>
        {!closing ? <WhenField label={registroLabels.started} value={form.start} today={today} onChange={(start) => change({ start })} /> : null}
        {!open ? <WhenField label={dropped ? registroLabels.dropped : registroLabels.finished} value={form.end} today={today} onChange={(end) => change({ end })} notice={startLostNotice(form, today)} /> : null}
        {choosesResult(form) ? (
          <ListRow
            title={registroLabels.result}
            trailing={
              <Segmented
                label={registroLabels.result}
                value={form.status ?? ''}
                onChange={(status) => status && change({ status: status as 'finished' | 'completed' })}
                options={(['finished', 'completed'] as const).map((value) => ({ value, label: GAME_STATUS_LABELS[value] }))}
              />
            }
          />
        ) : null}
        <View className="min-h-14 flex-row items-center justify-between gap-x-3 py-1 pl-4 pr-2">
          <Text className="text-body">{registroLabels.rating}</Text>
          <RatingInput label={registroLabels.rating} value={form.rating} onChange={(rating) => change({ rating })} />
        </View>
      </ListSection>
      <View>
        <View className="mb-1.5 flex-row items-center justify-between px-4">
          <Text className="text-footnote font-medium text-label-2">{dropped ? registroLabels.dropReview : registroLabels.review}</Text>
          {written ? <Chip label="Contém spoiler" selected={form.spoiler} onPress={() => change({ spoiler: !form.spoiler })} /> : null}
        </View>
        <TextArea value={form.review} onChangeText={(review) => change({ review })} maxLength={LOG_REVIEW_MAX_LENGTH} placeholder="Opcional" />
      </View>
      <ListSection>
        <ListRow
          title={registroLabels.visibility}
          trailing={DIARY_VISIBILITY_LABELS[form.visibility]}
          menu={VISIBILITY.map((visibility) => ({ title: DIARY_VISIBILITY_LABELS[visibility], checked: visibility === form.visibility, onPress: () => change({ visibility }) }))}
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
