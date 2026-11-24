import test from "node:test";
import assert from "node:assert/strict";
import { steamGallery, officialGallery, archiveSearch, archivePage, launchboxGallery, discoverGallery } from "./gallery.mjs";

const game = { title: "Resident Evil 2", platforms: ["PlayStation", "Nintendo 64"], release_year: 1998, aliases: [] };
const card = (id, title, year, platform) => `<a href="./game.php?id=${id}"><p>${title}</p><p>${year}-01-21</p><p class="text-muted">${platform}</p></a>`;
test("archive search separates original from remake and unsupported platform", () => {
  const html = card(1, "Resident Evil 2", 2019, "Sony Playstation 4") + card(2, "Resident Evil 2", 1998, "Sony Playstation") + card(3, "Resident Evil 2: Deluxe", 1998, "Sony Playstation");
  assert.deepEqual(archiveSearch(html, game, "tgdb").map((r) => r.id), ["2"]);
  assert.equal(archiveSearch(card(2, "Resident Evil 2", 1998, "Sony Playstation"), { ...game, release_year: null }, "tgdb").length, 0);
});
test("Steam validates app identity and keeps only same-app CDN assets", () => {
  const data = { "10": { success: true, data: { steam_appid: 10, name: "Resident Evil 2", screenshots: [
    { path_full: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/10/a.jpg" },
    { path_full: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/11/a.jpg" },
    { path_full: "https://example.org/steam/apps/10/a.jpg" },
  ] } } };
  assert.equal(steamGallery(data, game, "10").length, 1);
  assert.equal(steamGallery(data, { ...game, title: "Resident Evil 3" }, "10").length, 0);
  data["10"].data.name = "Resident Evil 2 (1998)";
  assert.equal(steamGallery(data, game, "10").length, 1);
  assert.equal(steamGallery(data, { ...game, title: "Resident Evil 2 (2019)", release_year: 2019 }, "10").length, 0);
});
test("official Nintendo extracts screenshot roles rather than generic logos or recommendations", () => {
  const html = `<title>Resident Evil 2 | Nintendo</title><img src="https://www.nintendo.com/logo.png"><script>var images=['https://www.nintendo.com/eu/media/images/06_screenshots/test/a.jpg'];</script>`;
  assert.equal(officialGallery(html, game, "https://www.nintendo.com/game").length, 1);
  assert.equal(officialGallery(html, { ...game, title: "Resident Evil 3" }, "https://www.nintendo.com/game").length, 0);
});
test("Pokémon escaped JSON paths resolve from origin, not gameplay directory", () => {
  const html = `<title>Resident Evil 2 | Pokémon</title><script>{\\"src\\":\\"en-us/assets/screens/one.jpg\\"}</script>`;
  assert.equal(officialGallery(html, game, "https://legends.arceus.pokemon.com/en-us/gameplay/")[0].url,
    "https://legends.arceus.pokemon.com/en-us/assets/screens/one.jpg");
  assert.deepEqual(officialGallery(html, game, "https://legends.arceus.pokemon.com/en-us/shop/"), []);
});
test("archive detail identity and screenshot ownership are checked again", () => {
  const html = `<h1>Resident Evil 2</h1><p>Platform: <a>Sony Playstation</a></p><p>ReleaseDate: 1998-01-21</p>
    <a href="https://cdn.thegamesdb.net/images/original/screenshots/2937-1.jpg">one</a>
    <a href="https://cdn.thegamesdb.net/images/original/screenshots/2938-1.jpg">other game</a>
    <a href="https://youtube.com/watch?v=abcdefghijk">Trailer</a>`;
  const parsed = archivePage(html, game, "https://thegamesdb.net/game.php?id=2937", "tgdb");
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.videos[0].official, false);
  assert.equal(archivePage(html.replace("1998-01-21", "2019-01-21"), game, "https://thegamesdb.net/game.php?id=2937", "tgdb"), null);
});
test("LaunchBox admits only gameplay for exact game, never box scans or fanart", () => {
  const html = ["Screenshot - Gameplay Image", "Screenshot - Title Image", "Fanart - Background Image", "Box - Front Image"]
    .map((role, i) => `<a href="https://images.launchbox-app.com/${i}.jpg" data-title="Resident Evil 2 - ${role} (North America)">`).join("");
  assert.equal(launchboxGallery(html, game, "https://gamesdb.launchbox-app.com/games/images/2937-game", "PlayStation").length, 1);
});
test("discovery respects network budget on failure and does not mutate game", async () => {
  const snapshot = JSON.stringify(game); let requests = 0;
  const result = await discoverGallery(game, { claims: {} }, { get: async () => { requests++; throw Error("offline"); } }, { maxRequests: 1 });
  assert.equal(requests, 1);
  assert.equal(result.requests, 1);
  assert.deepEqual(result.candidates, []);
  assert.equal(JSON.stringify(game), snapshot);
});
test("Pokémon discovery prefers the linked gameplay page over shop promotional assets", async () => {
  const parent = "https://legends.arceus.pokemon.com/en-us/shop/";
  const input = { ...game, provenance: { cover: { source: parent } } };
  const io = { get: async (url) => ({ url, bytes: Buffer.from(`<title>Resident Evil 2 | Pokémon</title>` + (url === parent
    ? `<a href="/en-us/gameplay/">Gameplay</a><img src="en-us/assets/screens/outfit.jpg">`
    : Array.from({length:5}, (_, i) => `<img src="en-us/assets/screens/scene${i}.jpg">`).join(""))) }) };
  const result = await discoverGallery(input, { claims: {} }, io);
  assert.equal(result.candidates.length, 5);
  assert.equal(result.requests, 2);
  assert.ok(result.candidates.every((c) => c.source.endsWith("/gameplay/") && !c.url.includes("outfit")));
});

const steamFixture = () => {
  const g = { title: "Hades", platforms: ["PC"], release_year: 2020 };
  const entity = { claims: { P1733: [{ mainsnak: { datavalue: { value: "1145360" } } }] } };
  const steam = { "1145360": { success: true, data: { steam_appid: 1145360, name: "Hades", screenshots:
    Array.from({ length: 5 }, (_, i) => ({ path_full: `https://shared.fastly.steamstatic.com/steam/apps/1145360/ss_${i}.jpg` })) } } };
  const urls = [];
  const io = { get: async (url) => {
    urls.push(url);
    let body;
    if (url.includes("appdetails")) body = JSON.stringify(steam);
    else if (url.includes("search.php")) body = card(100, "Hades", 2020, "PC");
    else if (url.includes("game.php")) body = `<h1>Hades</h1><p>Platform: <a>PC</a></p><p>ReleaseDate: 2020-09-17</p><a href="https://youtu.be/abcdefghijk">Trailer</a>`;
    else throw Error("Unexpected discovery request");
    return { bytes: Buffer.from(body), url };
  } };
  return { g, entity, urls, io };
};
test("complete Steam gallery still short-circuits when no trailer search requested", async () => {
  const f = steamFixture(), result = await discoverGallery(f.g, f.entity, f.io);
  assert.equal(result.candidates.length, 5); assert.equal(result.requests, 1); assert.deepEqual(result.videoCandidates, []);
});
test("seekTrailer discovers archive video while retaining preferred Steam images", async () => {
  const f = steamFixture(), result = await discoverGallery(f.g, f.entity, f.io, { seekTrailer: true });
  assert.equal(result.candidates.length, 5); assert.equal(result.requests, 3);
  assert.equal(result.videoCandidates[0].id, "abcdefghijk");
  assert.ok(result.candidates.every((image) => image.kind === "Screenshot Steam"));
  assert.ok(f.urls.every((url) => !url.endsWith(".jpg")), "discovery never downloads extra images");
});
test("seekTrailer does not accept other platform editions or exceed its request budget", async () => {
  const f = steamFixture(); const original = f.io.get;
  f.io.get = async (url) => url.includes("search.php")
    ? (f.urls.push(url), { url, bytes: Buffer.from(card(100, "Hades", 2020, "PlayStation 3")) })
    : original(url);
  const result = await discoverGallery(f.g, f.entity, f.io, { seekTrailer: true, maxRequests: 3 });
  assert.equal(result.candidates.length, 5); assert.equal(result.requests, 2);
  assert.deepEqual(result.videoCandidates, []);
  assert.ok(!f.urls.some((url) => url.includes("game.php")));
});
test("unvalidated official feature clips do not suppress independent archive trailer discovery", async () => {
  const f = steamFixture(), source = "https://www.nintendo.com/hades/";
  f.g.provenance = { cover: { source } };
  const original = f.io.get;
  f.io.get = async (url) => url === source
    ? (f.urls.push(url), { url, bytes: Buffer.from('<title>Hades | Nintendo</title><iframe src="https://www.youtube.com/embed/features001"></iframe>') })
    : original(url);
  const result = await discoverGallery(f.g, f.entity, f.io, { seekTrailer: true, maxRequests: 8 });
  assert.equal(result.requests, 4);
  assert.ok(result.videoCandidates.some((video) => video.id === "features001" && video.official));
  assert.ok(result.videoCandidates.some((video) => video.id === "abcdefghijk" && !video.official));
  assert.equal(result.candidates.length, 5);
  assert.ok(result.candidates.every((image) => image.kind === "Screenshot Steam"));
});

test("annual series: a bare trailing year is part of the title", () => {
  const pes = { title: "Pro Evolution Soccer 2013", platforms: ["Xbox 360"], release_year: 2012, aliases: [] };
  const html = `<a href="./game.php?id=7"><p>Pro Evolution Soccer 2012</p><p class="text-muted">Microsoft Xbox 360</p><p>2011-09-27</p></a>
    <a href="./game.php?id=8"><p>Pro Evolution Soccer 2013</p><p class="text-muted">Microsoft Xbox 360</p><p>2012-09-20</p></a>`;
  assert.deepEqual(archiveSearch(html, pes, "tgdb").map((match) => match.id), ["8"]);
});
