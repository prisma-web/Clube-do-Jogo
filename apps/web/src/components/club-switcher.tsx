"use client";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import { useClub } from "./club-provider";
export function ClubSwitcher() {
  const { clubs, club, loading } = useClub();
  const router = useRouter();
  return (
    <div className="min-w-0 space-y-2 p-3">
      <label className="block text-xs text-zinc-400" htmlFor="club-switcher">
        {club ? "Seu clube" : "Biblioteca pessoal"}
      </label>
      <select
        id="club-switcher"
        aria-label="Trocar clube"
        value={club?.slug || ""}
        disabled={loading}
        onChange={(e) =>
          router.push(
            e.target.value ? `/c/${e.target.value}/jogo-do-mes` : "/meus-jogos",
          )
        }
        className="h-11 w-full rounded-lg border border-white/15 bg-[var(--background)] px-2 text-sm"
      >
        <option value="">Meus Jogos</option>
        {clubs.map((c) => (
          <option key={c.id} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
      <Link className="block text-xs text-violet-300" href="/clubes">
        Gerenciar clubes
      </Link>
    </div>
  );
}
