import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useClientSession, useClubSettings } from '@clube-do-jogo/client';
import { apiRoutes, archiveClub, clubPictureError, errorText, saveClubSettings, setClubArt, setClubPicture, setClubPictureCrop, type ClubAppearance, type ClubMembership, type ClubPhoto, type ClubPictureResponse } from '@clube-do-jogo/data';
import {
  automaticClubArt,
  canArchiveClub,
  canManageClub,
  CLUB_CYCLE_DAYS_RANGE,
  CLUB_PICTURE_IMAGE,
  clubPictureLabels,
  CLUB_SETTINGS_DEFAULTS,
  CLUB_TIMEZONE_OPTIONS,
  CLUB_VOTE_LIMIT_RANGE,
  clubSettingsChanged,
  DEFAULT_AVATAR_CROP,
  isClubArt,
  mediaImageLabels,
  opensSecretVotes,
  sameAvatarCrop,
  secretVotingLabels,
  type AvatarCrop,
  type ClubSettingsForm,
  UserFacingError,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ImageCropSheet } from '@/components/ImageCropEditor';
import { go } from '@/lib/nav';
import { imageUrl, mediaUploadsEnabled } from '@/platform/config';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Switch } from '@/ui/controls';
import { Notice, RowNumber, Stepper } from '@/ui/form';
import { ListRow, ListSection } from '@/ui/list';
import { confirm, toast } from '@/ui/overlayStore';
import { RowSelect } from '@/ui/select';
import { Screen } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { pickImage, prepareImage, uploadImage, type PreparedImage } from '@/components/image-upload';
import { CLUB_ARTS, ClubArtwork } from './club-art';
import { ClubCover, SELLS_PREMIUM, useClubLook, writer } from './pieces';

const ART_OPTIONS: Array<number | null> = [null, ...CLUB_ARTS.map((_, index) => index)];

function showError(error: unknown, fallback: string) {
  toast({ message: errorText(error, fallback), tone: 'error' });
}

const CENTERED = DEFAULT_AVATAR_CROP;
const SHADE = { experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.7), rgba(0,0,0,0) 60%)' };

type Framing = { url: string; uri: string; crop: AvatarCrop; upload: PreparedImage | null };

function ClubNameOverlay({ name }: { name: string }) {
  return (
    <>
      <View className="absolute inset-0" style={SHADE} />
      <View className="absolute inset-x-4 bottom-3">
        <Text display numberOfLines={1} className="text-title2 text-white">
          {name}
        </Text>
      </View>
    </>
  );
}

