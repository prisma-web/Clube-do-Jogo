import { BRAND_SLOT_COLORS } from "@clube-do-jogo/domain";

const [violet, teal, coral, amber] = BRAND_SLOT_COLORS;

const cover = (from: string, to: string) => `linear-gradient(160deg, ${from}, ${to})`;

export const covers = {
  ow: cover("#1d3b5c", "#f0a35a"),
  ce: cover("#5b3fa0", "#f07aa0"),
  de: cover("#c9b37a", "#4b2f2a"),
  ha: cover("#7a1020", "#f05a28"),
  sv: cover("#4fa34b", "#f6d36b"),
  hk: cover("#1b2233", "#9fb3c8"),
  ba: cover("#c0392b", "#2a5bd7"),
  tu: cover("#1f6f6a", "#f3c76a"),
  in: cover("#3a2a1a", "#a3402c"),
  aw: cover("#0d1b2a", "#59c3c3"),
  hf: cover("#f2c14e", "#e84a5f"),
} as const;

type Cover = keyof typeof covers;

export const speakers = {
  V: violet,
  P: "#e47bd6",
  B: "#4fb3ff",
  T: teal,
  G: "#78cc5a",
  C: coral,
  A: amber,
  Y: "#cde14b",
} as const;

type Speaker = keyof typeof speakers;
type Line = readonly [Speaker, string];

const talkLines: readonly (readonly Line[])[] = [
  [["V", "esse final, gente…"], ["P", "né?! chorei"], ["T", "achei o final fraco"], ["C", "sábado a gente discute"], ["A", "levo a pipoca"]],
  [["A", "ainda tô no comecinho"], ["Y", "eu também, sem pressa"], ["C", "joga no seu tempo"], ["V", "tô jogando no ônibus"]],
  [["T", "voto no de plataforma"], ["G", "apoio!"], ["C", "quero um de história"], ["V", "empatou, sorteia"], ["A", "sempre isso kkkk"]],
  [["V", "call quinta, 21h?"], ["B", "fechado"], ["A", "chego mais tarde"], ["P", "já abro o Discord"]],
  [["T", "todo mundo passou da ponte?"], ["G", "passei! que parte linda"], ["C", "eu travei ali kkk"], ["V", "dica: olha pra cima"]],
  [["C", "que trilha sonora, hein"], ["A", "ouço até no trabalho"], ["V", "o começo é lento, né?"], ["T", "depois engata, confia"]],
  [["C", "zerei ontem!"], ["C", "No encontro eu falo mais"], ["A", "ah, não!! kkkk"], ["V", "agora vou correr"]],
  [["A", "que saudade desse povo"], ["Y", "bora marcar logo"], ["C", "casa da Bia?"], ["V", "levo o controle extra"]],
  [["B", "mudei, mas não saio"], ["V", "a call é pra isso"], ["A", "entro de madrugada"], ["G", "kkkk guerreiro"]],
  [["Y", "esse puzzle me quebrou"], ["G", "o do relógio?"], ["C", "fiquei 2h nele"], ["V", "vale cada minuto"]],
  [["A", "posso chamar a Ju?"], ["C", "claro, chama!"], ["P", "ela já sugeriu um jogo"], ["T", "gostei dela"]],
  [["V", "dei 9, sem dó"], ["C", "dei 6, me julguem"], ["A", "sábado você explica"], ["Y", "eu levo o bolo"]],
  [["C", "sem tempo esse mês"], ["A", "vem na call igual"], ["V", "sem jogar também vale"], ["G", "te conto o que perdeu"]],
  [["T", "achei um segredo no mapa"], ["C", "NÃO CONTA"], ["A", "conta só pra mim"], ["T", "guardo pra depois"]],
];

export interface TalkLine {
  text: string;
  color: string;
}

export const talks: readonly (readonly TalkLine[])[] = talkLines.map((talk) => talk.map(([who, text]) => ({ text, color: speakers[who] })));

export const chat = [
  { kind: "message", name: "Léo", text: "bora jogar alguma coisa juntos?", color: "#7a5cff", mine: true },
  { kind: "message", name: "Bia", text: "bora!!", color: "#c2410c", mine: false },
  { kind: "message", name: "Caio", text: "qual?", color: "#0f766e", mine: false },
  { kind: "gap", text: "3 semanas depois" },
  { kind: "message", name: "Léo", text: "alguém chegou a começar aquele lá?", color: "#7a5cff", mine: true },
  { kind: "message", name: "Bia", text: "esqueci kkkk", color: "#c2410c", mine: false },
] as const;

