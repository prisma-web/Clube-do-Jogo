import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useClientSession, useClubSettings } from '@clube-do-jogo/client';
import { archiveClub, errorText, saveClubSettings, setClubArt, setClubPicture, type ClubMembership } from '@clube-do-jogo/data';
import {
  automaticClubArt,
  canArchiveClub,
  canManageClub,
  CLUB_CYCLE_DAYS_RANGE,
  CLUB_SETTINGS_DEFAULTS,
  CLUB_TIMEZONE_OPTIONS,
  CLUB_VOTE_LIMIT_RANGE,
  clubSettingsChanged,
  isClubArt,
  opensSecretVotes,
  secretVotingLabels,
  type ClubSettingsForm,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Switch } from '@/ui/controls';
import { Notice, RowNumber, Stepper } from '@/ui/form';
import { ListRow, ListSection } from '@/ui/list';
import { confirm, toast } from '@/ui/overlayStore';
import { RowSelect } from '@/ui/select';
import { Screen } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { CLUB_ARTS, ClubArtwork } from './club-art';
import { ClubCover, SELLS_PREMIUM, useClubLook, writer } from './pieces';

const ART_OPTIONS: Array<number | null> = [null, ...CLUB_ARTS.map((_, index) => index)];

function showError(error: unknown, fallback: string) {
  toast({ message: errorText(error, fallback), tone: 'error' });
}

function ClubPictureSettings({ club }: { club: ClubMembership }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const look = useClubLook(club);
  const [art, setArt] = useState<number | null | undefined>(undefined);
  const [removed, setRemoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const picture = removed ? null : look.picture;
  const hasPicture = !removed && !!look.pictureVersion;
  const chosenArt = art === undefined ? (isClubArt(look.art) ? look.art : null) : art;
  const automatic = automaticClubArt(club.id);
  const settle = () => queryClient.invalidateQueries({ queryKey: ['club-appearance'] });

  async function remove() {
    setBusy(true);
    try {
      await setClubPicture(writer(session), club.id, null);
      setRemoved(true);
      setChoosing(false);
      void settle();
      toast({ message: 'Foto removida. O clube volta a usar a arte.' });
    } catch (error) {
      showError(error, 'Não foi possível remover a foto.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseArt(next: number | null) {
    if (next === chosenArt || session.isDemo) return;
    haptic.tick();
    const previous = chosenArt;
    setArt(next);
    try {
      await setClubArt(writer(session), club.id, next);
    } catch (error) {
      setArt(previous);
      showError(error, 'Não foi possível trocar a arte do clube.');
      return;
    }
    void settle();
  }

  return (
    <>
      <ListSection title="Imagem do clube" footer="Aparece na lista de clubes e no seletor de clubes.">
        <View className="p-3">
          <View className="overflow-hidden rounded-[12px]">
            <View style={{ aspectRatio: 9 / 4 }}>
              <ClubCover clubId={club.id} art={chosenArt ?? automatic} picture={picture} className="absolute inset-0" />
            </View>
            <View className="absolute inset-x-4 bottom-3">
              <Text display numberOfLines={1} className="text-title2 text-white" style={{ textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 }}>
                {club.name}
              </Text>
            </View>
          </View>
        </View>
        <ListRow leading={<Icon name="images" color="accent-text" />} title={<Text className="text-body text-accent-text">Trocar imagem</Text>} onPress={busy ? undefined : () => setChoosing(true)} />
      </ListSection>
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Imagem do clube" size="full">
        <View className="gap-6 pt-1">
          {hasPicture ? (
            <ListSection>
              <ListRow leading={<Icon name="trash-2" color="sys-red" />} title="Remover foto" destructive onPress={busy ? undefined : () => void remove()} />
            </ListSection>
          ) : null}
          <ListSection title="Artes" footer={hasPicture ? 'A foto tem prioridade: a arte aparece se ela for removida.' : `Automática usa a arte sorteada para este clube (${CLUB_ARTS[automatic].name}), a mesma para todos.`}>
            <View accessibilityRole="radiogroup" accessibilityLabel="Arte do clube" className="flex-row flex-wrap gap-2 p-3">
              {ART_OPTIONS.map((option) => {
                const selected = option === chosenArt;
                const name = option === null ? 'Automática' : CLUB_ARTS[option].name;
                return (
                  <Press
                    key={option ?? 'auto'}
                    feedback="scale"
                    label={name}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => void chooseArt(option)}
                    className={`overflow-hidden rounded-[12px] ${selected ? 'border-[2.5px] border-accent' : 'border-hairline border-separator'}`}
                    style={{ width: '48%', aspectRatio: 16 / 9 }}
                  >
                    <ClubArtwork art={option ?? automatic} />
                    <View className="absolute inset-x-0 bottom-0 h-8" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }} />
                    <View className="absolute inset-x-2 bottom-1.5 flex-row items-center justify-between gap-1">
                      <Text numberOfLines={1} className="shrink text-caption2 font-semibold text-white">
                        {name}
                      </Text>
                      {selected ? <Icon name="check" size={16} color="#ffffff" strokeWidth={3} /> : null}
                    </View>
                  </Press>
                );
              })}
            </View>
          </ListSection>
        </View>
      </Sheet>
    </>
  );
}

