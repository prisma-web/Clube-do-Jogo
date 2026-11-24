"use client";

import { FriendActivity } from "@/components/diary/friend-activity";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { Badge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { useNotificationBadgeValues } from "@/hooks/use-notification-badges";
import { useUrlTab } from "@/hooks/use-url-state";

/**
 * Atividade: the notification center (clubs, replies and mentions) and what the people you follow have
 * been logging. Switching between the two is instant; each keeps its place in the page.
 */
export default function AtividadePage() {
  const badges = useNotificationBadgeValues();
  const [tab, setTab] = useUrlTab("aba", ["notificacoes", "amigos"] as const, "notificacoes");
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <h1 className="font-display hidden text-large-title text-label min-[900px]:block">Atividade</h1>
      <Segmented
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
      <div className="min-h-[60svh]">{tab === "notificacoes" ? <NotificationCenter /> : <FriendActivity />}</div>
    </div>
  );
}
