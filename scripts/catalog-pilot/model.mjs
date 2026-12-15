export const values = (entity, property) =>
  (entity?.claims?.[property] || [])
    .filter((c) => c.rank !== "deprecated")
    .map((c) => c.mainsnak.datavalue?.value)
    .filter((v) => v != null);
export const normalize = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export const clean = (s) =>
  String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(
      /&(eacute|Eacute|aacute|iacute|oacute|uacute|ntilde|ouml|uuml);/g,
      (_, name) =>
        ({
          eacute: "é",
          Eacute: "É",
          aacute: "á",
          iacute: "í",
          oacute: "ó",
          uacute: "ú",
          ntilde: "ñ",
          ouml: "ö",
          uuml: "ü",
        })[name],
    )
    .replace(
      /&(mdash|ndash|lsquo|rsquo|ldquo|rdquo|hellip|trade|reg|copy);/g,
      (_, name) =>
        ({
          mdash: "—",
          ndash: "–",
          lsquo: "‘",
          rsquo: "’",
          ldquo: "“",
          rdquo: "”",
          hellip: "…",
          trade: "™",
          reg: "®",
          copy: "©",
        })[name],
    )
    .replace(/&#x([\da-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
        ? String.fromCodePoint(n)
        : "";
    })
    .replace(/&#(\d+);/g, (_, n) =>
      Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : "",
    )
    .replace(/\s+/g, " ")
    .trim();
export function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [
      m[1].toLowerCase(),
      m[2] ?? m[3],
    ]),
  );
}
export function meta(html, key) {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(match[0]);
    if (a.property === key || a.name === key) return a.content?.trim();
  }
}
export function videoIds(html) {
  const input = html.replaceAll("\\/", "/").replaceAll("&amp;", "&");
  return [
    ...new Set(
      [
        ...input.matchAll(
          /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/|(?:data-youtube-id|data-video-id|data-video|youtubeId|youtube_id)["']?\s*[:=]\s*["'])([\w-]{11})(?![\w-])/gi,
        ),
      ].map((m) => m[1]),
    ),
  ];
}
export function videoScore(title, seed) {
  const text = normalize(title),
    expected = normalize(seed.match);
  if (!text.includes(expected))
    return { score: 0, reason: "Título não corresponde à identidade esperada" };
  if (
    [
      ...(seed.reject || []),
      "soundtrack",
      "documentary",
      "behind the scenes",
      "review",
      "reaction",
      "walkthrough",
      "unboxing",
      "music video",
      "expansion",
      "dlc",
    ].some((w) => text.includes(normalize(w)))
  )
    return {
      score: 0,
      reason:
        "Expansão, atualização, outra edição ou conteúdo não representativo",
    };
  if (!/trailer|reveal|announcement|gameplay showcase|anuncio/.test(text))
    return {
      score: 0,
      reason: "Tipo de vídeo não reconhecido como apresentação do jogo",
    };
  return {
    score: /launch|lancamento/.test(text)
      ? 100
      : /trailer/.test(text)
        ? 80
        : 50,
    reason:
      "Título compatível; requer revisão visual, não comprova conteúdo nem reprodução",
  };
}
export function formatDate(value, precision) {
  const m = /^\+(\d{4})-(\d{2})-(\d{2})T/.exec(value || "");
  if (!m) return "Data não interpretada";
  if (precision < 10 || m[2] === "00") return m[1];
  if (precision < 11 || m[3] === "00") return `${m[2]}/${m[1]}`;
  return `${m[3]}/${m[2]}/${m[1]}`;
}
export function releaseRows(entity, label) {
  return (entity?.claims?.P577 || [])
    .filter((c) => c.rank !== "deprecated" && c.mainsnak.datavalue)
    .map((c) => {
      const v = c.mainsnak.datavalue.value,
        q = c.qualifiers || {};
      const names = (p) =>
        (q[p] || [])
          .map((s) => s.datavalue?.value)
          .filter(Boolean)
          .map((v) => (v.id ? label(v.id) : String(v)));
      const roles = names("P3831");
      const event =
        roles
          .map((r) =>
            /early access|acesso antecipado/i.test(r)
              ? "Acesso antecipado"
              : /full release|full version|lançamento completo/i.test(r)
                ? "Lançamento completo"
                : r,
          )
          .join(" · ") || "Lançamento — tipo não informado";
      return {
        date: v.time,
        precision: v.precision,
        rank: c.rank,
        display: formatDate(v.time, v.precision),
        event,
        platform: names("P400").join(" · ") || "Não indicada",
        region:
          [...names("P291"), ...names("P3005")].join(" · ") || "Não indicada",
        qualifiers: q,
        references: c.references || [],
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function announcementRows(entity) {
  return (entity?.claims?.P6949 || [])
    .filter((c) => c.rank !== "deprecated" && c.mainsnak?.datavalue?.value?.time)
    .map((c) => ({
      date: c.mainsnak.datavalue.value.time,
      precision: c.mainsnak.datavalue.value.precision,
      rank: c.rank,
    }));
}
export function unknownReleaseDate(entity) {
  return (entity?.claims?.P577 || []).some(
    (c) => c.rank !== "deprecated" && c.mainsnak?.snaktype === "somevalue",
  );
}
export function sitelinkCount(entity) {
  return Object.keys(entity?.sitelinks || {}).length;
}
export function qualifierIds(entity) {
  return (entity.claims?.P577 || [])
    .flatMap((c) =>
      Object.values(c.qualifiers || {}).flatMap((a) =>
        a.map((s) => s.datavalue?.value?.id),
      ),
    )
    .filter(Boolean);
}
