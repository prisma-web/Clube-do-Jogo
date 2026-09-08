const scopedTables = new Set([
  "votes",
  "club_comments",
  "comment_reactions",
  "ranking_snapshots",
  "club_cycle_events",
  "cycle_progress_snapshots",
  "cycle_note_snapshots",
  "club_rewards",
  "club_cycles",
]);
/** Defense in depth: RLS still checks membership. This supplies the current club to legacy consumers. */
export function scopedFetch(
  clubId: string | null,
  baseFetch: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const table = url.pathname.split("/rest/v1/")[1];
    if (table && scopedTables.has(table)) {
      if (!clubId) throw new Error("Escolha um clube para continuar.");
      url.searchParams.set("club_id", `eq.${clubId}`);
      const method = (init?.method || "GET").toUpperCase();
      if (
        ["POST", "PATCH"].includes(method) &&
        typeof init?.body === "string"
      ) {
        const payload = JSON.parse(init.body);
        const scoped = (row: Record<string, unknown>) => ({
          ...row,
          club_id: clubId,
        });
        init = {
          ...init,
          body: JSON.stringify(
            Array.isArray(payload) ? payload.map(scoped) : scoped(payload),
          ),
        };
        const conflict = url.searchParams.get("on_conflict");
        if (
          conflict &&
          !conflict.split(",").includes("club_id") &&
          table === "votes"
        )
          url.searchParams.set("on_conflict", `club_id,${conflict}`);
      }
    }
    return baseFetch(url, init);
  };
}
