/** Commons-first discovery. Candidates are not publication approvals. No LLM or DB access. */
export interface CommonsImage {
  title: string;
  sourceUrl: string;
  originalUrl: string;
  previewUrl: string;
  width: number;
  height: number;
  sha1: string;
  artist: string;
  license: string;
  licenseUrl: string;
  restrictions: string;
  description: string;
  role: "cover_candidate" | "branded_fallback_candidate" | "other";
  rights: "open_license_reported" | "unresolved";
  publication: "not_published";
}
let nextRequestAt = 0;
const plain = (value: unknown) =>
  String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const normalized = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function commonsImageMatchesIdentity(
  image: Pick<CommonsImage, "title" | "description">,
  gameTitle: string,
) {
  const ignored = new Set([
    "game",
    "video",
    "edition",
    "royal",
    "the",
    "legend",
  ]);
  const tokens = normalized(gameTitle)
    .split(" ")
    .filter((token) => token.length >= 4 && !ignored.has(token));
  const evidence = ` ${normalized(`${image.title} ${image.description}`)} `;
  return (
    tokens.length > 0 && tokens.some((token) => evidence.includes(` ${token} `))
  );
}
export function classifyCommonsImage(page: any): CommonsImage | null {
  const info = page.imageinfo?.[0];
  if (!info || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(info.mime || ""))
    return null;
  const meta = info.extmetadata || {};
  const title = plain(page.title);
  const description = plain(meta.ImageDescription?.value);
  const text = `${title} ${description}`;
  const unrelated =
    /cosplay|cosplayer|\bicon\b|\bteam\b|\baward|\bconference|\bconvention|\bbooth\b|\binstaller\b|\bfigurine\b|\bstatue\b|\bmerchandise\b/i.test(
      text,
    );
  const role = /\blogo\b|title.?art|wordmark|key.?art/i.test(text)
    ? "branded_fallback_candidate"
    : unrelated
      ? "other"
      : /box.?art|cover.?art|\bcover\b/i.test(text)
        ? "cover_candidate"
        : "other";
  const license = plain(meta.LicenseShortName?.value);
  const licenseUrl = plain(meta.LicenseUrl?.value);
  const restrictions = plain(meta.Restrictions?.value);
  const open =
    /^(CC0|CC BY(?:-SA)? [\d.]+|Public domain)$/.test(license) &&
    !/\bNC\b|\bND\b/.test(license);
  return {
    title,
    sourceUrl: info.descriptionurl || "",
    originalUrl: info.url || "",
    previewUrl: info.thumburl || info.url || "",
    width: info.width,
    height: info.height,
    sha1: info.sha1 || "",
    artist: plain(meta.Artist?.value),
    license,
    licenseUrl,
    restrictions,
    description,
    role,
    rights: open ? "open_license_reported" : "unresolved",
    publication: "not_published",
  };
}

