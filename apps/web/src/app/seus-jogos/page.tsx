import { redirect } from "next/navigation";

export default function LegacyLibraryRoute() {
  redirect("/diario?aba=jogos");
}
