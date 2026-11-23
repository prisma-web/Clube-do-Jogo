"use client";
import { useEffect, useState } from "react";
import Link from "@/components/app-link";
import Settings from "../configuracoes/page";
import { AccountDataControls } from "@/components/account-data-controls";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
type Preferences = { use_club_theme: boolean; library_visibility: string };
const DEFAULT_PREFERENCES: Preferences = {
  use_club_theme: true,
  library_visibility: "private",
};

export default function Account() {
  const { user, isDemo } = useApp();
  const [useTheme, setUseTheme] = useState(true);
  const [visibility, setVisibility] = useState("private");
  // What the server holds. Until it is known the form stays disabled, so a slow or failed load
  // cannot save the defaults over the member's real choices.
  const [saved, setSaved] = useState<Preferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    void createClient()
      .from("account_preferences")
      .select("use_club_theme,library_visibility")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) {
            setLoadFailed(true);
            return;
          }
          const stored = data || DEFAULT_PREFERENCES;
          setSaved(stored);
          setUseTheme(stored.use_club_theme);
          setVisibility(stored.library_visibility);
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
  const loaded = saved !== null;
  return (
    <div className="mx-auto max-w-3xl">
      <Settings />
      <section className="mt-8 space-y-4 border-t border-white/10 pt-6">
        <h2 className="text-xl font-bold">Privacidade e aparência</h2>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user || !saved) return;
            // Only the fields the member changed, so other preferences are never overwritten.
            const changes: Partial<Preferences> = {};
            if (useTheme !== saved.use_club_theme)
              changes.use_club_theme = useTheme;
            if (visibility !== saved.library_visibility)
              changes.library_visibility = visibility;
            if (!Object.keys(changes).length) {
              setMessage("Nada para salvar.");
              return;
            }
            setBusy(true);
            const { error } = await createClient()
              .from("account_preferences")
              .upsert({ user_id: user.id, ...changes });
            if (!error) setSaved({ ...saved, ...changes });
            setMessage(
              error ? "Não foi possível salvar." : "Preferências salvas.",
            );
            setBusy(false);
          }}
        >
          <label className="flex gap-3">
            <input
              type="checkbox"
              disabled={!loaded}
              checked={useTheme}
              onChange={(e) => setUseTheme(e.target.checked)}
            />
            Usar o tema escolhido pelo clube
          </label>
          <label className="block">
            Visibilidade da biblioteca
            <select
              disabled={!loaded}
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="ml-3 rounded border border-white/20 bg-[var(--background)] p-2"
            >
              <option value="private">Somente eu</option>
              <option value="club_members">Membros dos meus clubes</option>
            </select>
          </label>
          <button
            disabled={busy || isDemo || !loaded}
            className="rounded-lg bg-violet-600 px-4 py-3 disabled:opacity-50"
          >
            Salvar preferências
          </button>
          {loadFailed && (
            <p role="alert" className="text-sm text-red-300">
              Não foi possível carregar suas preferências.{" "}
              <button
                type="button"
                className="font-bold underline underline-offset-2"
                onClick={() => {
                  setLoadFailed(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Tentar de novo
              </button>
            </p>
          )}
          <p role="status">{message}</p>
        </form>
        <Link className="block text-violet-300" href="/conta/seguranca">
          Senha, e-mail e verificação em duas etapas
        </Link>
      </section>
      <AccountDataControls />
    </div>
  );
}
