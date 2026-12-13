import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useClientSession, useInvites, useMemberInvitesSetting } from '@clube-do-jogo/client';
import { createInvite, errorText, inviteUrl, revokeInvite, type ClubMembership } from '@clube-do-jogo/data';
import {
  canCreateInvite,
  canManageClub,
  DEFAULT_INVITE_EXPIRY_SECONDS,
  INVITE_EXPIRY_OPTIONS,
  INVITE_USE_OPTIONS,
  inviteExpiryText,
  inviteShareMessage,
  inviteTitle,
  inviteUsesText,
  UserFacingError,
  type ClubInviteListItem,
  type CreatedClubInvite,
} from '@clube-do-jogo/domain';
import { formatRelative } from '@clube-do-jogo/domain/when';
import { useApp } from '@/boot/app-provider';
import { haptic, Text } from '@/ui/base';
import { Button, IconButton } from '@/ui/button';
import { Chip, ChipRow, Switch } from '@/ui/controls';
import { EmptyState, ListSkeleton, QueryState } from '@/ui/feedback';
import { Notice } from '@/ui/form';
import { Card, ListTitle } from '@/ui/list';
import { CardRow, useCardRowLook } from '@/ui/card-rows';
import { Avatar } from '@/ui/media';
import { confirm, toast } from '@/ui/overlayStore';
import { ScreenList } from '@/ui/screen';
import { Sheet } from '@/ui/sheet';
import { siteOrigin } from './pieces';

interface InviteSecret {
  url: string;
  code: string | null;
}

const createdInvites = new Map<string, InviteSecret>();

async function copy(text: string, done: string) {
  try {
    await Clipboard.setStringAsync(text);
    haptic.light();
    toast({ message: done });
  } catch {
    toast({ message: 'Não foi possível copiar.', tone: 'error' });
  }
}

async function share(secret: InviteSecret, clubName: string) {
  const message = inviteShareMessage({ clubName, code: secret.code });
  try {
    await Share.share(Platform.OS === 'ios' ? { title: message.title, message: message.text, url: secret.url } : { title: message.title, message: `${message.text}\n${secret.url}` }, { dialogTitle: message.title, subject: message.title });
  } catch {
    void copy(secret.url, 'Link copiado');
  }
}

function InviteCard({ secret }: { secret: InviteSecret }) {
  return (
    <Card className="overflow-hidden">
      {secret.code ? (
        <View className="items-center px-4 pb-3 pt-4">
          <Text className="text-footnote font-medium text-label-2">Código</Text>
          <Text selectable className="tabular mt-1 font-mono text-title1 font-semibold text-label" style={{ letterSpacing: 4 }}>
            {secret.code}
          </Text>
        </View>
      ) : null}
      <View className={`px-4 py-3 ${secret.code ? 'border-t-hairline border-separator' : ''}`}>
        <Text className="text-footnote font-medium text-label-2">Link</Text>
        <Text selectable className="mt-0.5 text-subhead text-label">
          {secret.url}
        </Text>
      </View>
    </Card>
  );
}

function InviteActions({ secret, clubName }: { secret: InviteSecret; clubName: string }) {
  return (
    <View className="gap-2">
      <Button block icon="link-2" title="Copiar link" onPress={() => void copy(secret.url, 'Link copiado')} />
      <View className="flex-row flex-wrap gap-2">
        {secret.code ? <Button grow={1} variant="tinted" icon="copy" title="Copiar código" onPress={() => void copy(secret.code!, 'Código copiado')} /> : null}
        <Button grow={1} variant="tinted" icon="share-2" title="Compartilhar" onPress={() => void share(secret, clubName)} />
      </View>
    </View>
  );
}

