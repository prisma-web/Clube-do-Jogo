import { redirect } from "next/navigation";

export default function LegacyMyGamesRoute() {
  redirect("/biblioteca/jogos");
}
