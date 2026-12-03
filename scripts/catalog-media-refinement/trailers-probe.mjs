import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { lookup } from "node:dns/promises";
import { sourceUrl, privateAddress } from "../catalog-mvp/policy.mjs";

export function discover(html, base) {
  const decoded = html
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&");
  const candidates = new Map();
  const patterns = [
    /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=)|youtu\.be\/)([\w-]{11})(?![\w-])/g,
    /(?:data-(?:youtube|video)(?:-id)?|youtubeId|youtube_id|videoId)["']?\s*[:=]\s*["']([\w-]{11})["']/gi,
  ];
  for (const pattern of patterns)
    for (const m of decoded.matchAll(pattern)) {
      candidates.set(m[1], {
        id: m[1],
        source: base,
        method: "programmatic: page/script extraction",
        context: decoded.slice(
          Math.max(0, m.index - 60),
          m.index + m[0].length + 80,
        ),
      });
    }
  const scripts = [];
  for (const m of decoded.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (
        u.origin === new URL(base).origin &&
        /\.js$/i.test(u.pathname) &&
        !/vendor|polyfill|gtag|analytics|incapsula|challenge|telemetry/i.test(
          u.pathname,
        )
      )
        scripts.push(u.href);
    } catch {}
  }
  return {
    candidates: [...candidates.values()],
    scripts: [...new Set(scripts)],
    title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim() || null,
  };
}

