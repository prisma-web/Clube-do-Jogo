"use client";

import { Plus } from "lucide-react";
import { LIBRARY_TABS, libraryLabels } from "@clube-do-jogo/domain";
import { openRegistroSheet } from "@/components/registros/registro-store";
import { IconButton } from "@/components/ui/button";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useUrlDialog } from "@/hooks/use-url-state";

export function useLibraryTab() {
  return useTabParam("aba", LIBRARY_TABS, "jogos");
}

export function LibraryAddButton() {
  const [tab] = useLibraryTab();
  const addingGame = useUrlDialog("adicionar-jogo");
  const creatingList = useUrlDialog("nova-lista");
  const add = () => {
    if (tab === "jogos") addingGame.show();
    else if (tab === "diario") openRegistroSheet({ kind: "pick" });
    else creatingList.show();
  };
  return (
    <IconButton label={libraryLabels.add[tab]} variant="tinted" onClick={add}>
      <Plus />
    </IconButton>
  );
}
