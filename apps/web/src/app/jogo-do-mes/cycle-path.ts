export function legacyCyclePath(slug: string, params: { get(name: string): string | null }) {
  const base = `/c/${slug}`;
  const month = params.get("mes") || params.get("month");
  if (month && /^\d{4}-\d{2}$/.test(month)) return `${base}/ciclos/${month}`;
  const section = params.get("section");
  if (section === "timeline") return `${base}/conversa`;
  if (section === "progress") return `${base}?aba=membros`;
  return base;
}
