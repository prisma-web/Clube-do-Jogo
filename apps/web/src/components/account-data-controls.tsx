"use client";
import { useEffect, useState } from "react";
import {
  apiRoutes,
  CfAccountDeletionError,
  deleteCfAccount,
  fetchBlockedPeople,
  requestAccountDeletion,
  saveBlock,
  type BlockedPerson,
} from "@clube-do-jogo/data";
import { ACCOUNT_MESSAGES, accountDeletionRefusal, GOOGLE_ACCOUNT_DELETION, unblockedMessage } from "@clube-do-jogo/domain";
import { webCf } from "@/lib/cf-ports";
import { createDataPort } from "@/lib/supabase/client";
import { useAppPick } from "./app-provider";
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

function useAccountExport(onMessage: (message: string, tone?: "error") => void) {
  const [busy, setBusy] = useState(false);
  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await apiFetch(apiRoutes.accountExport.path, { method: apiRoutes.accountExport.method, cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
        onMessage(
          typeof body?.error === "string" ? body.error : ACCOUNT_MESSAGES.exportFailed,
          "error",
        );
        return;
      }
      downloadBlob(await response.blob(), "meus-dados.json");
      onMessage(ACCOUNT_MESSAGES.exportDone);
    } catch {
      onMessage(ACCOUNT_MESSAGES.exportOffline, "error");
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

export function BlockedPeople() {
  const { user, isDemo } = useAppPick("user", "isDemo");
  const toast = useToast();
  const [blocked, setBlocked] = useState<BlockedPerson[]>([]);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    fetchBlockedPeople(createDataPort().database, user.id).then(
      (people) => {
        if (alive) setBlocked(people);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [user, isDemo]);

  async function unblock(person: BlockedPerson) {
    const previous = blocked;
    setBlocked((current) => current.filter((item) => item.id !== person.id));
    try {
      await saveBlock(createDataPort().database, user!.id, person.id, false);
    } catch {
      setBlocked(previous);
      toast.show({ message: ACCOUNT_MESSAGES.unblockFailed, tone: "error" });
      return;
    }
    toast.show({
      message: unblockedMessage(person.name),
      undo: () => {
        setBlocked(previous);
        saveBlock(createDataPort().database, user!.id, person.id, true).catch(() =>
          setBlocked((current) => current.filter((item) => item.id !== person.id)),
        );
      },
    });
  }

  if (!blocked.length) return null;
  return (
    <ListSection title="Pessoas bloqueadas">
      {blocked.map((person) => (
        <ListRow
          key={person.id}
          title={person.name || ACCOUNT_MESSAGES.memberFallback}
          trailing={
            <Button variant="gray" size="sm" onClick={() => void unblock(person)}>
              Desbloquear
            </Button>
          }
        />
      ))}
    </ListSection>
  );
}

export function AccountDataControls() {
  const { user, isDemo, signOut } = useAppPick("user", "isDemo", "signOut");
  const cf = webCf();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const say = (message: string, tone?: "error") => toast.show({ message, tone });
  const accountExport = useAccountExport(say);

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

  return (
    <>
      <ListSection title="Seus dados">
        <ListRow
          leading={<Download className="size-5" />}
          title="Baixar meus dados"
          subtitle="Perfil, biblioteca, votos e comentários"
          trailing={accountExport.busy ? <span className="text-subhead">Preparando…</span> : undefined}
          onClick={isDemo ? undefined : () => void accountExport.run()}
        />
        <ListRow
          leading={<NotebookPen className="size-5" />}
          title="Exportar anotações deste aparelho"
          trailing={busy ? <span className="text-subhead">Exportando…</span> : undefined}
          onClick={user ? () => void exportNotes() : undefined}
        />
      </ListSection>

      <ListSection footer={cf ? GOOGLE_ACCOUNT_DELETION.footer : ACCOUNT_MESSAGES.deletionFooter}>
        <ListRow
          title={<span className="tone-negative tone-text">{cf ? GOOGLE_ACCOUNT_DELETION.row : "Solicitar exclusão da conta"}</span>}
          onClick={isDemo ? undefined : () => setDeleting(true)}
        />
      </ListSection>
      <Confirm
        open={deleting}
        onOpenChange={setDeleting}
        title={cf ? GOOGLE_ACCOUNT_DELETION.title : ACCOUNT_MESSAGES.deletionTitle}
        message={cf ? GOOGLE_ACCOUNT_DELETION.message : ACCOUNT_MESSAGES.deletionMessage}
        confirmLabel={cf ? GOOGLE_ACCOUNT_DELETION.confirm : "Solicitar"}
        destructive
        onConfirm={async () => {
          if (cf) {
            try {
              await deleteCfAccount({ apiUrl: cf.backend.apiUrl, auth: cf.auth, platform: "web" });
            } catch (error) {
              say(error instanceof CfAccountDeletionError ? accountDeletionRefusal(error.status, error.body) : GOOGLE_ACCOUNT_DELETION.failed, "error");
              return;
            }
            say(GOOGLE_ACCOUNT_DELETION.done);
            await signOut().catch(() => undefined);
            window.location.replace("/entrar");
            return;
          }
          try {
            const result = await requestAccountDeletion(createDataPort().database, user!.id);
            say(result === "already-requested" ? ACCOUNT_MESSAGES.deletionAlready : ACCOUNT_MESSAGES.deletionDone);
          } catch {
            say(ACCOUNT_MESSAGES.deletionFailed, "error");
          }
        }}
      />
    </>
  );
}
