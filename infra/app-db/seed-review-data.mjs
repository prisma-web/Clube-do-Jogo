// Rich review data for the LOCAL stack only (http://127.0.0.1:54381 / 127.0.0.1:54382).
//
//   node infra/app-db/seed-review-data.mjs        (also run by infra/local-supabase/service.mjs)
//
// Creates 8 accounts, 3 clubs with roles, past closed cycles (game of the month, ranking
// snapshots, comments), an open cycle with votes/reasons, comments with replies and
// reactions, libraries (progress, ratings, backlog, favorites, notes) and a pending invite.
// Phase 2 (docs/product-direction.md): meetings in every state with suggestions, "posso" votes
// and RSVPs with reasons, meeting conversations with mentions and reactions, read and unread
// notifications, invites with a short code / without expiry, and the personal diary (logs,
// statuses, ordered favorites, lists and follows).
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

// ---------------------------------------------------------------- phase 2 (catalogo-local)
// Meetings. `in` = days from today (kept in the future on every run), `on` = fixed past date.
// options: [key, kind, days from today (time) or [name, url] (place), suggester, "who said posso"]
// rsvps: "person:status[:reason]"   messages: [key, author, minutes ago, body, parentKey?, reactions, flag?]
const MEETINGS = [
  {
    key: "scheduled", status: "scheduled", by: "ana", mode: "in_person", in: 6, at: "22:30",
    place: ["Café Passeio", "https://www.openstreetmap.org/?mlat=-3.7275&mlon=-38.5270#map=17/-3.7275/-38.5270"],
    notes: "Mesa reservada no fundo. Quem terminou o jogo senta longe de quem não terminou. 😄",
    options: [
      ["t1", "time", 6, "ana", "ana catalogo bruno carla"], ["t2", "time", 7, "bruno", "bruno diego"],
      ["p1", "place", ["Café Passeio", "https://www.openstreetmap.org/?mlat=-3.7275&mlon=-38.5270#map=17/-3.7275/-38.5270"], "ana", "ana catalogo carla elisa"],
      ["p2", "place", ["Casa do Bruno", null], "bruno", "bruno"],
    ],
    rsvps: ["ana:going", "catalogo:going", "bruno:going:Levo o baralho de cartas do jogo.", "carla:maybe:Depende do plantão de sábado.",
      "diego:not_going:Viagem a trabalho, volto só na segunda."],
    messages: [
      ["m1", "ana", 2880, "Encontro marcado! Quem puder, chega às 19h30 para pegar a mesa grande.", null, "catalogo:👍 bruno:🔥"],
      ["m2", "bruno", 2700, "Eu levo o baralho. @[Carla Mendes](carla), você consegue vir depois do plantão?", "m1", "carla:❤️"],
      ["m3", "carla", 2640, "Vou tentar! Se eu atrasar, guardem um lugar.", "m2", null],
      ["m4", "catalogo", 1500, "@[Elisa Nogueira](elisa) faltou você responder. Você vai?", null, "ana:👍"],
      ["m5", "diego", 1400, "Não vou conseguir desta vez, mas quero o resumo depois.", null, "catalogo:😢", "edited"],
      ["m6", "bruno", 1300, "(mensagem apagada)", null, null, "deleted"],
    ],
  },
  {
    key: "planning", status: "planning", by: "catalogo", mode: "online", title: "Maratona de fim de ano",
    notes: "Uma noite inteira jogando juntos no Discord. Votem nos dias em que vocês podem.",
    options: [
      ["t1", "time", 18, "catalogo", "catalogo ana bruno elisa"], ["t2", "time", 19, "ana", "ana carla"], ["t3", "time", 25, "diego", "diego catalogo"],
      ["p1", "place", ["Discord do clube", "https://discord.com/channels/@me"], "catalogo", "catalogo ana bruno diego elisa"],
      ["p2", "place", ["Gather Town", "https://app.gather.town/"], "elisa", "elisa carla"],
    ],
    rsvps: [],
    messages: [
      ["m1", "catalogo", 600, "Abri a enquete da maratona. Sugiram outras datas se nenhuma servir.", null, "ana:👍 elisa:🎮"],
      ["m2", "elisa", 540, "Posso no dia 18 se for depois das 20h.", "m1", null],
    ],
  },
  {
    key: "proposed", status: "proposed", by: "bruno", mode: "in_person", title: "Campeonato de Mario Kart",
    notes: "Proposta: um torneio rápido antes do próximo ciclo. Levo o console.",
    options: [["t1", "time", 12, "bruno", "bruno"], ["p1", "place", ["Casa do Bruno", null], "bruno", "bruno"]],
    rsvps: [], messages: [],
  },
  {
    key: "done", status: "done", by: "catalogo", mode: "online", on: "2026-10-25T22:00:00Z", cycle: "2026-10",
    place: ["Discord do clube", "https://discord.com/channels/@me"], notes: "Conversa com spoilers liberados sobre o final.",
    options: [],
    rsvps: ["catalogo:going", "ana:going", "bruno:going:Terminei ontem, preciso falar sobre isso.", "carla:going", "elisa:maybe", "diego:not_going:Ainda não terminei."],
    messages: [["m1", "bruno", 43000, "Foi ótimo! Melhor discussão que já tivemos.", null, "ana:❤️ carla:❤️ catalogo:🔥"]],
  },
  {
    key: "cancelled", status: "cancelled", by: "ana", mode: "in_person", title: "Piquenique do clube", on: "2026-11-08T18:00:00Z",
    place: ["Parque do Cocó", null], cancel: "Previsão de chuva forte.", options: [], rsvps: ["catalogo:going", "bruno:maybe"], messages: [],
  },
];

