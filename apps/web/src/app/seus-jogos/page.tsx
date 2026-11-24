import { redirect } from "next/navigation";

// A biblioteca pessoal antiga virou as prateleiras de status do diário.
export default function LegacyLibraryRoute() {
  redirect("/diario?aba=jogos");
}
