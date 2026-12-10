import { redirect } from "next/navigation";
import { libraryHrefForPath } from "@/lib/sections";

export default async function LegacyLibraryRoute({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(libraryHrefForPath("/biblioteca/jogos", await searchParams) ?? "/biblioteca");
}
