import { redirect } from "next/navigation";

export default async function ClubGameRoute({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) search.append(key, item);
  const rest = search.toString();
  redirect(`/jogos/${encodeURIComponent(id)}${rest ? `?${rest}` : ""}`);
}
