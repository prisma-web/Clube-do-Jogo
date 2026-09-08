"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./app-provider";
import { exportLocalNotes } from "@/lib/local-notes";
export function AccountDataControls() {
  const { user, isDemo } = useApp();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; name: string | null }[]>(
    [],
  );
  const [revision, setRevision] = useState(0);
  const [push, setPush] = useState(true);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      const { data } = await db
        .from("user_blocks")
        .select("blocked_user_id")
        .eq("user_id", user.id);
      const { data: people } = await db
        .from("profiles")
        .select("id,name")
        .in(
          "id",
          (data || []).map((x) => x.blocked_user_id),
        );
      const { data: p } = await db
        .from("account_preferences")
        .select("push_enabled")
        .eq("user_id", user.id)
        .maybeSingle();
      if (alive) {
        setBlocked(people || []);
        setPush(p?.push_enabled ?? true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user, isDemo, revision]);
  return (
    <section className="mt-8 space-y-4 border-t border-white/10 pt-6">
      <h2 className="text-xl font-bold">Seus dados e notificações</h2>
      <label className="flex gap-3">
        <input
          type="checkbox"
          disabled={busy || isDemo}
          checked={push}
          onChange={async (e) => {
            const next = e.target.checked;
            setBusy(true);
            const { error } = await createClient()
              .from("account_preferences")
              .upsert({ user_id: user?.id, push_enabled: next });
            if (error) setMessage("Não foi possível salvar.");
            else setPush(next);
            setBusy(false);
          }}
        />
        Receber notificações dos meus clubes
      </label>
      <a href="/api/account/export" className="block text-violet-300">
        Baixar meus dados
      </a>
      <button
        disabled={busy || !user}
        className="rounded-lg border border-white/20 px-4 py-3"
        onClick={async () => {
          setBusy(true);
          try {
            const notes = await exportLocalNotes(user!.id);
            const href = URL.createObjectURL(
              new Blob(
                [
                  JSON.stringify(
                    { exportedAt: new Date().toISOString(), notes },
                    null,
                    2,
                  ),
                ],
                { type: "application/json" },
              ),
            );
            const link = document.createElement("a");
            link.href = href;
            link.download = "anotacoes-deste-dispositivo.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
            setMessage(`${notes.length} anotações locais exportadas.`);
          } catch {
            setMessage(
              "Não foi possível exportar as anotações deste dispositivo.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Exportar anotações deste dispositivo
      </button>
      {!!blocked.length && (
        <div>
          <h3 className="font-bold">Pessoas bloqueadas</h3>
          <ul className="space-y-2">
            {blocked.map((p) => (
              <li key={p.id} className="flex items-center justify-between">
                <span>{p.name || "Membro"}</span>
                <button
                  disabled={busy}
                  className="px-3 py-2 text-violet-300"
                  onClick={async () => {
                    setBusy(true);
                    const { error } = await createClient()
                      .from("user_blocks")
                      .delete()
                      .eq("user_id", user!.id)
                      .eq("blocked_user_id", p.id);
                    if (error) setMessage("Não foi possível desbloquear.");
                    setRevision((v) => v + 1);
                    setBusy(false);
                  }}
                >
                  Desbloquear
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="rounded-xl border border-red-300/20 p-4">
        <h3 className="font-bold">Solicitar exclusão da conta</h3>
        <p className="my-3 text-sm text-zinc-400">
          A solicitação será registrada para processamento. Antes da exclusão, a
          propriedade dos seus clubes e os registros de compras precisam ser
          tratados. Nada será apagado imediatamente.
        </p>
        <button
          disabled={busy || isDemo}
          className="rounded border border-red-300/30 px-4 py-3 text-red-300"
          onClick={async () => {
            if (
              !window.confirm(
                "Registrar uma solicitação de exclusão da sua conta?",
              )
            )
              return;
            setBusy(true);
            const { error } = await createClient()
              .from("account_deletion_requests")
              .insert({ user_id: user?.id });
            setMessage(
              error?.code === "23505"
                ? "Sua solicitação já está registrada."
                : error
                  ? "Não foi possível registrar."
                  : "Solicitação registrada. O processamento requer a revisão das obrigações de retenção.",
            );
            setBusy(false);
          }}
        >
          Solicitar exclusão
        </button>
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