export async function discoverCommonsMedia(
  identity: { id: string; title: string },
  fetcher: typeof fetch = fetch,
) {
  if (
    !/^Q\d+$/.test(identity.id) ||
    !identity.title.trim() ||
    identity.title.length > 200
  )
    throw new Error("invalid_identity");
  const requests: { url: string; status: number | null; error?: string }[] = [];
  const errors: string[] = [];
  let truncated = false;
  let rateLimited = false;
  let retryAfterSeconds = 60;
  async function api(host: string, params: Record<string, string>) {
    if (rateLimited) throw new Error("source_rate_limited_batch_stopped");
    const slot = Math.max(Date.now(), nextRequestAt);
    nextRequestAt = slot + (fetcher === fetch ? 5100 : 0);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, slot - Date.now())),
    );
    const url = `https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", maxlag: "5", ...params })}`;
    const entry: (typeof requests)[number] = { url, status: null };
    requests.push(entry);
    try {
      const response = await fetcher(url, {
        signal: AbortSignal.timeout(15000),
        redirect: "error",
        headers: {
          "User-Agent": "ClubeDoJogoCommonsPilot/0.1 (local catalog research)",
        },
      });
      entry.status = response.status;
      if (response.status === 429 || response.status === 503) {
        rateLimited = true;
        const retry = response.headers.get("retry-after");
        const seconds =
          retry && /^\d+$/.test(retry)
            ? Number(retry)
            : retry
              ? (Date.parse(retry) - Date.now()) / 1000
              : 60;
        if (Number.isFinite(seconds))
          retryAfterSeconds = Math.max(60, Math.ceil(seconds));
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      let size = 0;
      const chunks: Uint8Array[] = [];
      for await (const chunk of response.body!) {
        size += chunk.length;
        if (size > 4_000_000) throw new Error("response_too_large");
        chunks.push(chunk);
      }
      const data = JSON.parse(Buffer.concat(chunks).toString());
      if (data.error) {
        if (["ratelimited", "maxlag"].includes(data.error.code))
          rateLimited = true;
        throw new Error(`MediaWiki:${data.error.code}`);
      }
      if (data.continue) truncated = true;
      return data;
    } catch (e) {
      entry.error = String(e);
      throw e;
    }
  }
  const pages = new Map<number, any>();
  const properties = {
    prop: "imageinfo",
    iiprop: "url|size|mime|sha1|extmetadata",
    iiurlwidth: "640",
  };
  const add = (data: any) => {
    for (const page of data.query?.pages || []) pages.set(page.pageid, page);
  };
  const categories: string[] = [];
  const finish = () => {
    const hashes = new Set<string>();
    const images: CommonsImage[] = [];
    for (const page of pages.values()) {
      const img = classifyCommonsImage(page);
      if (!img || (img.sha1 && hashes.has(img.sha1))) continue;
      if (img.sha1) hashes.add(img.sha1);
      images.push(img);
    }
    const eligible = images.filter(
      (image) =>
        image.rights === "open_license_reported" &&
        (Math.max(image.width, image.height) >= 600 ||
          /\.svg(?:$|\?)/i.test(image.originalUrl)),
    );
    const identityImages = eligible.filter((image) =>
      commonsImageMatchesIdentity(image, identity.title),
    );
    const cover =
      identityImages.find((image) => image.role === "cover_candidate") || null;
    const brandedFallback =
      identityImages.find(
        (image) => image.role === "branded_fallback_candidate",
      ) || null;
    return {
      identity,
      categories,
      images,
      selection: { cover, brandedFallback, selected: cover || brandedFallback },
      completeCandidateSet: !!(cover || brandedFallback),
      requiresIdentityReview: true,
      rateLimited,
      retryAfterSeconds,
      truncated,
      errors,
      requests,
    };
  };
  try {
    const data = await api("www.wikidata.org", {
      action: "wbgetentities",
      ids: identity.id,
      props: "claims",
    });
    const claims = data.entities?.[identity.id]?.claims || {};
    const values = (prop: string) =>
      (claims[prop] || [])
        .filter((c: any) => c.rank !== "deprecated")
        .map((c: any) => c.mainsnak?.datavalue?.value)
        .filter((v: any) => typeof v === "string");
    const files = [...values("P18"), ...values("P154")].slice(0, 6);
    if (files.length)
      add(
        await api("commons.wikimedia.org", {
          action: "query",
          titles: files.map((f: string) => `File:${f}`).join("|"),
          ...properties,
        }),
      );
    categories.push(...values("P373").slice(0, 2));
  } catch (e) {
    errors.push(String(e));
  }
  const direct = finish();
  if (direct.completeCandidateSet) return direct;
  for (const category of [...categories]) {
    try {
      const sub = await api("commons.wikimedia.org", {
        action: "query",
        list: "categorymembers",
        cmtitle: `Category:${category}`,
        cmtype: "subcat",
        cmlimit: "30",
      });
      categories.push(
        ...(sub.query?.categorymembers || [])
          .filter((c: any) => /logo|artwork|cover/i.test(c.title))
          .slice(0, 2)
          .map((c: any) => c.title.replace(/^Category:/, "")),
      );
    } catch (e) {
      errors.push(String(e));
    }
  }
  for (const category of [...new Set(categories)].slice(0, 6)) {
    try {
      add(
        await api("commons.wikimedia.org", {
          action: "query",
          generator: "categorymembers",
          gcmtitle: `Category:${category}`,
          gcmtype: "file",
          gcmlimit: "30",
          ...properties,
        }),
      );
    } catch (e) {
      errors.push(String(e));
    }
  }
  // Exact phrase is only discovery, not proof of correct edition (e.g. Celeste Classic).
  try {
    add(
      await api("commons.wikimedia.org", {
        action: "query",
        generator: "search",
        gsrsearch: `"${identity.title.replace(/["|]/g, " ")}"`,
        gsrnamespace: "6",
        gsrlimit: "20",
        ...properties,
      }),
    );
  } catch (e) {
    errors.push(String(e));
  }
  return finish();
}
