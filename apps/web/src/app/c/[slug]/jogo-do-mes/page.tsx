import { redirect } from "next/navigation";
import { legacyCyclePath } from "../../../jogo-do-mes/cycle-path";

export default async function LegacyClubCycleRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const first = (name: string) => {
    const value = query[name];
    return (Array.isArray(value) ? value[0] : value) ?? null;
  };
  redirect(legacyCyclePath(encodeURIComponent(slug), { get: first }));
}