export const picks = [
  { title: "Outer Wilds", by: "Bia", cover: covers.ow },
  { title: "Celeste", by: "Caio", cover: covers.ce },
  { title: "Disco Elysium", by: "Léo", cover: covers.de },
] as const;

export const progress = [
  { name: "Bia", share: "80%", color: violet },
  { name: "Léo", share: "45%", color: teal },
  { name: "Caio", share: "20%", color: coral },
  { name: "Ana", share: "0%", color: amber },
] as const;

const people = { Bia: violet, Caio: teal, Léo: coral, Ana: amber } as const;
type Person = keyof typeof people;

export interface TrackBubble {
  name: Person;
  text: string;
  color: string;
  dark: boolean;
}

const track = (rows: readonly (readonly [Person, string])[], offset: number): TrackBubble[] =>
  rows.map(([name, text], index) => ({ name, text, color: people[name], dark: (index + offset) % 2 === 0 }));

export const trackA = track(
  [["Bia", "tô no capítulo 3"], ["Caio", "sábado lá em casa?"], ["Ana", "que trilha sonora, gente"], ["Léo", "atrasei, mas tô indo"], ["Bia", "alguém já zerou?"], ["Caio", "call às 21h?"]],
  0,
);

export const trackB = track(
  [["Léo", "esse final..."], ["Ana", "mês que vem é minha vez de sugerir"], ["Caio", "voto no Hades de novo"], ["Bia", "levo a pipoca"], ["Ana", "achei o segredo do mapa"], ["Léo", "tô com saudade de vocês"]],
  1,
);

const shelfGames: readonly (readonly [Cover, string])[] = [
  ["ow", "Outer Wilds"],
  ["ce", "Celeste"],
  ["ha", "Hades"],
  ["de", "Disco Elysium"],
  ["sv", "Stardew Valley"],
  ["hk", "Hollow Knight"],
  ["ba", "Balatro"],
  ["tu", "Tunic"],
  ["in", "Inscryption"],
  ["aw", "Animal Well"],
  ["hf", "Hi-Fi Rush"],
];

export const shelf = shelfGames.map(([key, title], index) => ({ title, cover: covers[key], winner: index === 0 }));

export const band = (["ow", "hk", "ce", "sv", "tu"] as const).map((key, index) => ({ cover: covers[key], left: `${-8 + index * 26.1}%` }));

export const favorites = ([["ow", "Outer Wilds"], ["hk", "Hollow Knight"], ["ce", "Celeste"], ["sv", "Stardew Valley"]] as const).map(([key, title]) => ({
  title,
  cover: covers[key],
}));

export const diary = [
  { title: "Outer Wilds", status: "Jogando", stars: "", cover: covers.ow },
  { title: "Balatro", status: "Finalizado", stars: "★★★★½", cover: covers.ba },
  { title: "Hades", status: "100%", stars: "★★★★★", cover: covers.ha },
] as const;

export const profileStats = [
  ["142", "jogos"],
  ["38", "resenhas"],
  ["6", "listas"],
  ["24", "seguidores"],
] as const;

export const yearStats = [
  ["11", "jogos do mês", amber],
  ["9", "encontros", teal],
  ["214", "horas jogadas", coral],
] as const;

export const INVITE_MESSAGE =
  "Gente, bora fazer um clube do jogo? A gente vota um jogo por mês, cada um joga no seu tempo e depois a gente se encontra pra falar dele.";

export function faq(appAnswer: string) {
  return [
    { id: "preco", question: "Quanto custa?", answer: "Nada. Pago será só o opcional: temas e recursos caros de manter, como clubes muito grandes." },
    {
      id: "atraso",
      question: "E se alguém não conseguir jogar a tempo?",
      answer: "Tudo bem. Diferente de uma mesa de RPG, nada trava se alguém faltar: quem atrasou alcança depois e ainda participa da conversa.",
    },
    {
      id: "encontro",
      question: "O encontro precisa ser presencial?",
      answer: "Não. Pode ser na casa de alguém, num bar ou numa call no Discord. O clube marca a data e lembra todo mundo.",
    },
    { id: "app", question: "Preciso baixar o app?", answer: appAnswer },
    { id: "varios-clubes", question: "Dá para participar de mais de um clube?", answer: "Sim. Uma conta serve para vários clubes, e o seu diário é um só." },
    { id: "privacidade", question: "Quem vê o que acontece no clube?", answer: "Só os membros. O que fica público é o que você escolher mostrar no perfil." },
  ];
}
