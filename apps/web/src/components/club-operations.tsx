"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useClub } from "./club-provider";
import { createClient } from "@/lib/supabase/client";
import { Confirm } from "./ui/confirm";
import { ListRow, ListSection } from "./ui/list";
import { useApp } from "./app-provider";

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
