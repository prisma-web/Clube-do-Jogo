// Character portraits ("mugshots") are the one feature still served by IGDB:
// the game catalog itself is ours (see lib/catalog). Without IGDB credentials
// the feature is simply empty.

export interface IGDBCharacterMugshot {
  id: number;
  name: string;
  image_url: string;
}

interface IGDBCharacter {
  id: number;
  name: string;
  mug_shot?: { image_id?: string; alpha_channel?: boolean };
}

let cachedToken: { token: string; expiresAt: number } | null = null;

export function isIGDBConfigured() {
  return Boolean(process.env.IGDB_CLIENT_ID && process.env.IGDB_CLIENT_SECRET);
}

async function twitchToken(clientId: string, clientSecret: string) {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 300_000) return cachedToken.token;
  const response = await fetch(
    `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
    { method: "POST", signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) throw new Error(`Twitch token request failed (${response.status})`);
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cachedToken.token;
}

async function igdbQuery<T>(endpoint: string, body: string): Promise<T> {
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("IGDB is not configured");
  const response = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
    method: "POST",
    headers: {
      "Client-ID": clientId,
      Authorization: `Bearer ${await twitchToken(clientId, clientSecret)}`,
      "Content-Type": "text/plain",
    },
    body,
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`IGDB ${endpoint} failed (${response.status})`);
  return (await response.json()) as T;
}

export async function findIGDBGameIdByTitle(title: string): Promise<number | null> {
  const normalized = normalizeTitle(title);
  const results = await igdbQuery<Array<{ id: number; name: string }>>(
    "games",
    `search "${title.replace(/["\\]/g, " ")}"; fields id, name; limit 10;`,
  );
  return results.find((game) => normalizeTitle(game.name) === normalized)?.id ?? null;
}

export async function getGameMugshotsByIGDBId(igdbGameId: number): Promise<IGDBCharacterMugshot[]> {
  const characters = await igdbQuery<IGDBCharacter[]>(
    "characters",
    `fields id, name, mug_shot.image_id, mug_shot.alpha_channel; where games = (${Math.trunc(igdbGameId)}) & mug_shot != null; sort name asc; limit 24;`,
  );
  return characters.flatMap((character) => {
    const imageId = character.mug_shot?.image_id;
    if (!imageId) return [];
    const extension = character.mug_shot?.alpha_channel ? "png" : "jpg";
    return [{ id: character.id, name: character.name, image_url: `https://images.igdb.com/igdb/image/upload/t_cover_big/${imageId}.${extension}` }];
  });
}

export function normalizeTitle(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
