"use client";

import { DIARY_VISIBILITY_LABELS, followRequestLabels, libraryVisibilityLabels, privacyLabels, type DiaryVisibility } from "@clube-do-jogo/domain";
import type { AccountPreferencesChange, LibraryVisibility } from "@clube-do-jogo/data";
import { BlockedPeople } from "@/components/account-data-controls";
import { useDiary } from "@/components/diary/scope";
import { useFollowRequests } from "@/components/notifications/follow-requests";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { RowSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { invalidateStaleQueries, setQueryData } from "@/hooks/use-stale-query";
import { PreferencesFailed, useAccountPreferences } from "../preferences";
import { queryKeys, queryInvalidations } from "@clube-do-jogo/data";

function optionsOf<T extends string>(labels: Readonly<Record<T, string>>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

const NEW_ITEMS = optionsOf<DiaryVisibility>(DIARY_VISIBILITY_LABELS);
const LIBRARY = optionsOf<LibraryVisibility>(libraryVisibilityLabels);

export default function PrivacySettings() {
  const { preferences, locked, loading, loadFailed, retry, update } = useAccountPreferences();
  const { cacheKey, userId } = useDiary();
  const requests = useFollowRequests();
  const waiting = requests.data?.length ?? 0;
  const hidden = loading ? "invisible" : undefined;

  async function change(next: AccountPreferencesChange) {
    if (!(await update(next))) return;
    if (next.diary_visibility) setQueryData(cacheKey(queryKeys.diary.visibility), next.diary_visibility);
    if (next.profile_locked !== undefined) {
      queryInvalidations.afterPrivacyChanged(userId ?? "").forEach(invalidateStaleQueries);
      void requests.refresh();
    }
  }

  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Privacidade" />
      {loadFailed && <PreferencesFailed onRetry={retry} />}
      <ListSection footer={privacyLabels.lockedNote}>
        <ListRow
          title={privacyLabels.locked}
          trailing={
            <span className={hidden}>
              <Switch
                label={privacyLabels.locked}
                checked={preferences.profile_locked}
                disabled={locked || !preferences.can_lock_profile}
                onCheckedChange={(profile_locked) => void change({ profile_locked })}
              />
            </span>
          }
        />
        {waiting > 0 && <ListRow title={followRequestLabels.title} href="/atividade" trailing={<span className="tabular">{waiting}</span>} />}
      </ListSection>
      <ListSection title={privacyLabels.audience} footer={privacyLabels.notes}>
        <ListRow
          title={privacyLabels.newItems}
          trailing={
            <span className={hidden}>
              <RowSelect
                label={privacyLabels.newItems}
                disabled={locked || !preferences.can_lock_profile}
                value={preferences.diary_visibility}
                options={NEW_ITEMS}
                onValueChange={(diary_visibility) => void change({ diary_visibility })}
              />
            </span>
          }
        />
        <ListRow
          title={privacyLabels.library}
          trailing={
            <span className={hidden}>
              <RowSelect
                label={privacyLabels.library}
                disabled={locked}
                value={preferences.library_visibility}
                options={LIBRARY}
                onValueChange={(library_visibility) => void change({ library_visibility })}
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