function ClubPictureSettings({ club }: { club: ClubMembership }) {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const look = useClubLook(club);
  const [art, setArt] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [framing, setFraming] = useState<Framing | null>(null);
  const [framingOpen, setFramingOpen] = useState(false);
  const [queued, setQueued] = useState(false);
  const shownPicture = look.picture;
  const shownUri = imageUrl(shownPicture?.url);
  const hasPicture = !!look.pictureVersion;
  const chosenArt = art === undefined ? (isClubArt(look.art) ? look.art : null) : art;
  const automatic = automaticClubArt(club.id);
  const uploads = mediaUploadsEnabled() && !session.isDemo;
  const settle = () => queryClient.invalidateQueries({ queryKey: ['club-appearance'] });

  function keepPicture(next: ClubPhoto | null) {
    queryClient.setQueriesData<Record<string, ClubAppearance>>({ queryKey: ['club-appearance'] }, (looks) => {
      const current = looks?.[club.id];
      if (!looks || !current) return looks;
      return { ...looks, [club.id]: { ...current, picture: next, pictureVersion: next ? (current.pictureVersion ?? new Date().toISOString()) : null } };
    });
    void settle();
  }

  async function storeCrop(url: string, crop: AvatarCrop) {
    await setClubPictureCrop(writer(session), club.id, crop);
    keepPicture({ url, crop });
  }

  async function storeUpload(upload: PreparedImage) {
    if (session.isDemo) throw new UserFacingError(clubPictureLabels.demo);
    if (uploads) return (await uploadImage<ClubPictureResponse>(upload, apiRoutes.clubPicture.path(club.id))).url;
    await setClubPicture(writer(session), club.id, upload.dataUrl);
    return upload.dataUrl;
  }

  function frame(next: Framing) {
    setFraming(next);
    if (choosing) {
      setQueued(true);
      setChoosing(false);
    } else setFramingOpen(true);
  }

  function choosingClosed() {
    if (!queued) return;
    setQueued(false);
    setFramingOpen(true);
  }

  async function pickPhoto() {
    try {
      const picked = await pickImage();
      if (!picked) return;
      setBusy(true);
      const upload = await prepareImage(picked, CLUB_PICTURE_IMAGE);
      frame({ url: upload.uri, uri: upload.uri, crop: CENTERED, upload });
    } catch (error) {
      showError(error, mediaImageLabels.unreadable);
    } finally {
      setBusy(false);
    }
  }

  async function saveFraming(crop: AvatarCrop) {
    if (!framing) return;
    setBusy(true);
    try {
      if (framing.upload) {
        const url = await storeUpload(framing.upload);
        keepPicture({ url, crop: null });
        setFraming({ ...framing, url, crop, upload: null });
        if (!sameAvatarCrop(crop, CENTERED)) await storeCrop(url, crop);
      } else {
        await storeCrop(framing.url, crop);
      }
      haptic.done();
      setFramingOpen(false);
      toast({ message: clubPictureLabels.updated });
    } catch (error) {
      showError(error, clubPictureError(null));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await setClubPicture(writer(session), club.id, null);
      keepPicture(null);
      setChoosing(false);
      toast({ message: clubPictureLabels.removed });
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
      <ListSection title={clubPictureLabels.section} footer={clubPictureLabels.sectionFooter}>
        <View className="p-3">
          <View className="overflow-hidden rounded-[12px]">
            <View style={{ aspectRatio: 9 / 4 }}>
              <ClubCover clubId={club.id} art={chosenArt ?? automatic} picture={shownPicture} className="absolute inset-0" />
            </View>
            <ClubNameOverlay name={club.name} />
          </View>
        </View>
        {shownPicture && shownUri ? (
          <ListRow
            leading={<Icon name="crop" color="accent-text" />}
            title={<Text className="text-body text-accent-text">{clubPictureLabels.adjust}</Text>}
            onPress={busy ? undefined : () => frame({ url: shownPicture.url, uri: shownUri, crop: shownPicture.crop ?? CENTERED, upload: null })}
          />
        ) : null}
        <ListRow leading={<Icon name="images" color="accent-text" />} title={<Text className="text-body text-accent-text">{clubPictureLabels.replace}</Text>} onPress={busy ? undefined : () => setChoosing(true)} />
      </ListSection>
      <Sheet open={choosing} onClose={() => setChoosing(false)} onClosed={choosingClosed} title={clubPictureLabels.section} size="full">
        <View className="gap-6 pt-1">
          <ListSection>
            <ListRow
              leading={<Icon name="image-plus" color="accent-text" />}
              title={<Text className="text-body text-accent-text">{hasPicture ? clubPictureLabels.uploadAnother : clubPictureLabels.upload}</Text>}
              subtitle={clubPictureLabels.types}
              onPress={busy ? undefined : () => void pickPhoto()}
            />
            {hasPicture ? <ListRow leading={<Icon name="trash-2" color="sys-red" />} title={clubPictureLabels.remove} destructive onPress={busy ? undefined : () => void remove()} /> : null}
          </ListSection>
          <ListSection title={clubPictureLabels.arts} footer={hasPicture ? clubPictureLabels.photoFirst : clubPictureLabels.automaticArt(CLUB_ARTS[automatic].name)}>
            <View accessibilityRole="radiogroup" accessibilityLabel={clubPictureLabels.artGroup} className="flex-row flex-wrap gap-2 p-3">
              {ART_OPTIONS.map((option) => {
                const selected = option === chosenArt;
                const name = option === null ? clubPictureLabels.automatic : CLUB_ARTS[option].name;
                return (
                  <Press
                    key={option ?? 'auto'}
                    feedback="scale"
                    label={name}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    onPress={() => void chooseArt(option)}
                    className={`overflow-hidden rounded-[12px] ${selected ? 'border-[2.5px] border-accent' : 'border-hairline border-separator'}`}
                    style={{ width: '48%' }}
                  >
                    <View style={{ aspectRatio: 16 / 9 }}>
                      <ClubArtwork art={option ?? automatic} />
                    </View>
                    <View className="absolute inset-0" style={{ experimental_backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.65), rgba(0,0,0,0) 55%)' }} />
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
      <ImageCropSheet
        open={framingOpen}
        title={clubPictureLabels.adjust}
        uri={framing?.uri ?? null}
        name={clubPictureLabels.photoOf(club.name)}
        shape="rect"
        aspect={9 / 4}
        overlay={<ClubNameOverlay name={club.name} />}
        initial={framing?.crop ?? CENTERED}
        centered={CENTERED}
        saveTitle={clubPictureLabels.save}
        saving={busy}
        onClose={() => {
          if (!busy) setFramingOpen(false);
        }}
        onSave={(crop) => void saveFraming(crop)}
      />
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
          <ListRow title={secretVotingLabels.setting} subtitle={secretVotingLabels.settingDescription} subtitleLines={0} trailing={<Switch label={secretVotingLabels.setting} value={form.secret} disabled={locked} onChange={(secret) => void toggleSecret(secret)} />} />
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
