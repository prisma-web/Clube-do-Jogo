import { createHash } from "node:crypto";
export function identity(qid) {
  const bytes = createHash("sha1")
    .update(Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex"))
    .update(`https://www.wikidata.org/entity/${qid}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Acquisition order, not a claim to a universal popularity ranking. */
export function rankGames(
  records,
  existing = [],
  now = new Date(),
  redirects = {},
) {
  const canonical = (qid) => {
    const seen = new Set();
    while (redirects[qid]) {
      if (seen.has(qid)) throw new Error("Cyclic Wikidata redirects");
      seen.add(qid);
      qid = redirects[qid];
    }
    return qid;
  };
  const byQid = new Map(
    records.map((r) => [
      canonical(r.qid),
      {
        ...r,
        qid: canonical(r.qid),
        aliases: r.aliases || [],
        signals: { ...r.signals },
      },
    ]),
  );
  for (const old of existing) {
    const qid = canonical(old.qid);
    const found = byQid.get(qid) || {
      qid,
      signals: {},
      aliases: [],
    };
    if (found.title && found.title !== old.title)
      found.aliases.push(found.title);
    byQid.set(qid, {
      ...found,
      id: old.id,
      title: old.title,
      existingPool: true,
      ...(qid !== old.qid
        ? {
            identityAliases: {
              wikidata: [old.qid],
              catalogIds: [identity(qid)],
            },
          }
        : {}),
    });
  }
  const games = [...byQid.values()].filter(
    (g) => /^Q\d+$/.test(g.qid) && g.title,
  );
  const durable = (a, b) =>
    (b.signals.sitelinks || 0) - (a.signals.sitelinks || 0) ||
    a.title.localeCompare(b.title);
  const historic = games.toSorted(durable);
  const current = games
    .filter((g) => g.signals.pageviews7d !== undefined)
    .toSorted(
      (a, b) => b.signals.pageviews7d - a.signals.pageviews7d || durable(a, b),
    );
  const recentCutoff = now.getTime() - 365 * 86400000;
  const futureCutoff = now.getTime() + 730 * 86400000;
  const recent = games
    .filter((g) => {
      const date = Date.parse(g.signals.earliestPublicationDate || "");
      return (
        date >= recentCutoff &&
        date <= futureCutoff &&
        (g.signals.sitelinks || 0) >= 5
      );
    })
    .toSorted(durable);
  const result = [],
    used = new Set();
  const add = (g, lane) => {
    if (g && !used.has(g.qid)) {
      used.add(g.qid);
      result.push({ ...g, lane });
    }
  };
  // Preserve the tested pool, then finish 200 durable anchors before mixed acquisition.
  for (const old of existing) add(byQid.get(canonical(old.qid)), "tested-pool");
  for (const g of historic) {
    if (result.length >= 200) break;
    add(g, "historical-anchor");
  }
  const take = (queue, lane) => {
    while (queue.length && used.has(queue[0].qid)) queue.shift();
    add(queue.shift(), lane);
  };
  const queues = {
    historical: [...historic],
    current: [...current],
    recent: [...recent],
  };
  while (result.length < games.length) {
    const before = result.length;
    for (const lane of ["historical", "current", "historical", "recent"])
      take(queues[lane], lane);
    if (result.length === before) break;
  }
  return result.slice(0, 10000).map((g, index) => ({
    ...g,
    id: g.id || identity(g.qid),
    rank: index + 1,
    priority: 10000 - index,
    aliases: [...new Set(g.aliases)],
  }));
}