async function main() {
  const followMedia = process.argv.includes("--follow-arceus-media");
  const provenancePass =
    followMedia || process.argv.includes("--arceus-provenance");
  const maxRequests = followMedia ? 5 : provenancePass ? 8 : 30;
  const output = resolve(
    ".local/catalog-media-refinement/trailers",
    `run-${new Date().toISOString().replaceAll(":", "-")}.json`,
  );
  await mkdir(resolve(output, ".."), { recursive: true });
  const selected = provenancePass
    ? ["Q105688771"]
    : [
        "Q105688771",
        "Q64577191",
        "Q17185964",
        "Q18345138",
        "Q115641620",
        "Q96216165",
      ];
  const catalog = JSON.parse(
    await readFile(".local/catalog-mvp/catalog.json", "utf8"),
  );
  const result = {
    schema: 1,
    mode: followMedia
      ? "arceus-provenance-media-links"
      : provenancePass
        ? "arceus-provenance-plus-assisted-page"
        : "cached-official-urls",
    startedAt: new Date().toISOString(),
    limits: {
      requests: maxRequests,
      bytesPerResponse: 4_000_000,
      timeoutMs: 15_000,
      concurrency: 1,
    },
    requests: 0,
    bytes: 0,
    requestsLog: [],
    games: [],
    llmUsed: false,
    assistedPageSeed: provenancePass && !followMedia,
    apiKeysUsed: false,
    playbackTested: false,
  };
  const blocked = new Set();
  let previousRequest = 0;
  async function get(raw, hops = 0) {
    const url = sourceUrl(raw);
    if (blocked.has(url.hostname))
      throw new Error("Host paused after rate/server feedback");
    if (result.requests >= maxRequests)
      throw new Error("Request budget exhausted");
    const addresses = await lookup(url.hostname, { all: true });
    if (!addresses.length || addresses.some((a) => privateAddress(a.address)))
      throw new Error("Non-public host blocked");
    await new Promise((r) =>
      setTimeout(r, Math.max(0, 1100 - (Date.now() - previousRequest))),
    );
    previousRequest = Date.now();
    result.requests++;
    const log = { url: url.href };
    result.requestsLog.push(log);
    try {
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent":
            "ClubeCatalogMediaProbe/1.0 (https://github.com/prisma-web/Clube-do-Jogo; bounded local research)",
        },
      });
      log.status = response.status;
      if ([429, 503].includes(response.status)) {
        blocked.add(url.hostname);
        log.retryAfter = response.headers.get("retry-after");
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        if (hops >= 3) throw new Error("Redirect limit");
        return get(
          new URL(response.headers.get("location"), url).href,
          hops + 1,
        );
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      if (Number(response.headers.get("content-length")) > 4_000_000) {
        await response.body?.cancel();
        throw new Error("Response exceeds 4MB");
      }
      const buffers = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        result.bytes += chunk.length;
        if (size > 4_000_000) throw new Error("Response exceeds 4MB");
        buffers.push(chunk);
      }
      log.bytes = size;
      return { url: url.href, text: Buffer.concat(buffers).toString("utf8") };
    } catch (error) {
      log.error = error.message;
      throw error;
    }
  }
  const checkpoint = () => writeFile(output, JSON.stringify(result, null, 2));
  for (const qid of selected) {
    const g = catalog.games.find((g) => g.qid === qid);
    const e = JSON.parse(
      await readFile(`.local/catalog-mvp/cache/entities/${qid}.json`, "utf8"),
    );
    const vals = (p) =>
      (e.claims?.[p] || [])
        .filter((s) => s.rank !== "deprecated")
        .map((s) => s.mainsnak.datavalue?.value)
        .filter(Boolean);
    const report = {
      qid,
      title: g.title,
      originalTrailer: g.trailer_url,
      pages: [],
      candidates: vals("P1651").map((id) => ({
        id,
        source: `https://www.wikidata.org/wiki/${qid}`,
        method: "programmatic: cached Wikidata P1651",
      })),
      validations: [],
    };
    result.games.push(report);
    const assistedPage =
      "https://www.nintendo.com/us/whatsnew/a-new-trailer-for-pokemon-legends-arceus-is-here/";
    const sources = followMedia
      ? [g.provenance.cover.source]
      : provenancePass
        ? [g.provenance.cover.source, assistedPage]
        : vals("P856").slice(0, 2);
    for (const source of sources) {
      try {
        const page = await get(source.replace(/^http:/, "https:"));
        const info = discover(page.text, page.url);
        if (followMedia && source === sources[0]) {
          const mediaLinks = [];
          for (const match of page.text.matchAll(/href=["']([^"']+)["']/gi)) {
            try {
              const link = new URL(match[1], page.url);
              if (
                link.origin === new URL(page.url).origin &&
                /(?:video|media|trailer)/i.test(link.pathname) &&
                !/\.(?:png|jpg|svg|js|css)$/i.test(link.pathname)
              )
                mediaLinks.push(link.href);
            } catch {}
          }
          info.mediaLinks = [...new Set(mediaLinks)].slice(0, 2);
          sources.push(
            ...info.mediaLinks.filter((link) => !sources.includes(link)),
          );
        }
        for (const candidate of info.candidates)
          candidate.pageDiscovery =
            source === assistedPage
              ? "assisted web search seed; extraction automatic"
              : provenancePass
                ? "existing catalog provenance"
                : "cached Wikidata P856";
        report.pages.push({ requested: source, final: page.url, ...info });
        report.candidates.push(...info.candidates);
        if (
          qid === "Q105688771" &&
          !provenancePass &&
          !info.candidates.length
        ) {
          for (const script of info.scripts.slice(-2)) {
            try {
              const js = await get(script);
              const found = discover(js.text, js.url);
              report.pages.push({ script: true, final: js.url, ...found });
              report.candidates.push(...found.candidates);
            } catch (error) {
              report.pages.push({ requested: script, error: error.message });
            }
          }
        }
      } catch (error) {
        report.pages.push({ requested: source, error: error.message });
      }
      await checkpoint();
    }
    const grouped = new Map();
    for (const candidate of report.candidates) {
      const evidence = {
        source: candidate.source,
        method: candidate.method,
        pageDiscovery: candidate.pageDiscovery,
      };
      if (grouped.has(candidate.id))
        grouped.get(candidate.id).discoveryEvidence.push(evidence);
      else
        grouped.set(candidate.id, {
          ...candidate,
          discoveryEvidence: [evidence],
        });
    }
    report.candidates = [...grouped.values()];
    for (const c of report.candidates.slice(0, provenancePass ? 3 : 2)) {
      try {
        const response = await get(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${c.id}`)}&format=json`,
        );
        const v = JSON.parse(response.text);
        report.validations.push({
          id: c.id,
          title: v.title,
          channel: v.author_name,
          channelUrl: v.author_url,
          oembed: true,
          playbackTested: false,
        });
      } catch (error) {
        report.validations.push({
          id: c.id,
          oembed: false,
          error: error.message,
          playbackTested: false,
        });
      }
    }
    await checkpoint();
    console.log(
      JSON.stringify({
        title: g.title,
        candidates: report.candidates.length,
        validations: report.validations,
        requests: result.requests,
      }),
    );
  }
  result.finishedAt = new Date().toISOString();
  await checkpoint();
  console.log(
    JSON.stringify({ output, requests: result.requests, bytes: result.bytes }),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await main();
