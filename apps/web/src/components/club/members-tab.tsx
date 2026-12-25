"use client";
import { useMemo, useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { CloudOff, Ellipsis, UserPlus } from "lucide-react";
import Link from "@/components/app-link";
import { useClub } from "@/components/club-provider";
import { useAppPick } from "@/components/app-provider";
import { createDataPort } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { keys, useClientSession, useClubMembers, writeQuery } from "@clube-do-jogo/client";
import { PersonAvatar, PersonLink, usePersonWarmup } from "@/components/person-link";
import { Avatar } from "@/components/ui/avatar";
import { Stars } from "@/components/diary/stars";
import { clubMemberRoleTags, progressRank, profilePath } from "@clube-do-jogo/domain";
import { progressMeta, ProgressSummary, useClassProgress, type ClassProgressRow } from "@/components/progress-list";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { ListRow, ListSection } from "@/components/ui/list";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { manageClubMember, type ClubMember, type ClubMemberAction } from "@clube-do-jogo/data";

type Member = ClubMember;
type Action = ClubMemberAction;


function ProgressLine({ row }: { row: ClassProgressRow }) {
  const meta = progressMeta[row.status];
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-subhead">
      <span className={cn("shrink-0", meta.tone ? cn(meta.tone, "tone-text") : "text-label-2")}>{meta.label}</span>
      <Stars rating={row.rating} size="sm" />
    </span>
  );
}

const confirmations: Partial<
  Record<Action, { title: (name: string) => string; message: string; confirm: string; destructive?: boolean }>
> = {
  transfer: {
    title: (name) => `Transferir o clube para ${name}?`,
    message: "Essa pessoa passa a ser a dona do clube e você vira administrador.",
    confirm: "Transferir",
  },
  removed: {
    title: (name) => `Remover ${name} do clube?`,
    message: "A pessoa sai do clube, mas pode voltar com um novo convite.",
    confirm: "Remover",
    destructive: true,
  },
  banned: {
    title: (name) => `Banir ${name}?`,
    message: "A pessoa sai do clube e não consegue voltar até o banimento ser removido.",
    confirm: "Banir",
    destructive: true,
  },
  unban: {
    title: (name) => `Remover o banimento de ${name}?`,
    message: "A pessoa não volta sozinha: ela poderá entrar de novo com um convite.",
    confirm: "Remover banimento",
  },
  leave: {
    title: () => "Sair deste clube?",
    message: "Sua biblioteca pessoal é preservada. Para voltar, você precisa de um novo convite.",
    confirm: "Sair",
    destructive: true,
  },
};

