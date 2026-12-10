"use client";

import { useMemo } from "react";
import { useThread as useSharedThread, type ThreadAuthor } from "@clube-do-jogo/client";
import type { ThreadKind } from "@clube-do-jogo/domain";
import { useApp } from "@/components/app-provider";

export function useThread(kind: ThreadKind, threadId: string | null) {
  const { user, profile } = useApp();
  const myId = user?.id || "";
  const author = useMemo<ThreadAuthor>(
    () => ({
      id: myId,
      name: profile?.name || "Você",
      avatar_url: profile?.avatar_url || null,
      avatar_crop: profile?.avatar_crop || null,
    }),
    [myId, profile],
  );
  return { ...useSharedThread(kind, threadId, author), myId };
}
