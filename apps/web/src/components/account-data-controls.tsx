"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./app-provider";
import { exportLocalNotes } from "@/lib/local-notes";
import { apiFetch } from "@/lib/api-client";

function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/**
 * Downloads the server-side account export. Fetched instead of linked: a plain link replaced the
 * whole app (and an installed PWA has no back button) with raw JSON whenever the export failed.
 */
export function ExportAccountDataButton({
  label,
  onMessage,
}: {
  label: string;
  onMessage: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className="block text-violet-300 disabled:opacity-50"
      onClick={async () => {
        setBusy(true);
        onMessage("Preparando seus dados…");
        try {
          const response = await apiFetch("/api/account/export", {
            cache: "no-store",
          });
          if (!response.ok) {
            const body = (await response.json().catch(() => null)) as {
              error?: unknown;
            } | null;
            onMessage(
              typeof body?.error === "string"
                ? body.error
                : "Não foi possível exportar seus dados. Tente novamente.",
            );
            return;
          }
          downloadBlob(await response.blob(), "meus-dados.json");
          onMessage("Exportação baixada.");
        } catch {
          onMessage(
            "Não foi possível conectar. Confira sua internet e tente novamente.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Exportando…" : label}
    </button>
  );
}

export function AccountDataControls() {
  const { user, isDemo } = useApp();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; name: string | null }[]>(
    [],
  );
  const [revision, setRevision] = useState(0);
  const [push, setPush] = useState(true);
  // The push toggle stays disabled until the stored preference is known, so a slow or failed load
  // cannot be mistaken for "enabled" and written back.
  const [pushLoaded, setPushLoaded] = useState(false);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      const [{ data: p, error: preferenceError }, { data }] = await Promise.all(
        [
          db
            .from("account_preferences")
            .select("push_enabled")
            .eq("user_id", user.id)
            .maybeSingle(),
          db
            .from("user_blocks")
            .select("blocked_user_id")
            .eq("user_id", user.id),
        ],
      );
      if (alive && !preferenceError) {
        setPush(p?.push_enabled ?? true);
        setPushLoaded(true);
      }
      const ids = (data || []).map((x) => x.blocked_user_id);
      const { data: people } = ids.length
        ? await db.from("profiles").select("id,name").in("id", ids)
        : { data: [] };
      if (alive)
        setBlocked(
          ids.map(
            (id) =>
              (people || []).find((person) => person.id === id) || {
                id,
                name: null,
              },
          ),
        );
    })().catch(() => undefined);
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
          disabled={busy || isDemo || !pushLoaded}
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
      <ExportAccountDataButton
        label="Baixar meus dados"
        onMessage={setMessage}
      />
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
