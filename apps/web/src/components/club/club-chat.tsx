"use client";

import { createPortal } from "react-dom";
import { Maximize2, X } from "lucide-react";
import { clubDesktopLabels } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useAppPick } from "@/components/app-provider";
import { useClub } from "@/components/club-provider";
import { Conversation } from "@/components/conversation/conversation";
import { useViewerFinishedGameIds } from "@/components/progress-list";
import { IconButton } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePersistentState } from "@/hooks/use-persistent-state";
import { useRailWide } from "@/hooks/use-rail";


export function useClubThreadId() {
  const { activeCycle, isDemo } = useAppPick("activeCycle", "isDemo");
  return activeCycle?.id || (isDemo && activeCycle ? `demo-${activeCycle.month}` : null);
}

export function useClubChat() {
  const threadId = useClubThreadId();
  const fits = useMediaQuery(useRailWide() ? "(min-width: 1440px)" : "(min-width: 1280px)");
  const [open, setOpen, ready] = usePersistentState("club:conversation-panel", true);
  return { threadId, fits, shown: Boolean(threadId) && fits && ready && open, setOpen };
}

export function ClubChat({ threadId, onHide }: { threadId: string; onHide: () => void }) {
  const { club } = useClub();
  const { activeCycle } = useAppPick("activeCycle");
  const finishedGameIds = useViewerFinishedGameIds(activeCycle?.game_id);
  const game = activeCycle?.game?.title;
  return createPortal(
    <aside aria-label={clubDesktopLabels.conversation} className="club-chat text-label">
      <Conversation
        key={threadId}
        panel
        kind="cycle"
        threadId={threadId}
        startAtEnd
        viewerFinishedGameIds={finishedGameIds}
        emptyMessage={game ? `Comece a conversa sobre ${game}.` : undefined}
        header={() => (
          <header className="flex h-[70px] shrink-0 items-center gap-1 border-b border-separator pl-5 pr-3">
            <h2 className="min-w-0 flex-1 truncate text-headline text-label">{clubDesktopLabels.conversation}</h2>
            <Link
              href={`/c/${club!.slug}/conversa`}
              aria-label={clubDesktopLabels.expandConversation}
              title={clubDesktopLabels.expandConversation}
              className="grid size-10 place-items-center rounded-button text-label-2 transition-colors hover:bg-fill-4 hover:text-label"
            >
              <Maximize2 aria-hidden className="size-4" />
            </Link>
            <IconButton label={clubDesktopLabels.hideConversation} variant="plain" onClick={onHide} className="size-10">
              <X />
            </IconButton>
          </header>
        )}
      />
    </aside>,
    document.body,
  );
}
