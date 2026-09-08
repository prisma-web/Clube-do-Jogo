"use client";
import { useEffect, useState } from "react";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
export default function Moderation() {
  const { club } = useClub();
  const { user } = useApp();
  const [reason, setReason] = useState("");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [reports, setReports] = useState<
    { id: string; reason: string; resolved_at: string | null }[]
  >([]);
  const [events, setEvents] = useState<
    { id: string; action: string; created_at: string }[]
  >([]);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const clubId = club?.id;
  const admin = !!club && club.role !== "member";
  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      const [r, e, m] = await Promise.all([
        db
          .from("club_reports")
          .select("id,reason,resolved_at")
          .eq("club_id", clubId)
          .order("created_at", { ascending: false })
          .limit(100),
        admin
          ? db
              .from("club_audit_events")
              .select("id,action,created_at")
              .eq("club_id", clubId)
              .order("created_at", { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [] }),
        db
          .from("club_memberships")
          .select("user_id")
          .eq("club_id", clubId)
          .eq("status", "active"),
      ]);
      const p = await db
        .from("profiles")
        .select("id,name")
        .in(
          "id",
          (m.data || []).map((x) => x.user_id),
        );
      if (alive) {
        setReports(r.data || []);
        setEvents(e.data || []);
        setMembers(p.data || []);
      }
    })();
    return () => {
      alive = false;
    };
  }, [clubId, admin, revision]);
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="text-2xl font-bold">Moderação de {club?.name}</h1>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!user || !clubId) return;
          setBusy(true);
          const { error } = await createClient()
            .from("club_reports")
            .insert({
              club_id: clubId,
              reporter_id: user.id,
              target_user_id: target || null,
              reason,
            });
          setMessage(
            error
              ? "Não foi possível enviar."
              : "Denúncia enviada aos administradores.",
          );
          if (!error) {
            setReason("");
            setRevision((r) => r + 1);
          }
          setBusy(false);
        }}
      >
        <label className="block">
          Membro relacionado (opcional)
          <select
            className="mt-2 block w-full rounded bg-[var(--background)] p-3"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Sem membro específico</option>
            {members
              .filter((m) => m.id !== user?.id)
              .map((m) => (
                <option value={m.id} key={m.id}>
                  {m.name || "Membro"}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          O que aconteceu?
          <textarea
            className="mt-2 block min-h-28 w-full rounded bg-white/5 p-3"
            required
            minLength={5}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button disabled={busy} className="rounded bg-violet-600 px-4 py-3">
          Enviar denúncia
        </button>
        {target && (
          <button
            type="button"
            disabled={busy}
            className="ml-3 rounded border border-white/20 px-4 py-3"
            onClick={async () => {
              setBusy(true);
              const { error } = await createClient()
                .from("user_blocks")
                .upsert({ user_id: user?.id, blocked_user_id: target });
              setMessage(
                error
                  ? "Não foi possível bloquear."
                  : "Membro bloqueado para você.",
              );
              setBusy(false);
            }}
          >
            Bloquear para mim
          </button>
        )}
      </form>
      <p role="status">{message}</p>
      <section>
        <h2 className="font-bold">
          {admin ? "Denúncias do clube" : "Minhas denúncias"}
        </h2>
        <ul className="mt-3 space-y-4">
          {reports.map((r) => (
            <li key={r.id} className="rounded border border-white/10 p-4">
              <p className="whitespace-pre-wrap break-words">{r.reason}</p>
              <span className="text-sm text-zinc-400">
                {r.resolved_at ? "Resolvida" : "Aberta"}
              </span>
              {admin && !r.resolved_at && (
                <button
                  disabled={busy}
                  className="ml-3 px-3 py-2 text-violet-300"
                  onClick={async () => {
                    setBusy(true);
                    const { error } = await createClient()
                      .from("club_reports")
                      .update({ resolved_at: new Date().toISOString() })
                      .eq("id", r.id);
                    if (error) setMessage("Não foi possível resolver.");
                    setRevision((v) => v + 1);
                    setBusy(false);
                  }}
                >
                  Marcar resolvida
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      {admin && (
        <section>
          <h2 className="font-bold">Histórico administrativo</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id}>
                {new Date(e.created_at).toLocaleString("pt-BR")} · {e.action}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