function CreateInviteSheet({ open, onClose, club, onCreated }: { open: boolean; onClose: () => void; club: ClubMembership; onCreated: () => void }) {
  const session = useClientSession();
  const [expiresIn, setExpiresIn] = useState<number | null>(DEFAULT_INVITE_EXPIRY_SECONDS);
  const [maxUses, setMaxUses] = useState<number | null>(null);
  const [withCode, setWithCode] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ invite: CreatedClubInvite; secret: InviteSecret } | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCreated(null);
      setError('');
      setExpiresIn(DEFAULT_INVITE_EXPIRY_SECONDS);
      setMaxUses(null);
      setWithCode(true);
    }
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const client = session.supabase();
      if (!client || session.isDemo) throw new UserFacingError('Entre com uma conta para criar convites.');
      const invite = await createInvite(client, club.id, { expiresIn, maxUses, withCode });
      const secret = { url: inviteUrl(siteOrigin(), invite), code: invite.code_display };
      createdInvites.set(invite.id, secret);
      haptic.done();
      setCreated({ invite, secret });
      onCreated();
    } catch (reason) {
      setError(errorText(reason, 'Não foi possível criar o convite.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={created ? 'Convite criado' : 'Novo convite'} description={created ? `Para ${club.name}` : undefined}>
      {created ? (
        <View className="gap-4 pt-1">
          <InviteCard secret={created.secret} />
          <Text className="px-1 text-center text-footnote text-label-2">
            {inviteExpiryText(created.invite.expires_at)} · {inviteUsesText(0, created.invite.max_uses)}
          </Text>
          <InviteActions secret={created.secret} clubName={club.name} />
          <Text className="px-1 text-center text-footnote text-label-2">Guarde o link ou o código agora: por segurança, eles não ficam salvos para consulta depois.</Text>
        </View>
      ) : (
        <View className="gap-5 pt-1">
          <View>
            <Text className="mb-1 px-1 text-footnote font-medium text-label-2">Expira em</Text>
            <ChipRow label="Validade do convite">
              {INVITE_EXPIRY_OPTIONS.map((option) => (
                <Chip key={String(option.seconds)} role="radio" label={option.label} selected={option.seconds === expiresIn} onPress={() => setExpiresIn(option.seconds)} />
              ))}
            </ChipRow>
          </View>
          <View>
            <Text className="mb-1 px-1 text-footnote font-medium text-label-2">Número de usos</Text>
            <ChipRow label="Número de usos">
              {INVITE_USE_OPTIONS.map((option) => (
                <Chip key={String(option.uses)} role="radio" label={option.label} selected={option.uses === maxUses} onPress={() => setMaxUses(option.uses)} />
              ))}
            </ChipRow>
          </View>
          <Card className="min-h-[3.75rem] flex-row items-center gap-3 px-4 py-2">
            <View className="min-w-0 flex-1">
              <Text className="text-body text-label">Incluir código curto</Text>
              <Text className="text-subhead text-label-2">8 caracteres para digitar, como K7QX-M2PA.</Text>
            </View>
            <Switch value={withCode} onChange={setWithCode} label="Incluir código curto" />
          </Card>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button block loading={busy} title="Criar convite" onPress={() => void submit()} />
        </View>
      )}
    </Sheet>
  );
}

type InviteItem = { invite: ClubInviteListItem; first: boolean; last: boolean };

const inviteKey = (item: InviteItem) => item.invite.id;

function InviteRow({ invite, club, myId, onRevoke }: { invite: ClubInviteListItem; club: ClubMembership; myId: string | null; onRevoke: () => void }) {
  const secret = createdInvites.get(invite.id);
  const by = invite.invited_by.id === myId ? 'Você' : invite.invited_by.name;
  return (
    <View className="min-h-[4.5rem] flex-row items-center gap-3 py-2 pl-4 pr-2">
      <Avatar src={invite.invited_by.avatar_url} crop={invite.invited_by.avatar_crop} name={invite.invited_by.name} size={36} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-body text-label">
          {inviteTitle(invite)}
        </Text>
        <Text className="text-subhead text-label-2">
          {by} · {formatRelative(invite.created_at)}
        </Text>
        <Text className="tabular text-subhead text-label-2">
          {inviteUsesText(invite.uses, invite.max_uses)} · {inviteExpiryText(invite.expires_at)}
        </Text>
      </View>
      <IconButton
        icon="ellipsis"
        label="Ações do convite"
        variant="plain"
        menuOnTap
        menu={[
          secret && { title: 'Copiar link', icon: 'link-2', onPress: () => void copy(secret.url, 'Link copiado') },
          secret?.code ? { title: 'Copiar código', icon: 'copy', onPress: () => void copy(secret.code!, 'Código copiado') } : null,
          secret && { title: 'Compartilhar', icon: 'share-2', onPress: () => void share(secret, club.name) },
          secret && '-',
          { title: 'Revogar convite', icon: 'ban', destructive: true, onPress: onRevoke },
        ]}
      />
    </View>
  );
}

export function InvitesPage({ club }: { club: ClubMembership }) {
  const { isDemo, userId } = useApp();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const admin = canManageClub(club.role);
  const [createOpen, setCreateOpen] = useState(false);
  const invites = useInvites(club.id);
  const settings = useMemberInvitesSetting(club.id, !admin);
  const settled = admin || isDemo || !settings.isLoading;
  const canInvite = admin || (settled && canCreateInvite(admin, settings.data?.member_invites));
  const listKey = keys.invites(session, club.id);

  const revoke = async (invite: ClubInviteListItem) => {
    const yes = await confirm({ title: 'Revogar este convite?', message: 'O link e o código param de funcionar na hora. Quem já entrou continua no clube.', confirm: 'Revogar', destructive: true });
    if (!yes) return;
    const before = queryClient.getQueryData<ClubInviteListItem[]>(listKey) || [];
    queryClient.setQueryData<ClubInviteListItem[]>(listKey, (current) => (current || []).filter((item) => item.id !== invite.id));
    try {
      const client = session.supabase();
      if (!client) throw new Error('Entre com uma conta para continuar.');
      await revokeInvite(client, invite.id);
      createdInvites.delete(invite.id);
      toast({ message: 'Convite revogado' });
    } catch (error) {
      queryClient.setQueryData(listKey, before);
      toast({ message: errorText(error, 'Não foi possível revogar o convite.'), tone: 'error' });
    }
  };

  const items = invites.data;
  const rows = useMemo<InviteItem[]>(() => (items ?? []).map((invite, at, all) => ({ invite, first: at === 0, last: at === all.length - 1 })), [items]);
  const look = useCardRowLook();
  const { color, radius, edge } = look;
  const revokeLatest = useRef(revoke);
  useLayoutEffect(() => {
    revokeLatest.current = revoke;
  });
  const render = useCallback(
    ({ item }: { item: InviteItem }) => (
      <CardRow look={{ color, radius, edge }} first={item.first} last={item.last}>
        <InviteRow invite={item.invite} club={club} myId={userId} onRevoke={() => void revokeLatest.current(item.invite)} />
      </CardRow>
    ),
    [color, radius, edge, club, userId],
  );
  const notice =
    settled && !canInvite ? (
      <Notice tone="info" title="Só administradores convidam neste clube">
        Peça a um administrador um convite, ou que libere convites de membros nas configurações.
      </Notice>
    ) : null;
  return (
    <>
      <ScreenList
        bar={{ title: 'Convites', back: `/c/${club.slug}`, trailing: <Button variant="tinted" size="sm" icon="plus" title="Novo" disabled={!canInvite} onPress={() => setCreateOpen(true)} /> }}
        onRefresh={() => invites.refetch()}
        data={rows}
        renderItem={render}
        keyExtractor={inviteKey}
        header={
          notice || rows.length ? (
            <>
              {notice && rows.length ? <View className="mb-6">{notice}</View> : notice}
              {rows.length ? <ListTitle>{admin ? 'Convites ativos' : 'Seus convites ativos'}</ListTitle> : null}
            </>
          ) : undefined
        }
        gap={rows.length ? 0 : undefined}
        footer={rows.length ? <Text className="mt-1.5 px-4 text-footnote text-label-3">Por segurança, o link e o código só aparecem na hora em que o convite é criado. Perdeu? Revogue e crie outro.</Text> : null}
        ListEmptyComponent={
          <QueryState
            query={invites}
            skeleton={<ListSkeleton rows={3} />}
            errorTitle="Não foi possível carregar os convites"
            isEmpty={(loaded) => loaded.length === 0}
            empty={<EmptyState icon="user-plus" title="Nenhum convite ativo" action={canInvite ? <Button title="Criar convite" onPress={() => setCreateOpen(true)} /> : undefined} />}
          >
            {() => null}
          </QueryState>
        }
      />
      <CreateInviteSheet open={createOpen} onClose={() => setCreateOpen(false)} club={club} onCreated={() => void invites.refetch()} />
    </>
  );
}
