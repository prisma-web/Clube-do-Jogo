import { redirect } from "next/navigation";
import { libraryHrefForDiary } from "@/lib/sections";

export default async function LegacyDiaryRoute({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(libraryHrefForDiary(await searchParams));
}