// Notifications: [key, recipient, kind, actor, hours ago, read?, meetingKey/extra]
const NOTIFICATIONS = [
  ["n1", "catalogo", "meeting_scheduled", "ana", 48, true, "scheduled"],
  ["n2", "catalogo", "message_reply", "bruno", 45, true, "scheduled:m2"],
  ["n3", "catalogo", "invite_accepted", "elisa", 30, true, null],
  ["n4", "catalogo", "meeting_proposed", "bruno", 20, false, "proposed"],
  ["n5", "catalogo", "message_mention", "ana", 6, false, "planning:m1"],
  ["n6", "catalogo", "meeting_rsvp_reminder", null, 3, false, "scheduled"],
  ["n7", "catalogo", "cycle_started", "ana", 500, true, null],
  ["n8", "ana", "meeting_proposed", "bruno", 20, false, "proposed"],
  ["n9", "ana", "meeting_created", "catalogo", 10, true, "planning"],
  ["n10", "carla", "message_mention", "bruno", 45, false, "scheduled:m2"],
  ["n11", "carla", "meeting_scheduled", "ana", 48, true, "scheduled"],
  ["n12", "elisa", "message_mention", "catalogo", 25, false, "scheduled:m4"],
  ["n13", "elisa", "meeting_rsvp_reminder", null, 3, false, "scheduled"],
  ["n14", "bruno", "meeting_cancelled", "ana", 380, true, "cancelled"],
  ["n15", "diego", "meeting_scheduled", "ana", 48, false, "scheduled"],
];

// Invites of catalogo-local: [key, creator, code, expires (interval or null = never), max uses, uses, state]
const INVITES = [
  ["code", "catalogo", "K7QXM2PA", "7 days", 10, 3, "active"],
  ["forever", "ana", null, null, null, 12, "active"],
  ["member", "bruno", "D4T3R0NN", "12 hours", 5, 0, "active"],
  ["expired", "ana", "EXP1RED0", "-2 days", 25, 4, "expired"],
  ["revoked", "catalogo", "REV0KED0", "7 days", 50, 1, "revoked"],
];

