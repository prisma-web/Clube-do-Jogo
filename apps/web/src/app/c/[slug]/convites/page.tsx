"use client";

import { useMemo, useState } from "react";
import { Ban, Copy, Ellipsis, Link2, Plus, Share2, UserPlus } from "lucide-react";
import { useApp } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { CreateInviteSheet, createdInvites } from "@/components/club/invite-sheet";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { Button, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/form";
import { ListSection } from "@/components/ui/list";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Page, PageHeader } from "@/components/ui/page";
import { QueryState } from "@/components/ui/query-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { errorText } from "@/lib/club-rpc";
import {
  canShare,
  copyText,
  inviteExpiryText,
  inviteUsesText,
  listInvites,
  revokeInvite,
  shareInvite,
  type ClubInviteListItem,
} from "@/lib/invites";
import { createClient } from "@/lib/supabase/client";
import { formatRelative } from "@/lib/when";
import { queryKeys } from "@clube-do-jogo/data";

function InvitesSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-label="Carregando convites">
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex h-[4.5rem] items-center gap-3 px-4">
          <Skeleton className="size-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

function inviteTitle(invite: ClubInviteListItem) {
  if (invite.email) return `Para ${invite.email}`;
  return invite.has_code ? "Link e código" : "Só link";
}

export default function InvitesPage() {
  const { club, clubId } = useClub();
  const { isAdmin, isDemo, user } = useApp();
  const toast = useToast();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const base = `/c/${club!.slug}`;
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ClubInviteListItem | null>(null);

  const invites = useStaleQuery<ClubInviteListItem[]>(
    queryKeys.invites,
    () => (isDemo ? Promise.resolve([]) : listInvites(supabase, clubId!)),
    Boolean(clubId),
    { staleTime: 0, isEmpty: (items) => items.length === 0 },
  );
  const settings = useStaleQuery<{ member_invites: boolean } | null>(
    queryKeys.inviteSetting,
    async () => {
      const { data, error } = await supabase
        .from("club_settings")
        .select("member_invites")
        .eq("club_id", clubId!)
        .maybeSingle();
      if (error) throw error;
      return data as { member_invites: boolean } | null;
    },
    Boolean(clubId) && !isAdmin && !isDemo,
  );
  const settled = !settings.isInitialLoading;
  const canInvite = isAdmin || (settled && settings.data?.member_invites !== false);

  const copy = async (text: string, done: string) => {
    const copied = await copyText(text);
    toast.show(copied ? { message: done } : { message: "Não foi possível copiar.", tone: "error" });
  };

  const revoke = async (invite: ClubInviteListItem) => {
    const before = invites.data || [];
    invites.setData((current) => (current || []).filter((item) => item.id !== invite.id));
    try {
      await revokeInvite(supabase, invite.id);
      createdInvites.delete(invite.id);
      toast.show({ message: "Convite revogado" });
    } catch (error) {
      invites.setData(before);
      toast.show({ message: errorText(error, "Não foi possível revogar o convite."), tone: "error" });
    }
  };

  const create = (
    <Button variant="tinted" size="sm" disabled={!canInvite} onClick={() => setCreateOpen(true)}>
      <Plus aria-hidden />
      Novo
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title="Convites"
        back={base}
        backLabel={club!.name}
        trailing={create}
      />
      {settled && !canInvite && (
        <Notice tone="info" title="Só administradores convidam neste clube">
          Peça a um administrador um convite, ou que libere convites de membros nas configurações.
        </Notice>
      )}
      <div className="min-h-[40svh]">
        <QueryState
          query={invites}
          skeleton={<InvitesSkeleton />}
          errorTitle="Não foi possível carregar os convites"
          empty={
            <EmptyState
              icon={<UserPlus />}
              title="Nenhum convite ativo"
              action={canInvite ? <Button onClick={() => setCreateOpen(true)}>Criar convite</Button> : undefined}
            />
          }
        >
          {(items) => (
            <ListSection
              title={isAdmin ? "Convites ativos" : "Seus convites ativos"}
              footer="Por segurança, o link e o código só aparecem na hora em que o convite é criado. Perdeu? Revogue e crie outro."
            >
              {items.map((invite) => {
                const secret = createdInvites.get(invite.id);
                return (
                  <li key={invite.id} className="flex min-h-[4.5rem] items-center gap-3 py-2 pl-4 pr-2">
                    <PersonAvatar person={invite.invited_by} decorative avatarClassName="size-9 text-[11px]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body text-label">{inviteTitle(invite)}</p>
                      <p className="text-subhead text-label-2 [overflow-wrap:anywhere]">
                        <PersonLink person={invite.invited_by}>
                          {invite.invited_by.id === user?.id ? "Você" : undefined}
                        </PersonLink>{" "}
                        ·{" "}
                        {formatRelative(invite.created_at)}
                      </p>
                      <p className="tabular text-subhead text-label-2">
                        {inviteUsesText(invite.uses, invite.max_uses)} · {inviteExpiryText(invite.expires_at)}
                      </p>
                    </div>
                    <Menu>
                      <MenuTrigger asChild>
                        <IconButton label="Ações do convite" variant="plain">
                          <Ellipsis />
                        </IconButton>
                      </MenuTrigger>
                      <MenuContent>
                        {secret && (
                          <>
                            <MenuItem icon={<Link2 />} onSelect={() => void copy(secret.url, "Link copiado")}>
                              Copiar link
                            </MenuItem>
                            {secret.code && (
                              <MenuItem icon={<Copy />} onSelect={() => void copy(secret.code!, "Código copiado")}>
                                Copiar código
                              </MenuItem>
                            )}
                            {canShare() && (
                              <MenuItem
                                icon={<Share2 />}
                                onSelect={() =>
                                  void shareInvite({ url: secret.url, clubName: club!.name, code: secret.code })
                                }
                              >
                                Compartilhar
                              </MenuItem>
                            )}
                            <MenuSeparator />
                          </>
                        )}
                        <MenuItem destructive icon={<Ban />} onSelect={() => setRevokeTarget(invite)}>
                          Revogar convite
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </li>
                );
              })}
            </ListSection>
          )}
        </QueryState>
      </div>

      {clubId && (
        <CreateInviteSheet
          open={createOpen}
          onOpenChange={setCreateOpen}
          supabase={supabase}
          clubId={clubId}
          clubName={club!.name}
          onCreated={() => void invites.refresh()}
        />
      )}
      <Confirm
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title="Revogar este convite?"
        message="O link e o código param de funcionar na hora. Quem já entrou continua no clube."
        confirmLabel="Revogar"
        destructive
        onConfirm={() => {
          if (revokeTarget) void revoke(revokeTarget);
        }}
      />
    </Page>
  );
}
