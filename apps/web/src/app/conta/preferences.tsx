"use client";

import {
  DEFAULT_ACCOUNT_PREFERENCES,
  fetchAccountPreferences,
  saveAccountPreferences,
  type AccountPreferences,
  type AccountPreferencesChange,
} from "@clube-do-jogo/data";
import { ACCOUNT_MESSAGES } from "@clube-do-jogo/domain";
import { useEffect, useState } from "react";
import { useAppPick } from "@/components/app-provider";
import { Notice } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { createDataPort } from "@/lib/supabase/client";

export function useAccountPreferences() {
  const { user, isDemo } = useAppPick("user", "isDemo");
  const toast = useToast();
  const [saved, setSaved] = useState<AccountPreferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    fetchAccountPreferences(createDataPort().database, user.id).then(
      (data) => {
        if (!alive) return;
        setSaved(data);
        setLoadFailed(false);
      },
      () => {
        if (alive) setLoadFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [user, isDemo, attempt]);

  async function update(change: AccountPreferencesChange, message?: string): Promise<boolean> {
    if (!user || !saved) return false;
    const previous = saved;
    setSaved({ ...saved, ...change });
    try {
      await saveAccountPreferences(createDataPort().database, user.id, change);
    } catch {
      setSaved(previous);
      toast.show({ message: ACCOUNT_MESSAGES.preferencesSaveFailed, tone: "error" });
      return false;
    }
    if (message) toast.show({ message });
    return true;
  }

  return {
    preferences: saved || DEFAULT_ACCOUNT_PREFERENCES,
    locked: !saved || isDemo,
    loading: !saved && !isDemo && !loadFailed,
    loadFailed,
    retry: () => {
      setLoadFailed(false);
      setAttempt((value) => value + 1);
    },
    update,
  };
}

export function PreferencesFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <Notice
      tone="error"
      title={ACCOUNT_MESSAGES.preferencesLoadFailed}
      action={
        <button type="button" className="hit shrink-0 text-subhead font-medium text-accent-text" onClick={onRetry}>
          Tentar de novo
        </button>
      }
    />
  );
}
