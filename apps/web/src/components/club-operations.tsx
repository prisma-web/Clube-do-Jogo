"use client";
import { useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { archiveClub } from "@clube-do-jogo/data";
import { canArchiveClub } from "@clube-do-jogo/domain/club-admin";
import { useClub } from "./club-provider";
import { createDataPort } from "@/lib/supabase/client";
import { Confirm } from "./ui/confirm";
import { ListRow, ListSection } from "./ui/list";
import { useAppPick } from "./app-provider";

export function ArchiveClub() {
  const { club, refresh } = useClub();
  const { showError } = useAppPick("showError");
  const router = useAppRouter();
  const [open, setOpen] = useState(false);
  if (!club || !canArchiveClub(club.role)) return null;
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
          try {
            await archiveClub(createDataPort().database, club.id);
          } catch (error) {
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
