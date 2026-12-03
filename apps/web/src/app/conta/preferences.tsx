"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { Notice } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";

type Preferences = { library_visibility: string; push_enabled: boolean };
const DEFAULT_PREFERENCES: Preferences = {
  library_visibility: "private",
  push_enabled: true,
};

export function useAccountPreferences() {
  const { user, isDemo } = useApp();
  const toast = useToast();
  const [saved, setSaved] = useState<Preferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    void createClient()
      .from("account_preferences")
      .select("library_visibility,push_enabled")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) {
            setLoadFailed(true);
            return;
          }
          setSaved({ ...DEFAULT_PREFERENCES, ...(data || {}) });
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

  async function update(change: Partial<Preferences>, message?: string) {
    if (!user || !saved) return;
    const previous = saved;
    setSaved({ ...saved, ...change });
    const { error } = await createClient()
      .from("account_preferences")
      .upsert({ user_id: user.id, ...change });
    if (error) {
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
