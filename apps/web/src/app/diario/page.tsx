import { redirect } from "next/navigation";
import { libraryHrefForDiaryTab } from "@/lib/sections";

export default async function LegacyDiaryRoute({ searchParams }: {
  searchParams: Promise<{ aba?: string | string[] }>;
}) {
  const { aba } = await searchParams;
  redirect(libraryHrefForDiaryTab(typeof aba === "string" ? aba : null));
}
