"use client";

import { PushNotificationButton } from "@/components/push-notification-button";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Switch } from "@/components/ui/switch";
import { PreferencesFailed, useAccountPreferences } from "../preferences";

export default function NotificationSettings() {
  const { preferences, locked, loading, loadFailed, retry, update } = useAccountPreferences();
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Notificações" />
      {loadFailed && <PreferencesFailed onRetry={retry} />}
      <ListSection>
        <ListRow title="Neste aparelho" subtitle="Mesmo com o app fechado" trailing={<PushNotificationButton />} />
        <ListRow
          title="Avisos dos meus clubes"
          trailing={
            <span className={loading ? "invisible" : undefined}>
              <Switch
                label="Receber notificações dos meus clubes"
                checked={preferences.push_enabled}
                disabled={locked}
                onCheckedChange={(push_enabled) => void update({ push_enabled })}
              />
            </span>
          }
        />
      </ListSection>
    </Page>
  );
}
