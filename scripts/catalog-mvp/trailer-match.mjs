// Does a YouTube title present THIS game (not a sequel, remake, DLC or fan video)?
// Pure text policy shared by the collector, the review applier and the bulk passes.
// It prefers a missing trailer over a wrong one: the game's name must appear as a whole,
// and what follows it must be a known "presentation" word, never an unknown subtitle.
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16 };
// "Episode Two" and "Episode 2" are the same title. Applied to both sides, so "Two Worlds" still equals itself.
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ABBREVIATIONS = [
  [/\bgta\b/g, "grand theft auto"], [/\baoe\b/g, "age of empires"], [/\bcod\b/g, "call of duty"],
  [/\bnfs\b/g, "need for speed"], [/\bmgs\b/g, "metal gear solid"], [/\bt?loz\b/g, "the legend of zelda"],
  [/\bsmb\b/g, "super mario bros"],
];
const SEPARATOR = "¦";
/** Lowercase tokens; multi-letter roman numerals become digits; "s.t.a.l.k.e.r" collapses. */
export function titleTokens(text) {
  let s = String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\b((?:[a-z]\.){2,}[a-z]?)(?=\W|$)/g, (m) => m.replaceAll(".", ""))
    .replace(/\s&\s/g, " and ")
    .replace(/\s-+\s|\s[–—]\s|[|–—:•·()\[\]"“”«»]|\/(?=\S)/g, ` ${SEPARATOR} `)
    .replace(new RegExp(`[^a-z0-9${SEPARATOR}]+`, "g"), " ");
  for (const [pattern, expansion] of ABBREVIATIONS) s = s.replace(pattern, expansion);
  const tokens = [];
  let separated = true;
  for (const word of s.trim().split(/\s+/)) {
    if (!word) continue;
    if (word === SEPARATOR) { separated = true; continue; }
    tokens.push({ word: String(ROMAN[word] || NUMBER_WORDS[word] || word), separated });
    separated = false;
  }
  return tokens;
}
const words = (text) => titleTokens(text).map((t) => t.word);

const REJECT = new RegExp("\\b(?:" + [
  "soundtrack", "ost", "documentary", "behind the scenes", "making of", "review", "reaction", "reacts?", "walkthrough",
  "unboxing", "music video", "expansion", "dlc", "update", "skins", "cosmetics?", "battle pass", "passe de batalha",
  "honest", "parody", "fan ?made", "fan trailer", "fan film", "tribute", "remix", "speedrun", "longplay", "let s play",
  "lets play", "playthrough", "gameplay walkthrough", "episode", "episodio", "part \\d+", "guide", "guia", "tutorial",
  "tips", "how to", "comparison", "evolution of", "history of", "ranking", "top \\d+", "rant", "angezockt", "mod",
  "mods", "randomizer", "rom hack", "hack", "glitch(?:es)?", "cheats?", "ending", "all bosses", "boss fight",
  "full game", "no commentary", "livestream", "live stream", "podcast", "analysis", "explained", "retrospective",
  "season \\d+", "temporada \\d+", "patch", "anniversary", "collector s edition",
].join("|") + ")\\b");
// Words that may directly follow the game's name in a trailer title.
const AFTER_NAME = new Set(("official launch release reveal debut announcement announce announcing gameplay story cinematic cinema " +
  "teaser trailer trailers overview final new first world premiere e3 gamescom tgs pgw pax state nintendo playstation xbox pc steam switch " +
  "wii wiiu 3ds ds gba gbc gb nes snes n64 gamecube ps1 psx ps2 ps3 ps4 ps5 psp vita dreamcast saturn genesis arcade ios android mobile " +
  "hd 4k 60fps uk us na eu jp japan japanese english game video commercial tv promo beta extended full intro opening accolades " +
  "available out now coming date for tokyo lancamento anuncio oficial global jpn usa from by ad ads cm").split(" "));
// Words that may precede the name when no separator does.
const BEFORE_NAME = new Set(("official the first launch release reveal debut announcement gameplay story cinematic teaser trailer " +
  "e3 gamescom tgs world premiere nintendo playstation xbox pc steam switch wii 3ds ds gba gbc nes snes n64 ps1 psx ps2 ps3 ps4 ps5 psp " +
  "vita dreamcast saturn genesis arcade hd 4k classic original retro game video commercial tv promo for of ea sega capcom ubisoft").split(" "));
const PRESENTATION = /^(?:trailers?|teaser|reveal|announcement|announce|commercial|promo|showcase|ad|cm)$/;
const YEAR = /^(?:19|20)\d\d$/;
const EDITION = /^(?:\d{1,3}|remake|remastered|remaster|definitive|redux|reloaded|deluxe|ultimate|complete|goty|collection|trilogy)$/;

function presentation(text, official) {
  if (/\b(?:launch|lancamento)\b/.test(text) && /\b(?:trailer|video)\b/.test(text)) return 100;
  if (/\btrailers?\b/.test(text)) return 80;
  if (/\b(?:reveal|announcement|announce|announcing|gameplay showcase|anuncio|teaser|world premiere)\b/.test(text)) return 50;
  if (/\b(?:commercial|tv spot|promo|ad|advert|cm)\b/.test(text)) return 45;
  // A verified product page lists its own launch video under titles such as "Available Now".
  if (official && /\b(?:available now|out now|launch|release date)\b/.test(text)) return 60;
  return 0;
}

/** "Uncharted 2: Among Thieves" → "Uncharted 2": the numbered short form reviewers' picks often use. */
function shortName(name) {
  const head = String(name).split(/:|\s[-\u2013\u2014]\s/)[0];
  const tokens = words(head);
  // Only a numbered head names one game; "The Legend of Zelda" names a whole series.
  return head !== name && tokens.length >= 2 && tokens.some((word) => /^\d+$/.test(word)) ? head : null;
}

/**
 * Score > 0 when `videoTitle` presents the game. `names` are the title and aliases.
 * `year`, when the catalog title carries one ("God of War (2018)"), may follow the name.
 * `reviewed`: a reviewer (person or model) already judged the identity of this exact video,
 * so a named trailer ("Game – Rise, Tarnished | Launch Trailer") and the numbered short
 * name are accepted too. Fan videos, sequels and other editions stay rejected.
 */
export function trailerMatch(videoTitle, names, { year, releaseYear, official = false, reviewed = false } = {}) {
  if (reviewed) {
    const strict = match(videoTitle, names, { year, releaseYear, official: true });
    if (strict) return strict;
    const short = names.map(shortName).filter(Boolean);
    return Math.min(45, Math.max(
      match(videoTitle, names, { year, releaseYear, official: true, named: true }),
      short.length ? match(videoTitle, short, { year, releaseYear, official: true }) : 0));
  }
  return match(videoTitle, names, { year, releaseYear, official });
}
function match(videoTitle, names, { year, releaseYear, official = false, named = false } = {}) {
  // A year next to the name must be the game's own ("FIFA 2005" is not "FIFA").
  const ownYear = (word, separated) => YEAR.test(word) &&
    (releaseYear ? Math.abs(Number(word) - releaseYear) <= 1 : separated);
  const tokens = titleTokens(videoTitle), text = tokens.map((t) => t.word).join(" ");
  if (!tokens.length) return 0;
  const type = presentation(text, official);
  if (!type) return 0;
  const longest = Math.max(...names.map((name) => words(name).length), 0);
  let best = 0;
  for (const name of names) {
    const full = words(name);
    // One-word aliases of a longer title ("Halo") identify a series, not this game.
    if (!full.length || (full.length === 1 && longest > 2 && name !== names[0])) continue;
    // Uploaders often drop a leading article: "Legend of Zelda Ocarina of Time Trailer".
    for (const expected of full[0] === "the" && full.length > 2 ? [full, full.slice(1)] : [full]) {
      for (let at = 0; at + expected.length <= tokens.length; at++) {
        if (!expected.every((word, i) => tokens[at + i].word === word)) continue;
        const before = tokens.slice(0, at), after = tokens.slice(at + expected.length);
        // The name itself may contain a rejected word ("NES Remix", "The Last of Us Part II").
        if (REJECT.test([...before, { word: SEPARATOR }, ...after].map((t) => t.word).join(" "))) continue;
        // Only the words since the last separator belong to the name's own segment.
        const lead = before.slice(before.findLastIndex((t) => t.separated));
        // "Marvel's Wolverine", "Sid Meier's Civilization VII".
        const possessive = lead.length >= 2 && lead.length <= 3 && lead.at(-1).word === "s";
        if (before.length && !tokens[at].separated && !possessive &&
            !lead.every((t) => BEFORE_NAME.has(t.word) || YEAR.test(t.word))) continue;
        let rest = after;
        // "Game 2018 trailer" for "Game (2018)"; "Diablo 1 trailer" for the first "Diablo".
        if (year && rest[0]?.word === String(year)) rest = rest.slice(1);
        else if (["1", "i"].includes(rest[0]?.word) && !/\d/.test(expected.join(" ")) &&
          (!rest[0].separated || !rest[1] || rest[1].separated)) rest = rest.slice(1); // "Fallout - 1 (1997) Game Trailer"
        if (!rest.length) { best = Math.max(best, type); continue; }
        if (EDITION.test(rest[0].word)) continue;
        if (YEAR.test(rest[0].word) && !ownYear(rest[0].word, rest[0].separated)) continue;
        const next = rest[0].word === "the" && rest[1] ? rest[1].word : rest[0].word;
        if (AFTER_NAME.has(next) || YEAR.test(next)) { best = Math.max(best, type); continue; }
        // "Game - Reclaim Your Throne Trailer": a named trailer. An unknown phrase that is not
        // itself called a trailer ("Game: Legacy of Atlantis | Release Date Trailer") is a subtitle.
        if (rest[0].separated) {
          const end = rest.findIndex((t, i) => i > 0 && t.separated);
          const segment = rest.slice(0, end < 0 ? rest.length : end);
          if (named || segment.some((t) => PRESENTATION.test(t.word))) best = Math.max(best, Math.min(type, 50));
        }
      }
    }
  }
  return best;
}

/**
 * A reviewed pick whose title names the game but not the kind of video ("Discover Pokémon
 * in the Real World with Pokémon GO!"). Only the caller knows whether the channel is the
 * publisher's; this checks the name, the edition and the rejected kinds.
 */
export function mentionsGame(videoTitle, names) {
  const tokens = titleTokens(videoTitle);
  return names.some((name) => {
    const expected = words(name);
    if (expected.length < 2) return false;
    for (let at = 0; at + expected.length <= tokens.length; at++) {
      if (!expected.every((word, i) => tokens[at + i].word === word)) continue;
      const others = [...tokens.slice(0, at), { word: SEPARATOR }, ...tokens.slice(at + expected.length)];
      const next = tokens[at + expected.length];
      if (!REJECT.test(others.map((t) => t.word).join(" ")) && !(next && EDITION.test(next.word))) return true;
    }
    return false;
  });
}
