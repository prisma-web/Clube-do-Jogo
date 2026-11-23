// Rich review data for the LOCAL stack only (http://127.0.0.1:54381 / 127.0.0.1:54382).
//
//   node infra/app-db/seed-review-data.mjs        (also run by infra/local-supabase/service.mjs)
//
// Creates 8 accounts, 3 clubs with roles, past closed cycles (game of the month, ranking
// snapshots, comments), an open cycle with votes/reasons, comments with replies and
// reactions, libraries (progress, ratings, backlog, favorites, notes) and a pending invite.
// Games come from the local catalog snapshot through the same projection the app uses
// (lib/file-catalog.ts -> project_catalog_game, service role).
//
// Idempotent: fixed ids and ON CONFLICT DO NOTHING; a cycle that already exists is never
// rewritten, so rerunning keeps whatever the reviewer changed in the app. Clubs whose cycles
// were not created by this seed get no cycles from it.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { localEnvironment } from "../local-supabase/environment.mjs";

const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54382/postgres";
const env = localEnvironment();
for (const url of [env.NEXT_PUBLIC_SUPABASE_URL, DB_URL])
  if (new URL(url).hostname !== "127.0.0.1")
    throw new Error(`Refusing to seed a non-local target (${new URL(url).host}).`);

const CATALOG_DIR = resolve(process.env.CATALOG_LOCAL_DIR || ".local/catalog-mvp");
if (!existsSync(resolve(CATALOG_DIR, "catalog.json"))) {
  console.log(`Review data skipped: no local catalog snapshot in ${CATALOG_DIR}.`);
  process.exit(0);
}

