import { redirect } from "next/navigation";

export default function LegacyMyGamesRoute() {
  redirect("/diario?aba=jogos");
}
