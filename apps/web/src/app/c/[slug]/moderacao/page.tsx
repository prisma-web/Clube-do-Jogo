"use client";
import { useState } from "react";
import { useClub } from "@/components/club-provider";
import { useAppPick } from "@/components/app-provider";
import { createDataPort } from "@/lib/supabase/client";
import { keys, patchQuery, rereadThreads, useClientSession, useClubModeration } from "@clube-do-jogo/client";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { Page, PageHeader, SectionHeader } from "@/components/ui/page";
import { DelayedSkeleton, Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { blockUser, fileClubReport, setClubReportResolved } from "@clube-do-jogo/data";
import { clubAuditActionLabel, clubReportStatusLabels } from "@clube-do-jogo/domain";
import {
  CLUB_REPORT_MAX,
  CLUB_REPORT_MIN,
  canManageClub,
  clubReportReady,
  reportTargetOptions,
  withReportResolved,
  type ClubModerationData,
  type ClubReport,
} from "@clube-do-jogo/domain/club-admin";
import { formatShortDateTime } from "@clube-do-jogo/domain/when";

type Report = ClubReport;
type Data = ClubModerationData;


export default function Moderation() {
  const { club } = useClub();
  const { user, showError } = useAppPick("user", "showError");
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const clubId = club?.id;
  const admin = !!club && canManageClub(club.role);
  const session = useClientSession();
  const queryClient = useQueryClient();
  const query = useClubModeration(clubId ?? null, admin);
  if (!club) return null;
  const data = query.data;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!user || !clubId) return;
    setBusy(true);
    try {
      await fileClubReport(createDataPort().database, { clubId, reporterId: user.id, targetUserId: target || null, reason });
    } catch (error) {
      setBusy(false);
      showError(error);
      return;
    }
    setBusy(false);
    setReason("");
    toast.show({ message: "Denúncia enviada aos administradores" });
    void query.refetch();
  }

  async function block() {
    setBusy(true);
    try {
      await blockUser(createDataPort().database, user!.id, target);
      rereadThreads(queryClient);
      toast.show({ message: "Membro bloqueado para você" });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function setResolved(report: Report, resolved: boolean, announce = true) {
    const resolved_at = resolved ? new Date().toISOString() : null;
    const apply = (value: string | null) =>
      patchQuery<Data>(queryClient, keys.clubModeration(session, clubId!, admin), (current) =>
        withReportResolved(current, report.id, value),
      );
    apply(resolved_at);
    try {
      await setClubReportResolved(createDataPort().database, report.id, resolved_at);
    } catch (error) {
      apply(report.resolved_at);
      showError(error);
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
          options={reportTargetOptions(data?.members || [], user?.id ?? null)}
        />
        <TextArea
          label="O que aconteceu?"
          required
          minLength={CLUB_REPORT_MIN}
          maxLength={CLUB_REPORT_MAX}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {target && (
            <Button variant="gray" disabled={busy} onClick={() => void block()}>
              Bloquear para mim
            </Button>
          )}
          <Button type="submit" loading={busy} disabled={!clubReportReady(reason)}>
            Enviar denúncia
          </Button>
        </div>
      </form>

      <section className="min-h-40">
        <SectionHeader title={admin ? "Denúncias do clube" : "Minhas denúncias"} />
        <DelayedSkeleton
          loading={query.isLoading}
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
                        {report.resolved_at ? clubReportStatusLabels.resolved : clubReportStatusLabels.open}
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
              {query.error && !data ? "Não foi possível carregar as denúncias." : "Nenhuma denúncia registrada."}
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
                    {clubAuditActionLabel(event.action)}
                  </span>
                  <time dateTime={event.created_at} className="tabular shrink-0 text-footnote text-label-2">
                    {formatShortDateTime(event.created_at)}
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
