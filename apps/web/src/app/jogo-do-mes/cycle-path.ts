/**
 * Where the old "Jogo do mês" screen (tabs Conversa / Progresso / Anotações) leads now: a month opens that
 * cycle's page, the old conversation tab opens the conversation, anything else the club page.
 */
export function legacyCyclePath(slug: string, params: { get(name: string): string | null }) {
  const base = `/c/${slug}`;
  const month = params.get("mes") || params.get("month");
  if (month && /^\d{4}-\d{2}$/.test(month)) return `${base}/ciclos/${month}`;
  const section = params.get("section");
  if (section === "timeline") return `${base}/conversa`;
  if (section === "progress") return `${base}#progresso`;
  return base;
}
