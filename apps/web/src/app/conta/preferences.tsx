"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { Notice } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { fetchAccountPreferences, saveAccountPreferences, type AccountPreferences } from "@/lib/account";
import { createClient } from "@/lib/supabase/client";

const DEFAULT_PREFERENCES: AccountPreferences = {
  library_visibility: "private",
  push_enabled: true,
};

export function useAccountPreferences() {
  const { user, isDemo } = useApp();
  const toast = useToast();
  const [saved, setSaved] = useState<AccountPreferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    fetchAccountPreferences(createClient(), user.id).then(
      (data) => {
        if (!alive) return;
        setSaved({ ...DEFAULT_PREFERENCES, ...data });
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

  async function update(change: Partial<AccountPreferences>, message?: string) {
    if (!user || !saved) return;
    const previous = saved;
    setSaved({ ...saved, ...change });
    try {
      await saveAccountPreferences(createClient(), user.id, change);
    } catch {
      setSaved(previous);
      toast.show({ message: "Não foi possível salvar a preferência.", tone: "error" });
      return;
    }
    if (message) toast.show({ message });
  }

  return {
    preferences: saved || DEFAULT_PREFERENCES,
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
      title="Não foi possível carregar suas preferências"
      action={
        <button type="button" className="hit shrink-0 text-subhead font-medium text-accent-text" onClick={onRetry}>
          Tentar de novo
        </button>
      }
    />
  );
}
