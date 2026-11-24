import { redirect } from "next/navigation";

// "Meus Jogos" (atalho antigo e start_url do PWA) abre as prateleiras de status do diário.
export default function LegacyMyGamesRoute() {
  redirect("/diario?aba=jogos");
}