function MembersSkeleton() {
  return (
    <div className="card divide-y divide-separator overflow-hidden" aria-label="Carregando membros">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex h-[3.75rem] items-center gap-3 px-4">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MembersTab({ gameId, wide = false, inviteElsewhere = false }: { gameId?: string; wide?: boolean; inviteElsewhere?: boolean }) {
  const { club, refresh } = useClub();
  const { user, showError } = useAppPick("user", "showError");
  const warm = usePersonWarmup();
  const session = useClientSession();
  const queryClient = useQueryClient();
  const router = useAppRouter();
  const toast = useToast();
  const clubId = club?.id;
  const manager = club?.role === "owner" || club?.role === "admin";
  const [pending, setPending] = useState<{ member: Member; action: Action } | null>(null);
  const query = useClubMembers(manager);
  const progress = useClassProgress(gameId);
  const progressByMember = useMemo(
    () => new Map(progress.data?.map((row) => [row.user_id, row])),
    [progress.data],
  );
  if (!club) return null;
  const people = query.data || [];
  const standing = (member: Member) => progressRank(progressByMember.get(member.user_id)?.status ?? "not_started");
  const members = people
    .filter((person) => person.status === "active")
    .sort((left, right) => standing(left) - standing(right));
  const banned = people.filter((person) => person.status === "banned");

  async function act(member: Member, action: Action, announce = true) {
    const error = await manageClubMember(createDataPort().database, clubId!, member.user_id, action).then(
      () => null,
      (reason: unknown) => reason,
    );
    if (error) {
      showError(new Error("Não foi possível concluir esta ação."));
      return;
    }
    if (action === "leave") {
      refresh();
      router.replace("/clubes");
      return;
    }
    writeQuery<Member[]>(queryClient, keys.members(session, manager), (current) =>
      (current || [])
        .map((person) => {
          if (person.user_id !== member.user_id) {
            return action === "transfer" && person.user_id === user?.id ? { ...person, role: "admin" as const } : person;
          }
          if (action === "admin" || action === "member") return { ...person, role: action };
          if (action === "transfer") return { ...person, role: "owner" as const };
          if (action === "banned") return { ...person, status: "banned" as const, role: "member" as const };
          return person;
        })
        .filter((person) => !(person.user_id === member.user_id && (action === "removed" || action === "unban"))),
    );
    refresh();
    void query.refetch();
    if (!announce) return;
    if (action === "admin" || action === "member")
      toast.show({
        message: action === "admin" ? `${member.name} agora é administrador` : `${member.name} voltou a ser membro`,
        undo: () => void act({ ...member, role: action }, action === "admin" ? "member" : "admin", false),
      });
    else
      toast.show({
        message:
          action === "unban"
            ? "Banimento removido. A pessoa pode voltar com um novo convite."
            : action === "transfer"
              ? `${member.name} agora é quem cuida do clube`
              : action === "banned"
                ? `${member.name} foi banido do clube`
                : `${member.name} saiu do clube`,
      });
  }

  const request = (member: Member, action: Action) =>
    confirmations[action] ? setPending({ member, action }) : void act(member, action);
  const confirmation = pending ? confirmations[pending.action] : null;
  const me = members.find((member) => member.user_id === user?.id);

  return (
    <div className={cn("mx-auto w-full space-y-4", !wide && "max-w-2xl")}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="tabular text-headline text-label">
            {query.data ? `${members.length} ${members.length === 1 ? "membro" : "membros"}` : "Membros"}
          </h2>
          {gameId && <ProgressSummary rows={progress.data} className="mt-1" />}
        </div>
        {!inviteElsewhere && (
          <ButtonLink href={`/c/${club.slug}/convites`} size="sm" className="h-9 px-4">
            <UserPlus aria-hidden />
            Convidar
          </ButtonLink>
        )}
      </div>

      <div className="min-h-[40svh] space-y-6">
        {query.error && !query.data ? (
          <EmptyState
            icon={<CloudOff />}
            title="Não foi possível carregar os membros"
            action={
              <Button variant="tinted" onClick={() => void query.refetch()}>
                Tentar novamente
              </Button>
            }
          />
        ) : (
          <DelayedSkeleton loading={(query.data === undefined && !query.error) || (Boolean(gameId) && progress.data === undefined && !progress.error)} fallback={<MembersSkeleton />}>
            <div className={wide ? undefined : "card overflow-hidden"}>
              <ul className={wide ? "members-grid" : "divide-y divide-separator"}>
                {members.map((member) => {
                  const self = member.user_id === user?.id;
                  const canPromote = club.role === "owner" && member.role !== "owner";
                  const canRemove =
                    club.role !== "member" &&
                    member.role !== "owner" &&
                    (member.role === "member" || club.role === "owner") &&
                    !self;
                  const row = progressByMember.get(member.user_id);
                  return (
                    <li key={member.user_id} className={cn("flex min-h-[3.75rem] items-center", wide && "card overflow-hidden")}>
                      <Link
                        href={profilePath({ id: member.user_id }, user?.id)}
                        onPointerDown={() => warm({ ...member, id: member.user_id })}
                        className="flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-4 transition-colors hover:bg-fill-4 active:bg-fill-3"
                      >
                        <Avatar src={member.avatar_url} crop={member.avatar_crop} name={member.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body text-label">
                            {member.name}
                            {self && <span className="text-label-2"> (você)</span>}
                          </span>
                          {row && <ProgressLine row={row} />}
                        </span>
                        {clubMemberRoleTags[member.role] && (
                          <span className="shrink-0 text-subhead text-label-2">{clubMemberRoleTags[member.role]}</span>
                        )}
                      </Link>
                      {(canPromote || canRemove) && (
                        <Menu>
                          <MenuTrigger asChild>
                            <IconButton label={`Ações para ${member.name}`} variant="plain" className="mr-1">
                              <Ellipsis />
                            </IconButton>
                          </MenuTrigger>
                          <MenuContent>
                            {canPromote && (
                              <>
                                <MenuItem
                                  onSelect={() => request(member, member.role === "admin" ? "member" : "admin")}
                                >
                                  {member.role === "admin" ? "Tornar membro" : "Tornar administrador"}
                                </MenuItem>
                                <MenuItem onSelect={() => request(member, "transfer")}>
                                  Transferir propriedade
                                </MenuItem>
                              </>
                            )}
                            {canPromote && canRemove && <MenuSeparator />}
                            {canRemove && (
                              <>
                                <MenuItem destructive onSelect={() => request(member, "removed")}>
                                  Remover do clube
                                </MenuItem>
                                <MenuItem destructive onSelect={() => request(member, "banned")}>
                                  Banir
                                </MenuItem>
                              </>
                            )}
                          </MenuContent>
                        </Menu>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            {manager && banned.length > 0 && (
              <ListSection
                title="Banidos"
                footer="Remover o banimento não devolve a pessoa ao clube: ela poderá entrar de novo com um convite."
              >
                {banned.map((member) => (
                  <ListRow
                    key={member.user_id}
                    leading={
                      <PersonAvatar
                        person={{ ...member, id: member.user_id }}
                        decorative
                        className="my-2.5"
                        avatarClassName="size-10"
                      />
                    }
                    title={<PersonLink person={{ ...member, id: member.user_id }} />}
                    subtitle="Banido"
                    trailing={
                      (club.role === "owner" || member.role === "member") && (
                        <Button variant="gray" size="sm" onClick={() => request(member, "unban")}>
                          Desbanir
                        </Button>
                      )
                    }
                  />
                ))}
              </ListSection>
            )}

            {club.role !== "owner" && me && (
              <ListSection>
                <ListRow
                  title={<span className="tone-negative tone-text">Sair do clube</span>}
                  onClick={() => request(me, "leave")}
                />
              </ListSection>
            )}
          </DelayedSkeleton>
        )}
      </div>

      <Confirm
        open={Boolean(pending)}
        onOpenChange={(open) => !open && setPending(null)}
        title={confirmation && pending ? confirmation.title(pending.member.name) : ""}
        message={confirmation?.message}
        confirmLabel={confirmation?.confirm}
        destructive={confirmation?.destructive}
        onConfirm={async () => {
          if (pending) await act(pending.member, pending.action);
        }}
      />
    </div>
  );
}
