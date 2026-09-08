"use client";
import { useEffect, useState } from "react";
import Link from "@/components/app-link";
import Settings from "../configuracoes/page";
import { AccountDataControls } from "@/components/account-data-controls";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
export default function Account() {
  const { user, isDemo } = useApp();
  const [useTheme, setUseTheme] = useState(true);
  const [visibility, setVisibility] = useState("private");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    void createClient()
      .from("account_preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (alive && data) {
          setUseTheme(data.use_club_theme);
          setVisibility(data.library_visibility);
        }
      });
    return () => {
      alive = false;
    };
  }, [user, isDemo]);
  return (
    <div className="mx-auto max-w-3xl">
      <Settings />
      <section className="mt-8 space-y-4 border-t border-white/10 pt-6">
        <h2 className="text-xl font-bold">Privacidade e aparência</h2>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user) return;
            setBusy(true);
            const { error } = await createClient()
              .from("account_preferences")
              .upsert({
                user_id: user.id,
                use_club_theme: useTheme,
                library_visibility: visibility,
              });
            setMessage(
              error ? "Não foi possível salvar." : "Preferências salvas.",
            );
            setBusy(false);
          }}
        >
          <label className="flex gap-3">
            <input
              type="checkbox"
              checked={useTheme}
              onChange={(e) => setUseTheme(e.target.checked)}
            />
            Usar o tema escolhido pelo clube
          </label>
          <label className="block">
            Visibilidade da biblioteca
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="ml-3 rounded border border-white/20 bg-[var(--background)] p-2"
            >
              <option value="private">Somente eu</option>
              <option value="club_members">Membros dos meus clubes</option>
            </select>
          </label>
          <button
            disabled={busy || isDemo}
            className="rounded-lg bg-violet-600 px-4 py-3"
          >
            Salvar preferências
          </button>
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
