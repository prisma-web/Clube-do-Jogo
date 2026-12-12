import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useLocalSearchParams } from 'expo-router';
import { useClientSession, useClubAppearance, useClubCards } from '@clube-do-jogo/client';
import { createClub, errorText, previewInvite, redeemInvite, type ClubAppearance, type ClubMembership } from '@clube-do-jogo/data';
import {
  CLUB_NAME_MAX,
  CLUB_OPEN_FAILED,
  CLUB_PROGRESS_EMPTY,
  clubCreatedMessage,
  clubCycleTimeLeft,
  clubMembersCount,
  clubNameError,
  clubRoleLabels,
  clubSlug,
  cycleGameName,
  INVITE_CODE_FORMAT_ERROR,
  inviteBlockText,
  inviteCodeFieldValue,
  initials,
  inviteJoinedMessage,
  normalizeClubName,
  parseInviteInput,
  progressCountItems,
  type ClubCardSummary,
  type ClubInvitePreview,
} from '@clube-do-jogo/domain';
import * as Crypto from 'expo-crypto';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Counts } from '@/ui/badges';
import { haptic, Icon, Press, Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { EmptyState, Reveal, Skeleton } from '@/ui/feedback';
import { TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { Card, ListRow, ListSection } from '@/ui/list';
import { Avatar, Poster } from '@/ui/media';
import { toast } from '@/ui/overlayStore';
import type { PersonRef } from '@/ui/people';
import { Screen } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { InvitePreview } from './invite-bits';
import { ClubCover, useOpenNewClub } from './pieces';
import { bounded, FEW_MAX } from '@/ui/bounded';

function Scrim() {
  return (
    <Svg width="100%" height="100%" style={{ position: 'absolute', left: 0, top: 0 }} preserveAspectRatio="none" viewBox="0 0 1 1">
      <Defs>
        <LinearGradient id="clubScrim" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#000" stopOpacity={0.82} />
          <Stop offset="0.4" stopColor="#000" stopOpacity={0.58} />
          <Stop offset="0.85" stopColor="#000" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="1" height="1" fill="url(#clubScrim)" />
    </Svg>
  );
}

function CycleLine({ summary }: { summary: ClubCardSummary | undefined }) {
  if (summary === undefined)
    return (
      <View className="min-h-[6.75rem] flex-row items-center gap-3 px-4 py-3">
        <Skeleton className="h-[3.25rem] w-10 rounded-[6px]" />
        <View className="flex-1 gap-2">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </View>
      </View>
    );
  const cycle = summary.cycle;
  const game = cycle?.game;
  const left = clubCycleTimeLeft(cycle?.ends_at || null);
  const counts = progressCountItems(summary.finished, summary.playing);
  return (
    <View className="min-h-[6.75rem] flex-row items-center gap-3 px-4 py-3">
      {game ? <Poster src={game.image_url} title={game.title} thumb width={40} radius={6} /> : null}
      <View className="min-w-0 flex-1">
        {cycle && game ? (
          <>
            <Text numberOfLines={1} className="text-footnote text-label-2">
              {cycleGameName(cycle)}
              {left ? ` · ${left}` : ''}
            </Text>
            <Text numberOfLines={1} className="text-headline text-label">
              {game.title}
            </Text>
            {counts ? <Counts className="mt-1" items={counts} /> : <Text className="mt-1 text-footnote text-label-2">{CLUB_PROGRESS_EMPTY}</Text>}
          </>
        ) : (
          <>
            <Text className="text-headline text-label">Sem jogo no ciclo</Text>
            <Text className="text-footnote text-label-2">Um administrador escolhe o próximo no catálogo.</Text>
          </>
        )}
      </View>
    </View>
  );
}

const STACK_RING = 'rgb(24 24 28)';
const STACK_FILL = 'rgb(52 52 60)';
const STACK_SIZE = 24;
const STACK_OVERLAP = 6;

function ShowcaseStack({ people }: { people: ReadonlyArray<PersonRef> }) {
  const shown = people.slice(0, 4);
  const rest = people.length - shown.length;
  const circle = { width: STACK_SIZE, height: STACK_SIZE, borderRadius: STACK_SIZE / 2 };
  const ring = <View pointerEvents="none" style={{ position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderRadius: STACK_SIZE, borderWidth: 2, borderColor: STACK_RING }} />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" className="flex-row items-center">
      {bounded(shown, FEW_MAX).map((person, index) => (
        <View key={person.id} collapsable={false} className="items-center justify-center overflow-visible" style={{ ...circle, marginLeft: index ? -STACK_OVERLAP : 0 }}>
          {person.avatar_url ? (
            <Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} size={STACK_SIZE} />
          ) : (
            <View className="items-center justify-center" style={{ ...circle, backgroundColor: STACK_FILL }}>
              <Text className="font-semibold" style={{ fontSize: 9, color: 'rgba(255,255,255,0.9)' }}>
                {initials(person.name)}
              </Text>
            </View>
          )}
          {ring}
        </View>
      ))}
      {rest > 0 ? (
        <View collapsable={false} className="items-center justify-center" style={{ ...circle, backgroundColor: STACK_FILL, marginLeft: -STACK_OVERLAP }}>
          <Text className="tabular font-semibold" style={{ fontSize: 10, color: 'rgba(255,255,255,0.9)' }}>
            +{rest}
          </Text>
          {ring}
        </View>
      ) : null}
    </View>
  );
}

