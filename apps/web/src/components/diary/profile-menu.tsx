"use client";

import { useState } from "react";
import { Ban, Ellipsis, Flag, Share2, UserMinus } from "lucide-react";
import { fetchIsBlocked, fetchSharedClubs, removeFollower, reportMember, saveBlock, queryKeys, queryInvalidations } from "@clube-do-jogo/data";
import { followerRemovedLabel, followRequestLabels } from "@clube-do-jogo/domain";
import { useClub } from "@/components/club-context";
import { overMediaButton } from "@/components/game-hero";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { invalidateStaleQueries, useStaleQuery } from "@/hooks/use-stale-query";
import { cn } from "@/lib/utils";
import { useFollowGraph } from "./follow-button";
import { personal, useDiary } from "./scope";

export const ProfileMenu = personal(function ProfileMenu({ profileId, name, onShare }: { profileId: string; name: string; onShare: () => void }) {
  const { supabase, userId, isDemo } = useDiary();
  const { clubs } = useClub();
  const { show } = useToast();
  const [blocking, setBlocking] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [club, setClub] = useState("");
  const [busy, setBusy] = useState(false);
  const enabled = Boolean(userId) && !isDemo;
  const graph = useFollowGraph();
  const blocked = useStaleQuery<boolean>(
    queryKeys.profileBlocked(profileId),
    () => fetchIsBlocked(supabase, userId!, profileId),
    enabled,
  );
  const memberships = useStaleQuery<string[]>(
    queryKeys.profileClubs(profileId),
    () => fetchSharedClubs(supabase, profileId),
    enabled && clubs.length > 0,
  );
  const together = clubs.filter((entry) => memberships.data?.includes(entry.id));
  const clubId = club || together[0]?.id;

  async function dismissFollower() {
    try {
      await removeFollower(supabase, profileId);
    } catch {
      show({ message: "Não foi possível remover.", tone: "error" });
      return;
    }
    void graph.refresh();
    show({ message: followerRemovedLabel(name) });
  }

  async function setBlocked(next: boolean) {
    try {
      await saveBlock(supabase, userId!, profileId, next);
    } catch {
      show({ message: next ? "Não foi possível bloquear." : "Não foi possível desbloquear.", tone: "error" });
      return;
    }
    blocked.setData(next);
    queryInvalidations.afterBlockChanged().forEach(invalidateStaleQueries);
    void graph.refresh();
    show({ message: next ? `${name} bloqueado para você` : `${name} desbloqueado` });
  }

  async function report(event: React.FormEvent) {
    event.preventDefault();
    if (!clubId) return;
    setBusy(true);
    try {
      await reportMember(supabase, { clubId, userId: userId!, profileId, reason: reason.trim() });
    } catch {
      show({ message: "Não foi possível enviar a denúncia.", tone: "error" });
      return;
    } finally {
      setBusy(false);
    }
    setReporting(false);
    setReason("");
    show({ message: "Denúncia enviada aos administradores" });
  }

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button type="button" aria-label="Mais opções do perfil" className={cn("hit", overMediaButton)}>
            <Ellipsis aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem icon={<Share2 />} onSelect={onShare}>
            Compartilhar
          </MenuItem>
          {enabled && blocked.data !== undefined && (
            <>
              <MenuSeparator />
              {graph.data?.followers.includes(profileId) && (
                <MenuItem icon={<UserMinus />} destructive onSelect={() => void dismissFollower()}>
                  {followRequestLabels.remove}
                </MenuItem>
              )}
              <MenuItem icon={<Ban />} destructive={!blocked.data} onSelect={() => (blocked.data ? void setBlocked(false) : setBlocking(true))}>
                {blocked.data ? "Desbloquear" : "Bloquear"}
              </MenuItem>
            </>
          )}
          {together.length > 0 && (
            <MenuItem icon={<Flag />} destructive onSelect={() => setReporting(true)}>
              Denunciar
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      <Confirm
        open={blocking}
        onOpenChange={setBlocking}
        title={`Bloquear ${name}?`}
        message="Você pode desbloquear em Ajustes, Privacidade."
        confirmLabel="Bloquear"
        destructive
        onConfirm={() => setBlocked(true)}
      />
      <Sheet open={reporting} onOpenChange={(open) => !busy && setReporting(open)} title={`Denunciar ${name}`} dirty={Boolean(reason.trim())}>
        <form onSubmit={(event) => void report(event)} className="space-y-4 pt-1">
          <p className="text-subhead text-label-2">
            {together.length > 1 ? "Só os administradores do clube escolhido" : `Só os administradores de ${together[0]?.name}`} leem o que você enviar.
          </p>
          {together.length > 1 && (
            <Select
              label="Clube"
              value={clubId ?? ""}
              onValueChange={setClub}
              options={together.map((entry) => ({ value: entry.id, label: entry.name }))}
            />
          )}
          <TextArea
            label="O que aconteceu?"
            required
            minLength={5}
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Button type="submit" block loading={busy} disabled={reason.trim().length < 5}>
            Enviar denúncia
          </Button>
        </form>
      </Sheet>
    </>
  );
});
