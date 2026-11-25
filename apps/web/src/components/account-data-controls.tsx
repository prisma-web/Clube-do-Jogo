"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./app-provider";
import { exportLocalNotes } from "@/lib/local-notes";
import { apiFetch } from "@/lib/api-client";
import { Download, NotebookPen } from "lucide-react";
import { Button } from "./ui/button";
import { Confirm } from "./ui/confirm";
import { ListRow, ListSection } from "./ui/list";
import { useToast } from "./ui/toast";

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
 * Returns the action and its busy flag, for a list row or a button.
 */
export function useAccountExport(onMessage: (message: string, tone?: "error") => void) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await apiFetch("/api/account/export", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
        onMessage(
          typeof body?.error === "string"
            ? body.error
            : "Não foi possível exportar seus dados. Tente novamente.",
          "error",
        );
        return;
      }
      downloadBlob(await response.blob(), "meus-dados.json");
      onMessage("Exportação baixada");
    } catch {
      onMessage("Não foi possível conectar. Confira sua internet e tente novamente.", "error");
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

/** Dados da conta: exportações, pessoas bloqueadas e pedido de exclusão (seções de lista agrupada). */
export function AccountDataControls() {
  const { user, isDemo } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [blocked, setBlocked] = useState<{ id: string; name: string | null }[]>([]);
  const say = (message: string, tone?: "error") => toast.show({ message, tone });
  const accountExport = useAccountExport(say);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    const db = createClient();
    void (async () => {
      const { data } = await db.from("user_blocks").select("blocked_user_id").eq("user_id", user.id);
      const ids = (data || []).map((x) => x.blocked_user_id);
      const { data: people } = ids.length
        ? await db.from("profiles").select("id,name").in("id", ids)
        : { data: [] };
      if (alive)
        setBlocked(ids.map((id) => (people || []).find((person) => person.id === id) || { id, name: null }));
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [user, isDemo]);

  async function exportNotes() {
    setBusy(true);
    try {
      const notes = await exportLocalNotes(user!.id);
      downloadBlob(
        new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), notes }, null, 2)], {
          type: "application/json",
        }),
        "anotacoes-deste-dispositivo.json",
      );
      say(`${notes.length} anotações locais exportadas`);
    } catch {
      say("Não foi possível exportar as anotações deste dispositivo.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function unblock(person: { id: string; name: string | null }) {
    const previous = blocked;
    setBlocked((current) => current.filter((item) => item.id !== person.id));
    const { error } = await createClient()
      .from("user_blocks")
      .delete()
      .eq("user_id", user!.id)
      .eq("blocked_user_id", person.id);
    if (error) {
      setBlocked(previous);
      say("Não foi possível desbloquear.", "error");
      return;
    }
    toast.show({
      message: `${person.name || "Membro"} desbloqueado`,
      undo: () => {
        setBlocked(previous);
        void createClient()
          .from("user_blocks")
          .upsert({ user_id: user!.id, blocked_user_id: person.id })
          .then(({ error: undoError }) => {
            if (undoError) setBlocked((current) => current.filter((item) => item.id !== person.id));
          });
      },
    });
  }

  return (
    <>
      <ListSection title="Seus dados">
        <ListRow
          leading={<Download className="size-5" />}
          title="Baixar meus dados"
          subtitle="Perfil, biblioteca, votos e comentários"
          trailing={accountExport.busy ? <span className="text-subhead">Preparando…</span> : undefined}
          onClick={() => void accountExport.run()}
        />
        <ListRow
          leading={<NotebookPen className="size-5" />}
          title="Exportar anotações deste aparelho"
          trailing={busy ? <span className="text-subhead">Exportando…</span> : undefined}
          onClick={user ? () => void exportNotes() : undefined}
        />
      </ListSection>

      {blocked.length > 0 && (
        <ListSection title="Pessoas bloqueadas">
          {blocked.map((person) => (
            <ListRow
              key={person.id}
              title={person.name || "Membro"}
              trailing={
                <Button variant="gray" size="sm" onClick={() => void unblock(person)}>
                  Desbloquear
                </Button>
              }
            />
          ))}
        </ListSection>
      )}

      <ListSection footer="A solicitação é registrada para processamento. Antes da exclusão, a propriedade dos seus clubes e os registros de compras precisam ser tratados. Nada é apagado imediatamente.">
        <ListRow
          title={<span className="tone-negative tone-text">Solicitar exclusão da conta</span>}
          onClick={isDemo ? undefined : () => setDeleting(true)}
        />
      </ListSection>
      <Confirm
        open={deleting}
        onOpenChange={setDeleting}
        title="Solicitar a exclusão da sua conta?"
        message="O pedido será revisado antes de qualquer dado ser apagado."
        confirmLabel="Solicitar"
        destructive
        onConfirm={async () => {
          const { error } = await createClient().from("account_deletion_requests").insert({ user_id: user!.id });
          say(
            error?.code === "23505"
              ? "Sua solicitação já está registrada"
              : error
                ? "Não foi possível registrar a solicitação."
                : "Solicitação registrada. O processamento requer a revisão das obrigações de retenção.",
            error && error.code !== "23505" ? "error" : undefined,
          );
        }}
      />
    </>
  );
}
