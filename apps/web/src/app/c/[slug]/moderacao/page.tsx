"use client";
import { useState } from "react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { Page, PageHeader, SectionHeader } from "@/components/ui/page";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

type Report = { id: string; reason: string; resolved_at: string | null; created_at?: string };
type AuditEvent = { id: string; action: string; created_at: string };
type Data = { reports: Report[]; events: AuditEvent[]; members: { id: string; name: string | null }[] };

/** O que cada registro administrativo quer dizer, em português. Códigos novos aparecem como vieram. */
const actionLabels: Record<string, string> = {
  "member.admin": "Membro promovido a administrador",
  "member.member": "Administrador voltou a ser membro",
  "member.transfer": "Propriedade do clube transferida",
  "member.removed": "Membro removido",
  "member.banned": "Membro banido",
  "member.unban": "Banimento removido",
  "member.leave": "Membro saiu do clube",
  "invite.create": "Convite criado",
  "invite.accept": "Convite aceito",
  "invite.revoke": "Convite revogado",
  "cycle.create": "Novo ciclo iniciado",
  "cycle.select": "Jogo do ciclo definido",
  "cycle.game_changed": "Jogo do ciclo trocado",
  "cycle.undo": "Decisão de ciclo desfeita",
  "cycle.redo": "Decisão de ciclo refeita",
  "settings.update": "Configurações alteradas",
  "club.archive": "Clube arquivado",
};

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export default function Moderation() {
  const { club } = useClub();
  const { user, showError } = useApp();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const clubId = club?.id;
  const admin = !!club && club.role !== "member";
  const query = useStaleQuery<Data>(
    `club-moderation:${admin}`,
    async () => {
      const db = createClient();
      const [reports, events, memberships] = await Promise.all([
        db
          .from("club_reports")
          .select("id,reason,resolved_at,created_at")
          .eq("club_id", clubId!)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          ? db
              .from("club_audit_events")
              .select("id,action,created_at")
              .eq("club_id", clubId!)
              .order("created_at", { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [] as AuditEvent[], error: null }),
        db.from("club_memberships").select("user_id").eq("club_id", clubId!).eq("status", "active"),
      ]);
      if (reports.error) throw reports.error;
      const profiles = await db
        .from("profiles")
        .select("id,name")
        .in(
          "id",
          (memberships.data || []).map((x) => x.user_id),
        );
      return {
        reports: (reports.data || []) as Report[],
        events: (events.data || []) as AuditEvent[],
        members: profiles.data || [],
      };
    },
    Boolean(clubId),
  );
  if (!club) return null;
  const data = query.data;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || !clubId) return;
    setBusy(true);
    const { error } = await createClient()
      .from("club_reports")
      .insert({ club_id: clubId, reporter_id: user.id, target_user_id: target || null, reason });
    setBusy(false);
    if (error) {
      showError(new Error("Não foi possível enviar a denúncia."));
      return;
    }
    setReason("");
    toast.show({ message: "Denúncia enviada aos administradores" });
    void query.refresh();
  }

  async function block() {
    setBusy(true);
    const { error } = await createClient()
      .from("user_blocks")
      .upsert({ user_id: user?.id, blocked_user_id: target });
    setBusy(false);
    if (error) showError(new Error("Não foi possível bloquear."));
    else toast.show({ message: "Membro bloqueado para você" });
  }

  async function setResolved(report: Report, resolved: boolean, announce = true) {
    const resolved_at = resolved ? new Date().toISOString() : null;
    const apply = (value: string | null) =>
      query.setData((current) =>
        current
          ? { ...current, reports: current.reports.map((r) => (r.id === report.id ? { ...r, resolved_at: value } : r)) }
          : current!,
      );
    apply(resolved_at);
    const { error } = await createClient().from("club_reports").update({ resolved_at }).eq("id", report.id);
    if (error) {
      apply(report.resolved_at);
      showError(new Error("Não foi possível atualizar a denúncia."));
      return;
    }
    if (announce)
      toast.show({
        message: resolved ? "Denúncia marcada como resolvida" : "Denúncia reaberta",
        undo: () => void setResolved({ ...report, resolved_at }, !resolved, false),
      });
  }

  return (
    <Page width="sm">
      <PageHeader back={`/c/${club.slug}/configuracoes`} title="Moderação" subtitle={club.name} />

      <form onSubmit={submit} className="card space-y-4 p-4">
        <div>
          <h2 className="text-headline text-label">Nova denúncia</h2>
          <p className="mt-0.5 text-subhead text-label-2">Só os administradores do clube leem o que você enviar.</p>
        </div>
        <Select
          label="Membro relacionado (opcional)"
          value={target}
          onValueChange={setTarget}
          options={[
            { value: "", label: "Sem membro específico" },
            ...(data?.members || [])
              .filter((m) => m.id !== user?.id)
              .map((m) => ({ value: m.id, label: m.name || "Membro" })),
          ]}
        />
        <TextArea
          label="O que aconteceu?"
          required
          minLength={5}
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} disabled={reason.trim().length < 5}>
            Enviar denúncia
          </Button>
          {target && (
            <Button variant="gray" disabled={busy} onClick={() => void block()}>
              Bloquear para mim
            </Button>
          )}
        </div>
      </form>

      <section className="min-h-40">
        <SectionHeader title={admin ? "Denúncias do clube" : "Minhas denúncias"} />
        <DelayedSkeleton
          loading={query.status === "loading"}
          fallback={<Skeleton className="mt-2 h-28 w-full rounded-card" />}
        >
          {data?.reports.length ? (
            <div className="card mt-2 overflow-hidden">
              <ul className="divide-y divide-separator">
                {data.reports.map((report) => (
                  <li key={report.id} className="px-4 py-3">
                    <p className="whitespace-pre-wrap text-body text-label [overflow-wrap:anywhere]">{report.reason}</p>
                    <div className="mt-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
                      <span
                        className={
                          report.resolved_at
                            ? "tone-positive tone-soft tone-text rounded-button px-2.5 py-0.5 text-footnote font-medium"
                            : "tone-warning tone-soft tone-text rounded-button px-2.5 py-0.5 text-footnote font-medium"
                        }
                      >
                        {report.resolved_at ? "Resolvida" : "Aberta"}
                      </span>
                      {admin && !report.resolved_at && (
                        <Button variant="tinted" size="sm" onClick={() => void setResolved(report, true)}>
                          Marcar resolvida
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2 text-subhead text-label-2">
              {query.status === "error" ? "Não foi possível carregar as denúncias." : "Nenhuma denúncia registrada."}
            </p>
          )}
        </DelayedSkeleton>
      </section>

      {admin && !!data?.events.length && (
        <section>
          <SectionHeader title="Histórico administrativo" />
          <div className="card mt-2 overflow-hidden">
            <ul className="divide-y divide-separator">
              {data.events.map((event) => (
                <li key={event.id} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2">
                  <span className="min-w-0 text-subhead text-label [overflow-wrap:anywhere]">
                    {actionLabels[event.action] || event.action}
                  </span>
                  <time dateTime={event.created_at} className="tabular shrink-0 text-footnote text-label-2">
                    {dateTime.format(new Date(event.created_at))}
                  </time>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </Page>
  );
}
