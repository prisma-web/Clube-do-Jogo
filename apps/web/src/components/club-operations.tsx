"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "./ui/button";
import { Confirm } from "./ui/confirm";
import { ListRow, ListSection } from "./ui/list";
import { ListSkeleton } from "./ui/skeleton";
import { useToast } from "./ui/toast";
import { useApp } from "./app-provider";

type Invite = {
  id: string;
  uses: number;
  max_uses: number | null;
  revoked_at: string | null;
  expires_at: string | null;
};

function inviteState(invite: Invite) {
  if (invite.revoked_at) return "Revogado";
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) return "Expirado";
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) return "Esgotado";
  return null;
}

/** Convites recentes do clube (administradores): usos, validade e revogação. `revision` recarrega a lista. */
export function ClubInvites({ revision = 0 }: { revision?: number }) {
  const { club } = useClub();
  const { showError } = useApp();
  const toast = useToast();
  const [revoking, setRevoking] = useState<Invite | null>(null);
  const admin = !!club && club.role !== "member";
  const query = useStaleQuery<Invite[]>(
    "club-invites",
    async () => {
      const { data, error } = await createClient()
        .from("club_invites")
        .select("id,uses,max_uses,revoked_at,expires_at")
        .eq("club_id", club!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data || []) as Invite[];
    },
    admin,
    { revision },
  );
  if (!club || !admin) return null;
  const invites = query.data;
  if (invites === undefined)
    return query.status === "error" ? null : (
      <div className="ui-skeleton">
        <ListSkeleton count={1} />
      </div>
    );
  if (!invites.length) return null;
  return (
    <>
      <ListSection title="Convites recentes">
        {invites.map((invite) => {
          const state = inviteState(invite);
          return (
            <ListRow
              key={invite.id}
              title={`${invite.uses} de ${invite.max_uses ?? "∞"} ${invite.max_uses === 1 ? "uso" : "usos"}`}
              subtitle={
                state ||
                (invite.expires_at
                  ? `Vale até ${new Date(invite.expires_at).toLocaleDateString("pt-BR")}`
                  : "Sem data de validade")
              }
              trailing={
                !state && (
                  <Button variant="gray" size="sm" onClick={() => setRevoking(invite)}>
                    Revogar
                  </Button>
                )
              }
            />
          );
        })}
      </ListSection>
      <Confirm
        open={Boolean(revoking)}
        onOpenChange={(open) => !open && setRevoking(null)}
        title="Revogar este convite?"
        message="O link deixa de funcionar para quem ainda não entrou."
        confirmLabel="Revogar"
        destructive
        onConfirm={async () => {
          if (!revoking) return;
          const { error } = await createClient().rpc("revoke_club_invite", { target_invite: revoking.id });
          if (error) showError(error);
          else {
            query.setData((current) =>
              (current || []).map((item) =>
                item.id === revoking.id ? { ...item, revoked_at: new Date().toISOString() } : item,
              ),
            );
            toast.show({ message: "Convite revogado" });
          }
        }}
      />
    </>
  );
}

/** Arquivar o clube (só o dono): encerra o acesso sem apagar o histórico nem as bibliotecas pessoais. */
export function ArchiveClub() {
  const { club, refresh } = useClub();
  const { showError } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!club || club.role !== "owner") return null;
  return (
    <>
      <ListSection footer="O acesso é encerrado para todos, sem apagar o histórico nem as bibliotecas pessoais.">
        <ListRow
          title={<span className="tone-negative tone-text">Arquivar clube</span>}
          onClick={() => setOpen(true)}
        />
      </ListSection>
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title={`Arquivar ${club.name}?`}
        message="O acesso será encerrado, sem apagar o histórico nem as bibliotecas pessoais."
        confirmLabel="Arquivar"
        destructive
        onConfirm={async () => {
          const { error } = await createClient().rpc("archive_club", { target_club: club.id });
          if (error) {
            showError(error);
            return;
          }
          refresh();
          router.push("/clubes");
        }}
      />
    </>
  );
}
