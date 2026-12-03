"use client";

import { FriendActivity } from "@/components/diary/friend-activity";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { Badge } from "@/components/ui/badge";
import { TabBar } from "@/components/ui/segmented";
import { TabPanel } from "@/components/ui/tab-swipe";
import { useTabParam } from "@/components/ui/use-tab-param";
import { useNotificationBadgeValues } from "@/hooks/use-notification-badges";

const TABS = ["notificacoes", "amigos"] as const;

export default function AtividadePage() {
  const badges = useNotificationBadgeValues();
  const [tab, setTab] = useTabParam("aba", TABS, "notificacoes");
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <h1 className="font-display hidden text-large-title text-label min-[900px]:block">Atividade</h1>
      <TabBar
        id="atividade"
        label="Seções da atividade"
        value={tab}
        onChange={setTab}
        className="flex w-full"
        options={[
          {
            value: "notificacoes",
            label: (
              <>
                Notificações
                <Badge count={badges.total} label={`${badges.total} não lidas`} />
              </>
            ),
          },
          { value: "amigos", label: "Amigos" },
        ]}
      />
      <TabPanel id="atividade" tabs={TABS} value={tab} className="min-h-[60svh]">
        {tab === "notificacoes" ? <NotificationCenter /> : <FriendActivity />}
      </TabPanel>
    </div>
  );
}