const PASSWORD = "Clube-local-2026!";
const OWNER_PASSWORD = "Catalogo-local-2026!";
const sid = (name) => {
  const h = createHash("sha1").update(`clube-review-seed:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const at = (month, day, hour = 12, minute = 0) =>
  `${month}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`;
const nextMonth = (month) => {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

// ---------------------------------------------------------------- people
const PEOPLE = {
  catalogo: { email: "catalogo@local.test", name: "Explorador do catálogo", password: OWNER_PASSWORD, bio: "Dono dos clubes de teste. Joga de tudo um pouco." },
  ana: { email: "ana@local.test", name: "Ana Ribeiro", bio: "Metroidvanias, roguelikes e um bom café." },
  bruno: { email: "bruno@local.test", name: "Bruno Teixeira", bio: "Completa tudo em 100%. Sim, tudo." },
  carla: { email: "carla@local.test", name: "Carla Mendes", bio: "RPGs longos e histórias que doem." },
  diego: { email: "diego@local.test", name: "Diego Fernandes", bio: "Colecionador de retrô e de cartuchos sem caixa." },
  elisa: { email: "elisa@local.test", name: "Elisa Nogueira", bio: "Joga no Steam Deck no ônibus." },
  fabio: { email: "fabio@local.test", name: "Fábio Lima", bio: "Speedrunner nas horas vagas." },
  gabi: { email: "gabi@local.test", name: "Gabriela Souza", bio: null, privateLibrary: true },
};

// ---------------------------------------------------------------- games (local catalog titles)
const GAMES = {
  hades: "Hades", hollow: "Hollow Knight", outer: "Outer Wilds", disco: "Disco Elysium",
  celeste: "Celeste", stardew: "Stardew Valley", bg3: "Baldur’s Gate 3", witcher: "The Witcher 3: Wild Hunt",
  elden: "Elden Ring", portal2: "Portal 2", obra: "Return of the Obra Dinn", deadcells: "Dead Cells",
  sekiro: "Sekiro: Shadows Die Twice", cyberpunk: "Cyberpunk 2077", hl2: "Half-Life 2",
  ff9: "Final Fantasy IX", sotn: "Castlevania: Symphony of the Night", fusion: "Metroid Fusion",
  fft: "Final Fantasy Tactics", goldeneye: "GoldenEye 007", jsr: "Jet Set Radio", shenmue2: "Shenmue II",
  ocarina: "The Legend of Zelda: Ocarina of Time", chrono: "Chrono Trigger", supermetroid: "Super Metroid",
  undertale: "Undertale", papers: "Papers, Please", hades2: "Hades II", terraria: "Terraria", limbo: "Limbo",
};

// ---------------------------------------------------------------- clubs, roles, cycles
// Votes: "+game" = Jogaria (max 3 per member), "-game:reason[:text]" = Não jogaria.
const CLUBS = [
  {
    slug: "catalogo-local", name: "Clube do catálogo",
    members: { catalogo: "owner", ana: "admin", bruno: "member", carla: "member", diego: "member", elisa: "member" },
    former: { fabio: "left", gabi: "banned" },
    cycles: [
      { month: "2026-08", game: "hades", votes: {
        catalogo: "+hollow +outer +celeste", ana: "+hollow +outer -stardew:played_before", bruno: "+hollow +celeste +witcher",
        carla: "+witcher +outer -hollow:other:Não curto plataforma difícil", diego: "+hollow +stardew", elisa: "+celeste +hollow -witcher:cannot_run",
        fabio: "+hollow +celeste", gabi: "+stardew -outer:too_expensive" } },
      { month: "2026-09", game: "hollow", votes: {
        catalogo: "+outer +disco +portal2", ana: "+outer +obra", bruno: "+outer +portal2 -disco:other:Muito texto pra mim",
        carla: "+disco +outer +bg3", diego: "+outer +portal2", elisa: "+outer -bg3:cannot_run +obra", fabio: "+portal2 +outer" } },
      { month: "2026-10", game: "outer", votes: {
        catalogo: "+disco +bg3 +elden", ana: "+disco +obra -elden:other:Já tenho jogo difícil demais na fila",
        bruno: "+elden +disco", carla: "+disco +bg3 +witcher", diego: "+disco +sekiro -bg3:too_expensive", elisa: "+disco +celeste" } },
    ],
    current: { month: "2026-11", game: "disco", votes: {
      catalogo: "+celeste +bg3 +portal2 -sekiro:played_before", ana: "+celeste +obra +stardew -cyberpunk:cannot_run",
      bruno: "+bg3 +elden -stardew:played_before", carla: "+bg3 +witcher +celeste -deadcells:other:Roguelike não é minha praia",
      diego: "+sekiro +elden +portal2 -bg3:too_expensive", elisa: "+celeste +stardew -elden:cannot_run -cyberpunk:too_expensive" } },
    invite: { email: "convidada@local.test" },
  },
  {
    slug: "retro-local", name: "Clube retrô",
    members: { catalogo: "owner", diego: "admin", bruno: "member", fabio: "member", gabi: "member" },
    cycles: [
      { month: "2026-09", game: "ff9", votes: {
        catalogo: "+sotn +chrono +ocarina", diego: "+sotn +supermetroid", bruno: "+sotn +ocarina -goldeneye:played_before",
        fabio: "+sotn +supermetroid +chrono", gabi: "+chrono -ocarina:other:Já zerei umas cinco vezes" } },
      { month: "2026-10", game: "sotn", votes: {
        catalogo: "+fusion +chrono", diego: "+fusion +supermetroid +fft", bruno: "+fusion +goldeneye", fabio: "+fusion +chrono -fft:other:Tático demais",
        gabi: "+chrono +fusion" } },
    ],
    current: { month: "2026-11", game: "fusion", votes: {
      catalogo: "+chrono +ocarina -jsr:cannot_run", diego: "+chrono +fft +shenmue2", bruno: "+goldeneye +ocarina +chrono",
      fabio: "+supermetroid +chrono -shenmue2:too_expensive", gabi: "+jsr -goldeneye:played_before" } },
  },
  {
    slug: "indie-local", name: "Clube indie", owner: "ana",
    members: { ana: "owner", catalogo: "admin", carla: "member", elisa: "member", fabio: "member" },
    cycles: [
      { month: "2026-10", game: "undertale", votes: {
        ana: "+obra +papers +limbo", catalogo: "+obra +hades2", carla: "+obra +papers", elisa: "+papers +obra -terraria:other:Sem paciência pra crafting",
        fabio: "+hades2 +obra" } },
    ],
    current: { month: "2026-11", game: "obra", votes: {
      ana: "+papers +hades2 +terraria", catalogo: "+hades2 +limbo -terraria:played_before", carla: "+papers +limbo",
      elisa: "+papers -hades2:cannot_run", fabio: "+hades2 +deadcells +terraria" } },
  },
];

// Comments per cycle game: [key, author, day, hour, body, parentKey?, reactions "user:emoji ..."]
const COMMENTS = {
  "catalogo-local:2026-08": [
    ["c1", "ana", 3, 20, "Começando hoje! Alguém já tem uma build favorita com o arco?", null, "bruno:🔥 diego:👍"],
    ["c2", "bruno", 3, 22, "Arco com Chaos Shield é absurdo. Testa a Aspect of Chiron.", "c1", "ana:❤️"],
    ["c3", "carla", 9, 19, "A trilha sonora desse jogo é surreal. Escutei no trabalho a semana toda.", null, "ana:🎮 elisa:❤️ catalogo:👍"],
    ["c4", "diego", 15, 21, "Primeira fuga completa! Levou 23 tentativas 😅", null, "ana:🔥 bruno:🔥 carla:😂"],
    ["c5", "elisa", 15, 23, "Parabéns! Eu ainda estou travada no Asfódelo.", "c4", null],
    ["c6", "catalogo", 28, 18, "Fechando o mês: alguém chegou nos 32 de Calor?", null, "bruno:😂"],
  ],
  "catalogo-local:2026-09": [
    ["c1", "bruno", 2, 21, "Hollow Knight de novo, agora vou atrás do 112% 💀", null, "ana:🔥 diego:😂"],
    ["c2", "elisa", 6, 8, "Dica para quem está começando: comprem o mapa da Cornifer logo cedo.", null, "carla:👍 catalogo:👍"],
    ["c3", "carla", 6, 9, "Isso salvou minha vida em Greenpath.", "c2", null],
    ["c4", "diego", 20, 22, "O Hornet 2 é o melhor chefe do jogo e não aceito discordância.", null, "bruno:🔥"],
    ["c5", "ana", 21, 7, "Nosk é muito mais memorável 👀", "c4", "elisa:😂"],
  ],
  "catalogo-local:2026-10": [
    ["c1", "catalogo", 1, 20, "Regra do mês: sem spoiler fora das respostas. Esse jogo merece ser descoberto.", null, "ana:👍 carla:👍 elisa:❤️"],
    ["c2", "carla", 12, 23, "Acabei de entender o que acontece com o Sol. Estou sem palavras.", null, "ana:❤️ bruno:🎮"],
    ["c3", "elisa", 13, 7, "O Bramble Seed me deu pesadelos, sério.", null, "diego:😂 bruno:😂"],
    ["c4", "diego", 13, 9, "Dica: os peixes não enxergam se você desligar tudo.", "c3", null],
    ["c5", "bruno", 27, 22, "Terminei. Melhor final que eu já vi num jogo.", null, "ana:❤️ carla:❤️ catalogo:🔥"],
  ],
  "catalogo-local:2026-11": [
    ["c1", "ana", 2, 19, "Disco Elysium começou! Quem vai de Pensador e quem vai de Físico?", null, "carla:🔥 elisa:👍 catalogo:🎮"],
    ["c2", "carla", 2, 21, "Psique alta sempre. Quero conversar com a gravata.", "c1", "ana:😂 diego:😂"],
    ["c3", "bruno", 4, 22, "Falhei no teste de pegar a gravata no ventilador três vezes 😭", null, "ana:😂 elisa:😂 diego:😂"],
    ["c4", "diego", 8, 20, "Joguei com legendas em português e a tradução está ótima.", null, "catalogo:👍"],
    ["c5", "elisa", 10, 7, "Alguém mais ficou com dó do Cuno?", null, null],
    ["c6", "catalogo", 10, 9, "Cuno não quer sua pena, Cuno quer sua obediência.", "c5", "elisa:😂 bruno:🔥"],
    ["c7", "ana", 18, 23, "Lembrete: o ciclo fecha no fim do mês. Votem no próximo jogo no ranking!", null, "bruno:👍 carla:👍"],
  ],
  "retro-local:2026-09": [
    ["c1", "diego", 2, 21, "FF IX no PS1 original aqui, com memory card de 15 blocos.", null, "catalogo:🔥 fabio:🎮"],
    ["c2", "fabio", 10, 22, "Quina é a melhor personagem e ponto final.", null, "bruno:😂"],
    ["c3", "bruno", 11, 8, "Steiner discorda.", "c2", "fabio:😂"],
  ],
  "retro-local:2026-10": [
    ["c1", "catalogo", 1, 19, "Lembrem: o castelo invertido é metade do jogo!", null, "diego:👍 fabio:🔥"],
    ["c2", "gabi", 7, 22, "Peguei a Crissaegrim e o jogo virou outro.", null, "diego:😂"],
    ["c3", "fabio", 16, 21, "Rodei uma any% em 18 minutos. Ainda longe dos 12.", null, "bruno:🔥 catalogo:🔥"],
  ],
  "retro-local:2026-11": [
    ["c1", "diego", 1, 20, "Metroid Fusion no GBA SP retroiluminado. Quem mais?", null, "fabio:🎮 bruno:👍"],
    ["c2", "fabio", 3, 22, "SA-X me dá mais medo que qualquer jogo de terror.", null, "gabi:😂 catalogo:😂"],
    ["c3", "bruno", 4, 8, "Concordo. Aquela música quando ele aparece…", "c2", null],
    ["c4", "catalogo", 12, 21, "Dica: Nightmare fica bem mais fácil com Diffusion Missiles.", null, "diego:👍"],
  ],
  "indie-local:2026-10": [
    ["c1", "ana", 1, 20, "Undertale! Rota pacifista primeiro, combinado?", null, "carla:❤️ elisa:👍"],
    ["c2", "carla", 9, 23, "Papyrus é a melhor coisa que já aconteceu nos videogames.", null, "ana:😂 fabio:😂"],
  ],
  "indie-local:2026-11": [
    ["c1", "ana", 2, 21, "Obra Dinn: façam anotações em papel, é muito mais divertido.", null, "carla:👍 catalogo:🎮"],
    ["c2", "elisa", 5, 7, "Já identifiquei 20 destinos e ainda estou perdida no capítulo 3.", null, "fabio:🔥"],
    ["c3", "carla", 5, 9, "Presta atenção nos sotaques!", "c2", "elisa:❤️"],
    ["c4", "fabio", 14, 22, "Terminei com 60/60. Agora quero esquecer tudo e jogar de novo.", null, "ana:🔥 catalogo:🔥 carla:❤️"],
  ],
};

// Personal libraries: progress "game:status[:rating]", backlog and favorites.
const LIBRARIES = {
  catalogo: { progress: "hades:finished:9 hollow:finished:9.5 outer:finished:10 disco:started ff9:finished:8.5 sotn:finished:9 fusion:started undertale:finished:9 obra:started celeste:finished:8", backlog: "bg3 portal2 chrono ocarina hades2", favorites: "outer sotn hollow" },
  ana: { progress: "hades:finished:9 hollow:finished:10 outer:finished:9.5 disco:started undertale:finished:10 obra:finished:9 celeste:finished:9.5", backlog: "stardew papers hades2 obra", favorites: "hollow celeste undertale" },
  bruno: { progress: "hades:finished:8.5 hollow:finished:10 outer:finished:10 disco:started ff9:finished:9 sotn:started fusion:started elden:finished:9.5 portal2:finished:9", backlog: "bg3 goldeneye ocarina", favorites: "elden hollow" },
  carla: { progress: "hades:finished:8 hollow:started outer:finished:10 disco:finished:10 undertale:finished:9 obra:started witcher:finished:10", backlog: "bg3 celeste papers", favorites: "disco witcher outer" },
  diego: { progress: "hades:finished:9 hollow:finished:9 outer:started disco:started ff9:finished:10 sotn:finished:10 fusion:finished:9 sekiro:finished:9.5", backlog: "elden portal2 chrono fft shenmue2", favorites: "sotn ff9 fusion" },
  elisa: { progress: "hades:started hollow:finished:8.5 outer:finished:9 disco:started undertale:finished:8 obra:started stardew:finished:9", backlog: "celeste papers", favorites: "stardew" },
  fabio: { progress: "hades:finished:9.5 hollow:finished:9 ff9:started sotn:finished:9.5 fusion:finished:10 obra:finished:10 supermetroid:finished:10 hades2:started", backlog: "deadcells terraria chrono", favorites: "supermetroid sotn" },
  gabi: { progress: "ff9:finished:7.5 sotn:finished:8 chrono:finished:9", backlog: "jsr", favorites: "chrono" },
};
const NOTES = [
  ["catalogo", "disco", "Pensamentos para equipar: Vermelho Volumétrico. Lembrar de falar com a Joyce de novo."],
  ["ana", "hollow", "Rota: Greenpath → Fog Canyon → City of Tears. Comprar Wayward Compass."],
  ["carla", "disco", "A gravata fala. Eu deveria me preocupar?"],
  ["diego", "fusion", "Itens perdidos: setor 3 (PYR), 2 tanques de míssil depois do elevador."],
];

// ---------------------------------------------------------------- auth accounts
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const listed = await admin.auth.admin.listUsers({ perPage: 1000 });
if (listed.error) throw listed.error;
const ids = {};
for (const [key, person] of Object.entries(PEOPLE)) {
  const existing = listed.data.users.find((u) => u.email === person.email);
  const password = person.password || PASSWORD;
  if (existing) {
    ids[key] = existing.id;
    const updated = await admin.auth.admin.updateUserById(existing.id, { password });
    if (updated.error) throw updated.error;
  } else {
    const created = await admin.auth.admin.createUser({ email: person.email, password, email_confirm: true, user_metadata: { name: person.name } });
    if (created.error) throw created.error;
    ids[key] = created.data.user.id;
  }
}

// ---------------------------------------------------------------- games through the app's projection
// file-catalog.ts is the adapter the web app uses in local-file mode; Node strips its types.
process.removeAllListeners("warning");
const { createFileCatalog } = await import("../../apps/web/src/lib/file-catalog.ts");
const catalog = createFileCatalog(CATALOG_DIR);
const gameIds = {};
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
try {
  for (const [key, title] of Object.entries(GAMES)) {
    const match = (await catalog.search(title, { limit: 40 })).find((g) => g.title === title);
    if (!match) throw new Error(`Local catalog has no ready game titled "${title}".`);
    const projected = await admin.rpc("project_catalog_game", { payload: match });
    if (projected.error?.code === "23505") {
      // Same rule as lib/catalog-projection.ts: a collision is held for mapping; reuse the link.
      const linked = await db.query("SELECT game_id FROM catalog_game_links WHERE catalog_id=$1", [match.id]);
      if (!linked.rowCount) throw new Error(`Projection of "${title}" needs manual mapping.`);
      gameIds[key] = linked.rows[0].game_id;
    } else if (projected.error) throw projected.error;
    else gameIds[key] = projected.data.id;
  }

  await db.query("BEGIN");
  const q = (sql, params = []) => db.query(sql, params);
  const user = (key) => ids[key];
  const game = (key) => {
    if (!gameIds[key]) throw new Error(`Unknown seed game ${key}`);
    return gameIds[key];
  };

  // Profiles and library visibility (completions only count for libraries members can read).
  for (const [key, person] of Object.entries(PEOPLE)) {
    await q("UPDATE profiles SET name=$2, bio=$3 WHERE id=$1", [user(key), person.name, person.bio]);
    await q(
      `INSERT INTO account_preferences(user_id, library_visibility) VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING`,
      [user(key), person.privateLibrary ? "private" : "club_members"],
    );
  }

  // Libraries.
  for (const [key, library] of Object.entries(LIBRARIES)) {
    let day = 1;
    for (const entry of library.progress.split(" ")) {
      const [g, status, rating] = entry.split(":");
      day += 3;
      const started = `2026-${String(6 + (day % 5)).padStart(2, "0")}-${String((day % 27) + 1).padStart(2, "0")}T20:00:00Z`;
      await q(
        `INSERT INTO game_progress(id, user_id, game_id, status, rating, rating_mode, started_at, finished_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'simple', $6::timestamptz, CASE WHEN $4 = 'finished' THEN $6::timestamptz + interval '12 days' END,
                 CASE WHEN $4 = 'finished' THEN $6::timestamptz + interval '12 days' ELSE $6::timestamptz END)
         ON CONFLICT (user_id, game_id) DO NOTHING`,
        [sid(`progress:${key}:${g}`), user(key), game(g), status, rating ? Number(rating) : null, started],
      );
    }
    for (const [i, g] of library.backlog.split(" ").entries())
      await q("INSERT INTO backlogs(id, user_id, game_id, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, game_id) DO NOTHING",
        [sid(`backlog:${key}:${g}`), user(key), game(g), at("2026-07", 2 + i * 4, 21)]);
    for (const [i, g] of library.favorites.split(" ").entries())
      await q("INSERT INTO favorite_games(id, user_id, game_id, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, game_id) DO NOTHING",
        [sid(`favorite:${key}:${g}`), user(key), game(g), at("2026-07", 3 + i * 5, 22)]);
  }
  for (const [key, g, body] of NOTES)
    await q("INSERT INTO game_notes(id, user_id, game_id, body, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $5) ON CONFLICT (id) DO NOTHING",
      [sid(`note:${key}:${g}`), user(key), game(g), body, at("2026-11", 6, 22)]);

  const summary = [];
  for (const club of CLUBS) {
    // Club and settings (catalogo-local/retro-local usually come from seed-catalog-preview.mjs).
    const ownerKey = club.owner || "catalogo";
    await q(
      `INSERT INTO clubs(id, name, slug, created_by, created_at) VALUES ($1, $2, $3, $4, '2026-06-01T12:00:00Z')
       ON CONFLICT (slug) DO NOTHING`,
      [sid(`club:${club.slug}`), club.name, club.slug, user(ownerKey)],
    );
    const clubId = (await q("SELECT id FROM clubs WHERE slug=$1", [club.slug])).rows[0].id;
    await q("INSERT INTO club_settings(club_id) VALUES ($1) ON CONFLICT (club_id) DO NOTHING", [clubId]);
    let joined = 0;
    for (const [key, role] of Object.entries(club.members))
      await q(
        `INSERT INTO club_memberships(club_id, user_id, role, status, joined_at) VALUES ($1, $2, $3, 'active', $4)
         ON CONFLICT (club_id, user_id) DO NOTHING`,
        [clubId, user(key), role, at("2026-06", 2 + joined++ * 2, 19)],
      );
    for (const [key, status] of Object.entries(club.former || {})) {
      const inserted = await q(
        `INSERT INTO club_memberships(club_id, user_id, role, status, joined_at) VALUES ($1, $2, 'member', $3, $4)
         ON CONFLICT (club_id, user_id) DO NOTHING`,
        [clubId, user(key), status, at("2026-06", 20, 19)],
      );
      if (inserted.rowCount && status === "banned")
        await q(
          "INSERT INTO club_audit_events(club_id, actor_id, action, payload, created_at) VALUES ($1, $2, 'member.banned', $3, '2026-10-05T21:00:00Z')",
          [clubId, user(ownerKey), { user_id: user(key) }],
        );
    }

    // Cycles: only on clubs whose cycle history is ours (or empty).
    const seededCycleIds = new Set([...club.cycles, club.current].map((c) => sid(`cycle:${club.slug}:${c.month}`)));
    const existing = (await q("SELECT id, month, status FROM club_cycles WHERE club_id=$1", [clubId])).rows;
    if (existing.some((row) => !seededCycleIds.has(row.id))) {
      summary.push(`${club.slug}: cycles left untouched (created in the app)`);
      continue;
    }
    const owner = user(ownerKey);
    const insertActivity = async (cycleId, month, gameKey, votes) => {
      // Votes and comments of closed months cannot go through the live-cycle triggers, so the
      // rows are written as the app would have written them (cycle_id bound explicitly).
      await q("SET LOCAL session_replication_role = replica");
      const votingMonth = nextMonth(month);
      let minute = 0;
      for (const [key, spec] of Object.entries(votes || {})) {
        for (const vote of spec.split(/ (?=[+-][a-z])/)) {
          const [head, reason, ...text] = vote.split(":");
          const choice = head.startsWith("+") ? "would_play" : "would_not_play";
          const g = head.slice(1);
          await q(
            `INSERT INTO votes(id, club_id, cycle_id, user_id, game_id, vote_month, choice, reason, reason_text, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (club_id, user_id, game_id, vote_month) DO NOTHING`,
            [sid(`vote:${club.slug}:${votingMonth}:${key}:${g}`), clubId, cycleId, user(key), game(g), votingMonth, choice,
              reason || null, text.length ? text.join(":") : null, at(month, 3 + (minute % 20), 12 + (minute % 10), minute % 60)],
          );
          minute += 7;
        }
      }
      for (const [key, author, day, hour, body, parent, reactions] of COMMENTS[`${club.slug}:${month}`] || []) {
        const commentId = sid(`comment:${club.slug}:${month}:${key}`);
        await q(
          `INSERT INTO club_comments(id, club_id, cycle_id, user_id, game_id, club_month, parent_id, body, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) ON CONFLICT (id) DO NOTHING`,
          [commentId, clubId, cycleId, user(author), game(gameKey), month, parent ? sid(`comment:${club.slug}:${month}:${parent}`) : null, body, at(month, day, hour)],
        );
        for (const reaction of reactions ? reactions.split(" ") : []) {
          const [who, emoji] = reaction.split(":");
          await q(
            `INSERT INTO comment_reactions(id, comment_id, club_id, cycle_id, user_id, game_id, club_month, emoji, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (comment_id, user_id, emoji) DO NOTHING`,
            [sid(`reaction:${commentId}:${who}:${emoji}`), commentId, clubId, cycleId, user(who), game(gameKey), month, emoji, at(month, day, hour, 30)],
          );
        }
      }
      await q("SET LOCAL session_replication_role = origin");
    };

    for (const cycle of club.cycles) {
      const cycleId = sid(`cycle:${club.slug}:${cycle.month}`);
      if (existing.some((row) => row.id === cycleId)) continue;
      await q(
        `INSERT INTO club_cycles(id, club_id, month, game_id, status, started_at, selected_by) VALUES ($1, $2, $3, $4, 'active', $5, $6)`,
        [cycleId, clubId, cycle.month, game(cycle.game), at(cycle.month, 1, 12), owner],
      );
      await insertActivity(cycleId, cycle.month, cycle.game, cycle.votes);
      // The real close path: snapshots of progress, notes and the ranking, then closed.
      await q("SELECT freeze_scoped_cycle($1, $2, $3)", [clubId, cycle.month, nextMonth(cycle.month)]);
      const closedAt = at(nextMonth(cycle.month), 1, 11);
      await q("UPDATE club_cycles SET status='closed', closed_at=$2 WHERE id=$1", [cycleId, closedAt]);
      await q("UPDATE ranking_snapshots SET finalized_at=$3 WHERE club_id=$1 AND voting_month=$2", [clubId, cycle.month, closedAt]);
      await q("UPDATE cycle_progress_snapshots SET captured_at=$3 WHERE club_id=$1 AND cycle_month=$2", [clubId, cycle.month, closedAt]);
      summary.push(`${club.slug}: closed cycle ${cycle.month} (${GAMES[cycle.game]})`);
    }
    const current = club.current;
    const currentId = sid(`cycle:${club.slug}:${current.month}`);
    const row = existing.find((r) => r.id === currentId);
    if (!row) {
      await q(
        `INSERT INTO club_cycles(id, club_id, month, game_id, status, started_at, selected_by) VALUES ($1, $2, $3, $4, 'active', $5, $6)`,
        [currentId, clubId, current.month, game(current.game), at(current.month, 1, 12), owner],
      );
    }
    if (!row || row.status === "active") {
      await insertActivity(currentId, current.month, current.game, current.votes);
      summary.push(`${club.slug}: open cycle ${current.month} (${GAMES[current.game]}) with votes for ${nextMonth(current.month)}`);
    }

    if (club.invite) {
      const token = createHash("sha256").update(`clube-review-invite:${club.slug}`).digest("base64url");
      await q(
        `INSERT INTO club_invites(id, club_id, token_hash, invited_by, expires_at, max_uses, email)
         VALUES ($1, $2, $3, $4, now() + interval '30 days', 1, $5)
         ON CONFLICT (id) DO UPDATE SET expires_at = greatest(club_invites.expires_at, now() + interval '7 days')`,
        [sid(`invite:${club.slug}`), clubId, createHash("sha256").update(token).digest("hex"), owner, club.invite.email],
      );
      summary.push(`${club.slug}: pending invite for ${club.invite.email} → http://127.0.0.1:43122/convite/${token}`);
    }
    await q(
      `INSERT INTO club_reports(id, club_id, reporter_id, target_user_id, reason, created_at)
       VALUES ($1, $2, $3, NULL, $4, '2026-11-12T22:00:00Z') ON CONFLICT (id) DO NOTHING`,
      [sid(`report:${club.slug}`), clubId, user(Object.keys(club.members).find((k) => club.members[k] === "member")),
        "Comentário com spoiler do final fora das respostas. Podem esconder?"],
    );
  }
  await q("COMMIT");
  console.log("Review data ready (local only):");
  for (const line of summary) console.log(`  ${line}`);
  console.log("Accounts (all @local.test):");
  for (const [key, person] of Object.entries(PEOPLE)) {
    const roles = CLUBS.flatMap((club) =>
      club.members[key] ? [`${club.slug}:${club.members[key]}`] : club.former?.[key] ? [`${club.slug}:${club.former[key]}`] : [],
    );
    console.log(`  ${person.email.padEnd(22)} ${person.password || PASSWORD}  ${person.name} — ${roles.join(", ") || "no club"}`);
  }
} catch (error) {
  await db.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await db.end();
}