function ClubShowcaseCard({ club, summary, look, onOpen }: { club: ClubMembership; summary: ClubCardSummary | null | undefined; look: ClubAppearance | undefined; onOpen: () => void }) {
  const members = summary?.members;
  return (
    <Card>
      <Press feedback="scale" label={`Abrir ${club.name}`} onPress={onOpen}>
        <View className="h-40">
          <ClubCover clubId={club.id} art={look?.art ?? null} picture={look?.picture ?? null} className="absolute inset-0" />
          <Scrim />
          <View className="absolute inset-x-4 bottom-3">
            <Text display numberOfLines={1} className="text-title1 text-white">
              {club.name}
            </Text>
            <View className="mt-1 min-h-6 flex-row items-center gap-2">
              {summary && summary.people.length > 0 ? <ShowcaseStack people={summary.people} /> : null}
              <Text className="text-subhead" style={{ color: 'rgba(255,255,255,0.85)' }}>
                {members === undefined ? ' ' : [clubMembersCount(members), club.role !== 'member' && clubRoleLabels[club.role]].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
        </View>
        {summary !== null ? <CycleLine summary={summary} /> : null}
      </Press>
      <Press
        feedback="scale"
        label={`Ajustes de ${club.name}`}
        onPress={() => go(`/c/${club.slug}/configuracoes`)}
        className="absolute right-1.5 top-1.5 size-11 items-center justify-center"
      >
        <View className="size-9 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Icon name="settings-2" size={18} color="#ffffff" />
        </View>
      </Press>
    </Card>
  );
}

function ClubShowcaseSkeleton() {
  return (
    <Card>
      <Skeleton className="h-40 rounded-none" />
      <CycleLine summary={undefined} />
    </Card>
  );
}

function JoinClubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isDemo } = useApp();
  const session = useClientSession();
  const newClub = useOpenNewClub();
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<{ value: string; data: ClubInvitePreview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCode('');
      setPreview(null);
      setError('');
    }
  }

  async function lookUp() {
    const input = parseInviteInput(code);
    if (!input) return setError(INVITE_CODE_FORMAT_ERROR);
    setBusy(true);
    setError('');
    try {
      const client = session.supabase();
      if (isDemo || !client) throw new Error('demo');
      const data = await previewInvite(client, input.value);
      if (!data) setError('Convite não encontrado. Confira o código com quem convidou.');
      else setPreview({ value: input.value, data });
    } catch (reason) {
      setError(isDemo ? 'Entre com uma conta para usar um convite.' : errorText(reason, 'Não foi possível conferir este código. Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (!preview) return;
    if (preview.data.membership === 'active') {
      onClose();
      newClub.open(preview.data.club.slug);
      return;
    }
    const client = session.supabase();
    if (!client) return;
    setBusy(true);
    setError('');
    try {
      const joined = await redeemInvite(client, preview.value);
      haptic.done();
      toast({ message: inviteJoinedMessage(joined) });
      onClose();
      newClub.open(joined.slug);
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível entrar no clube. Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  const blocked = preview ? inviteBlockText(preview.data) : null;
  return (
    <Sheet open={open} onClose={onClose} title="Entrar com código" description={preview ? undefined : 'Peça o código de 8 caracteres a quem convidou.'} dirty={!preview && !!code}>
      {preview ? (
        <View className="gap-5 pb-1 pt-2">
          <InvitePreview preview={preview.data} />
          {blocked || error ? <Notice tone="error">{blocked || error}</Notice> : null}
          <View className="gap-2">
            <Button block loading={busy || newClub.opening} disabled={!!blocked} title={preview.data.membership === 'active' ? 'Abrir clube' : 'Entrar no clube'} onPress={() => void join()} />
            <Button
              block
              variant="plain"
              title="Usar outro código"
              onPress={() => {
                setPreview(null);
                setError('');
              }}
            />
          </View>
        </View>
      ) : (
        <View className="gap-4 pt-1">
          <TextField
            label="Código do convite"
            value={code}
            onChangeText={(value) => setCode(inviteCodeFieldValue(value))}
            placeholder="K7QX-M2PA"
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            returnKeyType="go"
            onSubmitEditing={() => void lookUp()}
            hint="Também dá para colar o link do convite."
            error={error || undefined}
          />
          <Button block loading={busy} disabled={!code.trim()} title="Continuar" onPress={() => void lookUp()} />
        </View>
      )}
    </Sheet>
  );
}

function CreateClubSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isDemo } = useApp();
  const session = useClientSession();
  const newClub = useOpenNewClub();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName('');
      setError('');
    }
  }

  async function create() {
    const clubName = normalizeClubName(name);
    const invalid = clubNameError(clubName);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError('');
    try {
      const client = session.supabase();
      if (isDemo || !client) throw new Error('Entre com uma conta para criar clubes.');
      const created = await createClub(client, clubName, clubSlug(clubName, Crypto.randomUUID()));
      setName('');
      haptic.done();
      toast({ message: clubCreatedMessage(clubName) });
      onClose();
      newClub.open(created.slug);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar o clube.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Criar clube" dirty={!!name}>
      <View className="gap-5 pt-1">
        <TextField label="Nome do clube" maxLength={CLUB_NAME_MAX} value={name} autoFocus onChangeText={setName} returnKeyType="done" onSubmitEditing={() => void create()} error={error || undefined} />
        <Button block loading={busy || newClub.opening} title="Criar clube" onPress={() => void create()} />
      </View>
    </Sheet>
  );
}

export function ClubsPage() {
  const app = useApp();
  const { ready, error, refresh, selectClub, isDemo, clubs } = app;
  const ids = clubs.map((club) => club.id);
  const cards = useClubCards();
  const looks = useClubAppearance(isDemo ? [] : ids);
  const summaries = new Map((cards.data || []).map((card) => [card.club_id, card]));
  const params = useLocalSearchParams<{ entrar?: string }>();
  const [flow, setFlow] = useState<'join' | 'create' | null>(params.entrar === 'codigo' ? 'join' : null);
  const open = (club: ClubMembership) => {
    go('/clube');
    selectClub(club.id).catch((reason: unknown) => toast({ message: errorText(reason, CLUB_OPEN_FAILED), tone: 'error' }));
  };
  const loading = !ready;
  return (
    <Screen title="Clubes" onRefresh={() => Promise.all([refresh(), cards.refetch(), looks.refetch()])}>
      <View accessibilityLabel="Seus clubes" className="min-h-[7.5rem]">
        {error && !clubs.length ? (
          <EmptyState icon="cloud-off" title="Não foi possível carregar seus clubes" action={<Button variant="tinted" size="sm" title="Tentar novamente" onPress={() => void refresh()} />} />
        ) : (
          <Reveal
            loading={loading}
            skeleton={
              <View className="gap-4">
                <ClubShowcaseSkeleton />
                <ClubShowcaseSkeleton />
              </View>
            }
          >
            {() =>
              clubs.length ? (
                <View className="gap-4">
                  {clubs.map((club) => (
                    <ClubShowcaseCard key={club.id} club={club} look={looks.data?.[club.id]} summary={summaries.get(club.id) || (cards.isLoading ? undefined : null)} onOpen={() => void open(club)} />
                  ))}
                </View>
              ) : (
                <Card className="px-4 py-5">
                  <Text className="text-headline text-label">Você ainda não está em um clube</Text>
                  <Text className="mt-1 text-subhead text-label-2">Crie o seu, entre com o código de um amigo ou abra um link de convite. A biblioteca pessoal funciona mesmo sem clube.</Text>
                </Card>
              )
            }
          </Reveal>
        )}
      </View>
      <ListSection>
        <ListRow leading={<Icon name="key-round" />} title="Entrar com código" subtitle="O código de 8 caracteres de quem convidou" chevron onPress={() => setFlow('join')} />
        <ListRow leading={<Icon name="plus" />} title="Criar clube" subtitle="Você vira o dono e convida quem quiser" chevron onPress={() => setFlow('create')} />
      </ListSection>
      <JoinClubSheet open={flow === 'join'} onClose={() => setFlow(null)} />
      <CreateClubSheet open={flow === 'create'} onClose={() => setFlow(null)} />
    </Screen>
  );
}
