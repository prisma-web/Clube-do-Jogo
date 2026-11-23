"use client";
import { useState } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { useClub } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { createClient } from "@/lib/supabase/client";
import { clubErrorMessage } from "@/lib/club-errors";

/** URL slug: ASCII letters and digits from the name, or a neutral base for other scripts. */
function clubSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 45)
    .replace(/-$/, "");
  return `${base.length >= 3 ? base : "clube"}-${crypto.randomUUID().slice(0, 8)}`;
}
export default function ClubsPage() {
  const { clubs, refresh, error: loadError, loading } = useClub();
  const { isDemo } = useApp();
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const clubName = name.trim().replace(/\s+/g, " ");
    if (clubName.length < 2) {
      setError("O nome do clube precisa ter pelo menos 2 caracteres.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (isDemo)
        throw new Error(
          "Configure o ambiente de autenticação local para criar clubes.",
        );
      const { data, error } = await createClient().rpc("create_club", {
        club_name: clubName,
        club_slug: clubSlug(clubName),
      });
      if (error)
        throw new Error(
          clubErrorMessage(
            error,
            "Não foi possível criar o clube. Tente novamente.",
          ),
        );
      refresh();
      router.push(`/c/${data.slug}/jogo-do-mes`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível criar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Seus clubes</h1>
      <p className="mt-2 text-zinc-400">
        Jogue com grupos diferentes. Sua biblioteca continua sendo sua.
      </p>
      {loading && (
        <p role="status" className="mt-4">
          Carregando clubes…
        </p>
      )}
      {loadError && (
        <div role="alert" className="mt-4">
          <p>{loadError}</p>
          <button
            onClick={refresh}
            className="mt-2 rounded-lg border border-white/20 px-4 py-3"
          >
            Tentar novamente
          </button>
        </div>
      )}
      {!loading && !loadError && !clubs.length && (
        <p className="mt-6">
          Crie seu primeiro clube abaixo ou abra o convite de um amigo. Você
          também pode usar Meus Jogos sem entrar em um clube.
        </p>
      )}
      <ul className="mt-8 divide-y divide-white/10">
        {clubs.map((club) => (
          <li
            key={club.id}
            className="flex items-center justify-between gap-4 py-5"
          >
            <Link className="font-bold" href={`/c/${club.slug}/jogo-do-mes`}>
              {club.name}
            </Link>
            <Link
              className="text-sm text-violet-300"
              href={`/c/${club.slug}/configuracoes`}
            >
              Gerenciar
            </Link>
          </li>
        ))}
      </ul>
      <form
        onSubmit={create}
        className="mt-8 space-y-4 border-t border-white/10 pt-6"
      >
        <h2 className="text-xl font-bold">Criar clube</h2>
        <label className="block text-sm">
          Nome do clube
          <input
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-2 block h-12 w-full rounded-xl border border-white/15 bg-white/5 px-3"
          />
        </label>
        <button
          disabled={busy}
          className="rounded-xl bg-violet-600 px-5 py-3 font-semibold disabled:opacity-50"
        >
          {busy ? "Criando…" : "Criar clube"}
        </button>
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
