"use client";

import { BlockedPeople } from "@/components/account-data-controls";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { RowSelect } from "@/components/ui/select";
import { PreferencesFailed, useAccountPreferences } from "../preferences";

const LIBRARY_VISIBILITY = [
  { value: "private", label: "Somente eu" },
  { value: "club_members", label: "Meus clubes" },
];

export default function PrivacySettings() {
  const { preferences, locked, loading, loadFailed, retry, update } = useAccountPreferences();
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Privacidade" />
      {loadFailed && <PreferencesFailed onRetry={retry} />}
      <ListSection footer="Anotações são sempre privadas.">
        <ListRow
          title="Biblioteca"
          subtitle="Quem pode ver seus jogos"
          trailing={
            <span className={loading ? "invisible" : undefined}>
              <RowSelect
                label="Visibilidade da biblioteca"
                disabled={locked}
                value={preferences.library_visibility}
                options={LIBRARY_VISIBILITY}
                onValueChange={(library_visibility) => void update({ library_visibility }, "Visibilidade atualizada")}
              />
            </span>
          }
        />
        <ListRow title="Ver perfil como visitante" href="/perfil?visao=visitante" />
      </ListSection>
      <BlockedPeople />
    </Page>
  );
}