// Diary. Logs: "game:date:rating(half stars 1-10 or -):status(or -):visibility[:flags]" (flags: l liked, r replay, s spoiler)
const DIARY = {
  catalogo: {
    logs: ["outer:2026-10-28:10:finished:public:l", "hollow:2026-09-27:9:finished:public:l", "hades:2026-08-30:9:finished:public", "disco:2026-11-12:-:playing:public",
      "sotn:2026-10-20:9:completed:followers:lr", "celeste:2026-07-14:8:finished:public", "undertale:2026-06-20:9:finished:followers:s", "fusion:2026-11-05:-:playing:private"],
    reviews: { outer: "Um jogo que só pode ser jogado uma vez. Guardo cada descoberta.", sotn: "Rejoguei até os 200,6%. O castelo invertido continua genial.", undertale: "O final verdadeiro muda tudo o que você achava do Flowey." },
    platform: { outer: "PC", sotn: "PlayStation", disco: "Steam Deck" },
    statuses: "elden:paused cyberpunk:abandoned",
    lists: [
      { key: "metroidvanias", title: "Metroidvanias essenciais", description: "Do clássico ao moderno, na ordem em que eu recomendaria.", ranked: true, visibility: "public",
        items: [["hollow", "O melhor mapa do gênero."], ["sotn", "Onde tudo começou para mim."], ["supermetroid", null], ["fusion", "Mais linear, mais tenso."], ["deadcells", "Entra pela movimentação."]] },
      { key: "clube", title: "Já passaram pelo clube", description: null, ranked: false, visibility: "followers",
        items: [["hades", null], ["hollow", null], ["outer", "O favorito do clube até agora."], ["disco", null]] },
    ],
    follows: "ana bruno carla diego",
  },
  ana: {
    logs: ["hollow:2026-09-25:10:completed:public:l", "celeste:2026-07-02:10:finished:public:l", "undertale:2026-10-30:10:finished:public:l", "outer:2026-10-26:9:finished:followers",
      "obra:2026-11-09:9:finished:public", "hades:2026-08-22:9:finished:public", "disco:2026-11-15:-:playing:followers"],
    reviews: { hollow: "112% e ainda quero mais. Obrigada, Team Cherry.", obra: "Façam anotações em papel. É outro jogo assim." },
    platform: { celeste: "Nintendo Switch" },
    statuses: "stardew:paused",
    lists: [{ key: "fim-de-semana", title: "Para zerar num fim de semana", description: "Curtos, fechados e sem enrolação.", ranked: false, visibility: "public",
      items: [["celeste", null], ["limbo", "Duas horas, uma tarde."], ["portal2", null], ["papers", "Glória a Arstotzka."], ["obra", null]] }],
    follows: "catalogo carla elisa",
  },
  bruno: {
    logs: ["elden:2026-06-18:10:completed:public:l", "hollow:2026-09-29:10:completed:public:lr", "outer:2026-10-27:10:finished:public:ls", "portal2:2026-07-08:9:finished:public", "hades:2026-08-25:8:finished:followers"],
    reviews: { outer: "O final: sentar em volta da fogueira e deixar o universo acabar. Chorei.", elden: "Platina feita. Malenia levou 61 tentativas." },
    platform: { elden: "PlayStation 5" }, statuses: "bg3:playing", lists: [], follows: "catalogo diego",
  },
  carla: {
    logs: ["disco:2026-11-14:10:finished:public:l", "witcher:2026-05-30:10:finished:public:l", "outer:2026-10-13:10:finished:followers:l", "undertale:2026-10-22:9:finished:public", "hades:2026-08-19:8:finished:private"],
    reviews: { disco: "Nunca um jogo me fez rir e doer tanto na mesma conversa.", witcher: "A Baronesa Sanguinária ainda é a melhor missão de RPG que já joguei." },
    platform: {}, statuses: "celeste:paused",
    lists: [{ key: "vergonhas", title: "Vergonhas do backlog", description: "Um dia eu jogo.", ranked: false, visibility: "private", items: [["bg3", null], ["celeste", null], ["papers", null]] }],
    follows: "ana catalogo",
  },
  diego: {
    logs: ["sotn:2026-10-18:10:finished:public:l", "ff9:2026-09-26:10:finished:public:l", "fusion:2026-11-10:9:finished:public", "sekiro:2026-07-21:9:finished:followers", "hollow:2026-09-20:9:finished:public"],
    reviews: { ff9: "Joguei no PS1 original. Vivi sempre será o coração desse jogo." }, platform: { ff9: "PlayStation", fusion: "Game Boy Advance" },
    statuses: "", lists: [], follows: "catalogo",
  },
  elisa: {
    logs: ["stardew:2026-06-11:9:finished:public:l", "outer:2026-10-21:9:finished:public", "hollow:2026-09-18:8:finished:followers"],
    reviews: { stardew: "Trezentas horas no Steam Deck, quase todas no ônibus." }, platform: { stardew: "Steam Deck" }, statuses: "", lists: [], follows: "ana",
  },
  fabio: {
    logs: ["supermetroid:2026-05-12:10:completed:public:lr", "fusion:2026-11-06:10:finished:public:l", "obra:2026-11-14:10:finished:public"],
    reviews: { supermetroid: "Any% em 52 minutos. Ainda longe do meu objetivo." }, platform: {}, statuses: "", lists: [], follows: "catalogo ana",
  },
  gabi: { logs: ["chrono:2026-08-03:9:finished:private"], reviews: {}, platform: {}, statuses: "", lists: [], follows: "" },
};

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

  // ---------------------------------------------------------------- phase 2
  const phase2Ready = (await q("SELECT to_regclass('public.club_meetings') IS NOT NULL AND to_regclass('public.game_logs') IS NOT NULL AS ready")).rows[0].ready;
  if (phase2Ready) {
    const slug = "catalogo-local";
    const clubRow = (await q("SELECT id, name FROM clubs WHERE slug=$1", [slug])).rows[0];
    const clubId = clubRow.id;
    const cycleRows = (await q("SELECT id, month, status, game_id FROM club_cycles WHERE club_id=$1", [clubId])).rows;
    const activeCycle = cycleRows.find((row) => row.status === "active") || null;
    const personName = (key) => PEOPLE[key].name;
    const withMentions = (body) => body.replace(/@\[([^\]]+)\]\((\w+)\)/g, (_, name, key) => `@[${name}](${user(key)})`);
    const mentionedIn = (body) => [...body.matchAll(/@\[[^\]]+\]\((\w+)\)/g)].map((match) => user(match[1]));
    const plain = (body) => body.replace(/@\[([^\]]+)\]\(\w+\)/g, "@$1");
    const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z").getTime();
    const daysAhead = (days, time = "22:30") => new Date(today + days * 86400000 + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60000).toISOString();
    const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
    const meetingId = (key) => sid(`meeting:${slug}:${key}`);
    const meetingLabel = (m) => {
      const cycle = m.cycle ? cycleRows.find((row) => row.month === m.cycle) : activeCycle;
      const gameKey = Object.keys(gameIds).find((key) => gameIds[key] === cycle?.game_id);
      return m.title || (gameKey ? `Encontro de ${GAMES[gameKey]}` : "Encontro do clube");
    };

    // Meetings, polls, RSVPs and conversations are written as the RPCs would leave them; the
    // notification triggers stay off so the inbox below is exactly what this file describes.
    await q("SET LOCAL session_replication_role = replica");
    for (const m of MEETINGS) {
      const id = meetingId(m.key);
      const startsAt = m.on || (m.in ? daysAhead(m.in, m.at) : null);
      const createdAt = m.on ? new Date(Date.parse(m.on) - 10 * 86400000).toISOString() : ago(m.status === "scheduled" ? 4320 : m.status === "planning" ? 720 : 1200);
      const decided = ["scheduled", "done"].includes(m.status) || (m.status === "cancelled" && startsAt);
      const cycleId = m.cycle ? cycleRows.find((row) => row.month === m.cycle)?.id || null : activeCycle?.id || null;
      const saved = await q(
        `INSERT INTO club_meetings(id, club_id, cycle_id, title, status, mode, starts_at, location_name, location_url, notes, created_by,
           decided_by, decided_at, cancelled_at, cancel_reason, completed_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
         ON CONFLICT (id) DO UPDATE SET starts_at = EXCLUDED.starts_at, updated_at = now()
           WHERE club_meetings.status = 'scheduled' AND EXCLUDED.status = 'scheduled' AND club_meetings.starts_at < now()`,
        [id, clubId, cycleId, m.title || null, m.status, m.mode, startsAt, m.place?.[0] || null, m.place?.[1] || null, m.notes || null, user(m.by),
          decided ? user(m.by) : null, decided ? new Date(Date.parse(createdAt) + 86400000).toISOString() : null,
          m.status === "cancelled" ? new Date(Date.parse(startsAt) - 86400000).toISOString() : null, m.cancel || null,
          m.status === "done" ? new Date(Date.parse(startsAt) + 3 * 3600000).toISOString() : null, createdAt],
      );
      for (const [key, kind, value, by, voters] of m.options) {
        const optionId = sid(`meeting-option:${slug}:${m.key}:${key}`);
        await q(
          `INSERT INTO club_meeting_options(id, meeting_id, club_id, kind, starts_at, location_name, location_url, proposed_by, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO UPDATE SET starts_at = EXCLUDED.starts_at
             WHERE club_meeting_options.kind = 'time' AND club_meeting_options.starts_at < now()
               AND EXISTS (SELECT 1 FROM club_meetings x WHERE x.id = club_meeting_options.meeting_id AND x.status IN ('proposed', 'planning'))`,
          [optionId, id, clubId, kind, kind === "time" ? daysAhead(value) : null, kind === "place" ? value[0] : null, kind === "place" ? value[1] : null, user(by),
            new Date(Date.parse(createdAt) + 3600000).toISOString()],
        );
        for (const who of voters.split(" "))
          await q(
            `INSERT INTO club_meeting_option_votes(id, option_id, meeting_id, club_id, user_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT DO NOTHING`,
            [sid(`meeting-vote:${optionId}:${who}`), optionId, id, clubId, user(who), new Date(Date.parse(createdAt) + 7200000).toISOString()],
          );
      }
      for (const entry of m.rsvps) {
        const [who, status, ...reason] = entry.split(":");
        await q(
          `INSERT INTO club_meeting_rsvps(id, meeting_id, club_id, user_id, status, reason, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
           ON CONFLICT DO NOTHING`,
          [sid(`meeting-rsvp:${id}:${who}`), id, clubId, user(who), status, reason.join(":") || null, new Date(Date.parse(createdAt) + 2 * 86400000).toISOString()],
        );
      }
      for (const [key, author, minutes, body, parent, reactions, flag] of m.messages) {
        const messageId = sid(`meeting-message:${id}:${key}`);
        const sentAt = ago(minutes);
        await q(
          `INSERT INTO club_messages(id, club_id, thread_kind, thread_id, parent_id, user_id, body, mentioned_user_ids, edited_at, deleted_at, created_at)
           VALUES ($1, $2, 'meeting', $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
          [messageId, clubId, id, parent ? sid(`meeting-message:${id}:${parent}`) : null, user(author), flag === "deleted" ? "" : withMentions(body),
            flag === "deleted" ? [] : mentionedIn(body), flag === "edited" ? new Date(Date.parse(sentAt) + 300000).toISOString() : null,
            flag === "deleted" ? new Date(Date.parse(sentAt) + 600000).toISOString() : null, sentAt],
        );
        for (const reaction of reactions ? reactions.split(" ") : []) {
          const [who, emoji] = reaction.split(":");
          await q(
            `INSERT INTO club_message_reactions(id, message_id, club_id, user_id, emoji, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
            [sid(`meeting-reaction:${messageId}:${who}:${emoji}`), messageId, clubId, user(who), emoji, new Date(Date.parse(sentAt) + 60000).toISOString()],
          );
        }
      }
      // The reminder schedule the triggers would have produced (also after a refreshed date).
      if (m.status === "scheduled") {
        if (saved.rowCount) await q("DELETE FROM meeting_reminders WHERE meeting_id=$1", [id]);
        await q("SELECT refresh_meeting_reminders($1)", [id]);
      }
    }

    // Inbox: a fixed set per person, some already read.
    const messageOf = (ref) => {
      const [meetingKey, messageKey] = ref.split(":");
      const m = MEETINGS.find((item) => item.key === meetingKey);
      return { m, message: m.messages.find((item) => item[0] === messageKey), id: sid(`meeting-message:${meetingId(meetingKey)}:${messageKey}`) };
    };
    for (const [key, recipient, kind, actor, hours, read, ref] of NOTIFICATIONS) {
      const base = { club_name: clubRow.name, club_slug: slug, actor_name: actor ? personName(actor) : null };
      let payload = base;
      let href = `/c/${slug}`;
      if (kind.startsWith("meeting_")) {
        const m = MEETINGS.find((item) => item.key === ref);
        const row = (await q("SELECT status, starts_at, mode, location_name FROM club_meetings WHERE id=$1", [meetingId(ref)])).rows[0];
        payload = { ...base, meeting_id: meetingId(ref), title: meetingLabel(m), ...row,
          ...(kind === "meeting_rsvp_reminder" ? { reminder: "rsvp_7d" } : {}), ...(kind === "meeting_cancelled" ? { reason: m.cancel || null } : {}) };
        href = `/c/${slug}/encontros/${meetingId(ref)}`;
      } else if (kind.startsWith("message_")) {
        const { m, message, id } = messageOf(ref);
        payload = { ...base, thread_kind: "meeting", thread_id: meetingId(m.key), meeting_id: meetingId(m.key), message_id: id,
          parent_id: message[4] ? sid(`meeting-message:${meetingId(m.key)}:${message[4]}`) : null, preview: plain(message[3]).slice(0, 140), title: meetingLabel(m) };
        href = `/c/${slug}/encontros/${meetingId(m.key)}`;
      } else if (kind === "invite_accepted") {
        payload = { ...base, invite_id: sid(`invite:${slug}:code`) };
        href = `/c/${slug}/membros`;
      } else if (kind === "cycle_started" && activeCycle) {
        const gameKey = Object.keys(gameIds).find((item) => gameIds[item] === activeCycle.game_id);
        payload = { ...base, cycle_id: activeCycle.id, month: activeCycle.month, game_id: activeCycle.game_id, game_title: gameKey ? GAMES[gameKey] : null };
        href = `/c/${slug}/jogo-do-mes`;
      }
      const createdAt = ago(hours * 60);
      await q(
        `INSERT INTO user_notifications(id, user_id, club_id, kind, actor_id, payload, href, dedupe_key, read_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
        [sid(`notification:${key}`), user(recipient), clubId, kind, actor ? user(actor) : null, payload, href, `seed:${key}`,
          read ? new Date(Date.parse(createdAt) + 3600000).toISOString() : null, createdAt],
      );
    }
    await q("SET LOCAL session_replication_role = origin");

    // Invites: link + short code, a link that never expires, and inactive ones for the admin list.
    const inviteLines = [];
    for (const [key, creator, code, expires, maxUses, uses, state] of INVITES) {
      const token = createHash("sha256").update(`clube-review-invite:${slug}:${key}`).digest("base64url");
      await q(
        `INSERT INTO club_invites(id, club_id, token_hash, code_hash, invited_by, expires_at, max_uses, uses, revoked_at, created_at)
         VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::text IS NULL THEN NULL ELSE now() + $6::interval END, $7, $8,
                 CASE WHEN $9 = 'revoked' THEN now() - interval '1 day' END, now() - interval '3 days')
         ON CONFLICT (id) DO UPDATE SET expires_at = greatest(club_invites.expires_at, EXCLUDED.expires_at)
           WHERE $9 = 'active' AND club_invites.expires_at IS NOT NULL`,
        [sid(`invite:${slug}:${key}`), clubId, createHash("sha256").update(token).digest("hex"), code ? createHash("sha256").update(code).digest("hex") : null,
          user(creator), expires, maxUses, uses, state],
      );
      if (state === "active")
        inviteLines.push(`${slug}: invite by ${creator}${code ? ` · code ${code.slice(0, 4)}-${code.slice(4)}` : ""} · ${expires ? `expires in ${expires}` : "never expires"}` +
          ` · ${maxUses ?? "unlimited"} uses → http://127.0.0.1:43122/convite/${token}`);
    }
    summary.push(...inviteLines);

    // Diary: logs (which also set the game's status), extra statuses, ordered favorites, lists, follows.
    let logs = 0;
    for (const [key, diary] of Object.entries(DIARY)) {
      for (const entry of diary.logs) {
        const [g, date, rating, status, visibility, flags = ""] = entry.split(":");
        const inserted = await q(
          `INSERT INTO game_logs(id, user_id, game_id, played_on, status_after, rating, liked, review, spoiler, platform, replay, visibility, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) ON CONFLICT (id) DO NOTHING`,
          [sid(`log:${key}:${g}:${date}`), user(key), game(g), date, status === "-" ? null : status, rating === "-" ? null : Number(rating), flags.includes("l"),
            diary.reviews[g] || null, flags.includes("s"), diary.platform[g] || null, flags.includes("r"), visibility, `${date}T21:00:00Z`],
        );
        logs += inserted.rowCount;
      }
      for (const entry of diary.statuses ? diary.statuses.split(" ") : []) {
        const [g, status] = entry.split(":");
        await q("INSERT INTO game_statuses(user_id, game_id, status) VALUES ($1, $2, $3) ON CONFLICT (user_id, game_id) DO NOTHING", [user(key), game(g), status]);
      }
      // The first favorites (oldest first) become the profile's ordered highlights, once.
      await q(
        `UPDATE favorite_games f SET position = t.n
         FROM (SELECT id, row_number() OVER (ORDER BY created_at, id) AS n FROM favorite_games WHERE user_id = $1) t
         WHERE f.id = t.id AND t.n <= 4 AND NOT EXISTS (SELECT 1 FROM favorite_games x WHERE x.user_id = $1 AND x.position IS NOT NULL)`,
        [user(key)],
      );
      for (const [index, list] of diary.lists.entries()) {
        const listId = sid(`list:${key}:${list.key}`);
        const created = await q(
          `INSERT INTO game_lists(id, owner_id, title, description, ranked, visibility, created_at) VALUES ($1, $2, $3, $4, $5, $6, now() - make_interval(days => $7))
           ON CONFLICT (id) DO NOTHING`,
          [listId, user(key), list.title, list.description, list.ranked, list.visibility, 9 - index * 4],
        );
        if (!created.rowCount) continue;
        for (const [position, [g, note]] of list.items.entries())
          await q("INSERT INTO game_list_items(list_id, game_id, position, note) VALUES ($1, $2, $3, $4) ON CONFLICT (list_id, game_id) DO NOTHING", [listId, game(g), position + 1, note]);
      }
      for (const [index, followed] of (diary.follows ? diary.follows.split(" ") : []).entries())
        await q(
          "INSERT INTO user_follows(follower_id, followee_id, created_at) VALUES ($1, $2, now() - make_interval(days => $3)) ON CONFLICT DO NOTHING",
          [user(key), user(followed), 20 - index * 3],
        );
    }
    summary.push(`${slug}: ${MEETINGS.length} meetings (scheduled, planning, proposal, done, cancelled) with polls, RSVPs and conversations; ${NOTIFICATIONS.length} notifications`);
    summary.push(`diary: ${logs} new logs, lists and follows for ${Object.keys(DIARY).length} people`);
  }
  // GOTY 2026 belongs to the legacy club (docs/goty.md). Ana (admin), Bruno and Carla join it so the
  // Bolão and Seu GOTY can be reviewed; the other accounts stay outside and must not see it.
  const LEGACY_CLUB = "00000000-0000-4000-8000-000000000001";
  if ((await q("SELECT 1 FROM goty_events WHERE edition_year = 2026 AND club_id = $1", [LEGACY_CLUB]).catch(() => ({ rowCount: 0 }))).rowCount) {
    for (const [key, role] of [["ana", "admin"], ["bruno", "member"], ["carla", "member"]])
      await q(
        "INSERT INTO club_memberships(club_id, user_id, role, status) VALUES ($1, $2, $3, 'active') ON CONFLICT (club_id, user_id) DO NOTHING",
        [LEGACY_CLUB, user(key), role],
      );
    const guesses = {
      bruno: ["game-of-the-year:grand-theft-auto-vi", "best-game-direction:grand-theft-auto-vi", "best-narrative:control-resonant", "best-art-direction:phantom-blade-zero"],
      carla: ["game-of-the-year:control-resonant", "best-narrative:the-blood-of-dawnwalker", "best-score-and-music:mixtape"],
    };
    for (const [key, list] of Object.entries(guesses))
      for (const id of list)
        await q(
          `INSERT INTO goty_bolao_votes(edition_year, user_id, category_id, nominee_id) VALUES (2026, $1, $2, $3)
           ON CONFLICT (edition_year, user_id, category_id) DO NOTHING`,
          [user(key), `tga2026:${id.split(":")[0]}`, `tga2026:${id}`],
        );
    await q("INSERT INTO goty_bolao_submissions(edition_year, user_id, confirmed_at) VALUES (2026, $1, now()) ON CONFLICT DO NOTHING", [user("bruno")]);
    const picks = {
      bruno: [["meu-goty", "Grand Theft Auto VI"], ["melhor-trilha-sonora", "Mixtape"], ["maior-surpresa", "Control Resonant"]],
      carla: [["meu-goty", "Control Resonant"], ["melhor-narrativa", "The Blood of Dawnwalker"]],
    };
    for (const [key, list] of Object.entries(picks))
      for (const [category, title] of list)
        await q(
          `INSERT INTO goty_personal_picks(edition_year, user_id, category_id, game_title, game_release_year) VALUES (2026, $1, $2, $3, 2026)
           ON CONFLICT (edition_year, user_id, category_id) DO NOTHING`,
          [user(key), `personal2026:${category}`, title],
        );
    summary.push("goty 2026: legacy club with ana (admin), bruno and carla; guesses and Seu GOTY picks");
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