function ArchiveClub({ club }: { club: ClubMembership }) {
  const session = useClientSession();
  const { refresh } = useApp();
  if (!canArchiveClub(club.role)) return null;
  const archive = async () => {
    const yes = await confirm({ title: `Arquivar ${club.name}?`, message: 'O acesso será encerrado, sem apagar o histórico nem as bibliotecas pessoais.', confirm: 'Arquivar', destructive: true });
    if (!yes) return;
    try {
      await archiveClub(writer(session), club.id);
    } catch (error) {
      showError(error, 'Não foi possível arquivar o clube.');
      return;
    }
    haptic.warn();
    void refresh();
    go('/clubes', { replace: true });
  };
  return (
    <ListSection footer="O acesso é encerrado para todos, sem apagar o histórico nem as bibliotecas pessoais.">
      <ListRow title="Arquivar clube" destructive onPress={() => void archive()} />
    </ListSection>
  );
}

export function ClubSettingsPage({ club }: { club: ClubMembership }) {
  const session = useClientSession();
  const stored = useClubSettings(club.id);
  const admin = canManageClub(club.role);
  const [form, setForm] = useState<ClubSettingsForm>(CLUB_SETTINGS_DEFAULTS);
  const [saved, setSaved] = useState<ClubSettingsForm | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState<ClubSettingsForm | undefined>(undefined);
  if (stored.data && stored.data !== seen) {
    setSeen(stored.data);
    if (!dirty) {
      setSaved(stored.data);
      setForm(stored.data);
    }
  }
  const ready = saved !== null;
  const loadFailed = !!stored.error && !ready;
  const locked = !admin || !ready;
  const changed = clubSettingsChanged(form, saved);
  const patch = (next: Partial<ClubSettingsForm>) => {
    setDirty(true);
    setForm((current) => ({ ...current, ...next }));
  };

  async function save() {
    setBusy(true);
    try {
      await saveClubSettings(writer(session), club.id, form, saved);
      haptic.done();
      setSaved(form);
      setDirty(false);
      toast({ message: 'Configurações salvas' });
    } catch (error) {
      showError(error, 'Não foi possível salvar as configurações.');
    } finally {
      setBusy(false);
    }
  }

  const toggleSecret = async (secret: boolean) => {
    if (!opensSecretVotes(secret, saved)) return patch({ secret });
    const yes = await confirm({ title: secretVotingLabels.disableConfirmTitle, message: `${secretVotingLabels.disableConfirmMessage} A mudança vale quando você salvar.`, confirm: secretVotingLabels.disable, destructive: true });
    if (yes) patch({ secret: false });
  };

  return (
    <Screen title="Ajustes do clube" subtitle={club.name} back={`/c/${club.slug}`} trailing={admin ? <Button size="sm" title="Salvar" disabled={!changed} loading={busy && changed} onPress={() => void save()} /> : undefined}>
      {loadFailed ? <Notice tone="error">Não foi possível carregar as configurações do clube.</Notice> : null}
      {!admin ? <Notice tone="info">Só administradores alteram as configurações do clube.</Notice> : null}
      {admin ? <ClubPictureSettings club={club} /> : null}
      <View className="gap-6" style={{ opacity: ready || loadFailed ? 1 : 0 }}>
        <ListSection title="Votação" footer="O limite efetivo respeita o teto do plano: 3 jogos no gratuito e 10 no premium.">
          <ListRow title="Limite personalizado" subtitle="Desligado: usa o limite do plano" trailing={<Switch label="Limite personalizado de jogos por pessoa" value={form.custom} disabled={locked} onChange={(custom) => patch({ custom })} />} />
          <ListRow title="Jogos por pessoa" trailing={<Stepper label="Jogos por pessoa" min={CLUB_VOTE_LIMIT_RANGE.min} max={CLUB_VOTE_LIMIT_RANGE.max} value={form.votes} disabled={locked || !form.custom} onChange={(votes) => patch({ votes })} />} />
          <ListRow title={secretVotingLabels.setting} subtitle={secretVotingLabels.settingDescription} trailing={<Switch label={secretVotingLabels.setting} value={form.secret} disabled={locked} onChange={(secret) => void toggleSecret(secret)} />} />
        </ListSection>
        <ListSection title="Ciclo">
          <ListRow title="Duração" trailing={<RowNumber label="Duração do ciclo em dias" min={CLUB_CYCLE_DAYS_RANGE.min} max={CLUB_CYCLE_DAYS_RANGE.max} suffix="dias" value={form.days} disabled={locked} onChange={(days) => patch({ days })} />} />
          <ListRow title="Fuso horário" trailing={<RowSelect label="Fuso horário" disabled={locked} value={form.timezone} options={CLUB_TIMEZONE_OPTIONS} onValueChange={(timezone) => patch({ timezone })} />} />
        </ListSection>
        <ListSection title="Convites" footer="O limite de membros do clube continua valendo.">
          <ListRow title="Membros podem convidar" trailing={<Switch label="Membros podem convidar" value={form.invites} disabled={locked} onChange={(invites) => patch({ invites })} />} />
        </ListSection>
      </View>
      <ListSection>
        <ListRow leading={<Icon name="flag" />} title="Denúncias e moderação" chevron onPress={() => go(`/c/${club.slug}/moderacao`)} />
        <ListRow leading={<Icon name={SELLS_PREMIUM ? 'shopping-bag' : 'crown'} />} title={SELLS_PREMIUM ? 'Premium do clube' : 'Plano do clube'} chevron onPress={() => go(`/c/${club.slug}/loja`)} />
      </ListSection>
      <ArchiveClub club={club} />
    </Screen>
  );
}
