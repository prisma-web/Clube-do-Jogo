import type { ClubComment, ClubCycle, Game, GameProgress, Profile, ProgressStatus, RankingFormula, RankingItem } from './types';
import { choiceParticipants, compareRankingItems, countChoices, legacyPlaytimePoints, rankingScore } from './ranking';
import { monthKey, shiftMonth } from './dates';

export const demoProfiles: Profile[] = [
  { id: 'demo-user', name: 'Artur Lima', email: 'artur@clubedojogo.com', avatar_url: 'https://i.pravatar.cc/160?img=12', bio: 'RPGs, indies e histórias que ficam na cabeça.' },
  { id: 'bia', name: 'Marina Costa', avatar_url: 'https://i.pravatar.cc/160?img=47', bio: 'Sempre atrás do próximo indie favorito.' },
  { id: 'caio', name: 'Caio Nunes', avatar_url: 'https://i.pravatar.cc/160?img=11', bio: 'Metroidvanias e jogos difíceis.' },
  { id: 'luiza', name: 'Luiza Alves', avatar_url: 'https://i.pravatar.cc/160?img=32', bio: 'Narrativas e mundos abertos.' },
  { id: 'leo', name: 'Léo Rocha', avatar_url: 'https://i.pravatar.cc/160?img=15', bio: 'Só mais uma partida.' },
];

export const demoGames: Game[] = [
  {
    id: 'hades', igdb_id: 113112, title: 'Hades', duration_hours: 22, average_rating: 93, release_year: 2020,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co39vc.jpg',
    description: 'Desafie o deus dos mortos enquanto batalha para sair do submundo neste roguelike de ação dos criadores de Bastion e Transistor.',
    screenshot_urls: [
      'https://images.ctfassets.net/5owu3y35gz1g/5LpElH2nmE7iS4v593VJvo/55f74bd209f45dc179c5279926cb2ea5/hades_09-dec-2019_05.jpg?q=90&w=1400',
      'https://images.ctfassets.net/5owu3y35gz1g/7ovABouyHlisllvi4AQzFx/3ffed5743fd8321198bc4e0d1058b56d/hades_09-dec-2019_02.jpg?q=90&w=1400',
      'https://images.ctfassets.net/5owu3y35gz1g/1StZVnaATlNYl4oaNNftOb/2853b2a421cfb09ab3b654f5d0b1c3ea/hades_09-dec-2019_03.jpg?q=90&w=1400',
      'https://images.ctfassets.net/5owu3y35gz1g/4dfH21dAS69Kg8OQyGZAXB/7be3e45d3bcc84c193837bd84d2923c3/Hades_Aug19_01.png?q=90&w=1400',
      'https://images.ctfassets.net/5owu3y35gz1g/jce84av2Stq3zFI4KGSlB/7e016dd8d9956468e2a681edbe5bb0ac/Hades_Aug2019_01.png?q=90&w=1400',
      'https://images.ctfassets.net/5owu3y35gz1g/1NCys84aPIPSU43tNTKBDx/40be68e3a3ff0678992eb25fcac14e81/Hades_Aug19_04.png?q=90&w=1400',
    ],
    trailer_url: 'https://www.youtube.com/watch?v=91t0ha9x0AE',
    genres: ['Hack and slash', 'Roguelike'],
    platforms: ['Nintendo Switch', 'PC (Microsoft Windows)', 'PlayStation 5', 'Xbox Series X|S'],
    platform_ids: [130, 6, 167, 169],
  },
  {
    id: 'hollow-knight', igdb_id: 14593, title: 'Hollow Knight', duration_hours: 27, average_rating: 91, release_year: 2017,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co93cr.jpg',
    description: 'Explore cavernas sinuosas, cidades antigas e ermos mortais em um reino vasto e interligado, cheio de criaturas e segredos.',
    screenshot_urls: ['https://images.igdb.com/igdb/image/upload/t_screenshot_big/sc6y2k.jpg'],
    trailer_url: 'https://www.youtube.com/watch?v=UAO2urG23S4',
  },
  {
    id: 'cocoon', igdb_id: 204627, title: 'Cocoon', duration_hours: 5, average_rating: 88, release_year: 2023,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co4v2z.jpg', description: 'Uma aventura de quebra-cabeças sobre mundos dentro de mundos, criada pelo designer de Limbo e Inside.',
    screenshot_urls: [], trailer_url: 'https://www.youtube.com/watch?v=ybLUe8aYV6A',
  },
  {
    id: 'outer-wilds', igdb_id: 11737, title: 'Outer Wilds', duration_hours: 17, average_rating: 92, release_year: 2019,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co65ac.jpg', description: 'Um mistério de mundo aberto sobre um sistema solar preso em um loop temporal infinito.',
    screenshot_urls: [], trailer_url: 'https://www.youtube.com/watch?v=d6LGnVCL1_A',
    genres: ['Adventure', 'Puzzle'],
    platforms: ['Nintendo Switch', 'PC (Microsoft Windows)', 'PlayStation 4', 'Xbox One'],
    platform_ids: [130, 6, 48, 49],
  },
  {
    id: 'celeste', igdb_id: 26226, title: 'Celeste', duration_hours: 8, average_rating: 91, release_year: 2018,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3byy.jpg', description: 'Ajude Madeline a enfrentar seus demônios interiores em sua jornada até o topo da Montanha Celeste.',
    screenshot_urls: [], trailer_url: 'https://www.youtube.com/watch?v=70d9irlxiB4',
  },
  {
    id: 'inscryption', igdb_id: 139090, title: 'Inscryption', duration_hours: 12, average_rating: 87, release_year: 2021,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co401c.jpg', description: 'Uma odisseia sombria baseada em cartas que mistura roguelike, puzzles e terror psicológico.',
    screenshot_urls: [], trailer_url: 'https://www.youtube.com/watch?v=RN5GSIWIN1k',
  },
  {
    id: 'tunic', igdb_id: 23733, title: 'Tunic', duration_hours: 13, average_rating: 85, release_year: 2022,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/td1t8kb33gyo8mvhl2pc.jpg', description: 'Explore uma terra repleta de lendas perdidas, poderes ancestrais e monstros ferozes.',
    screenshot_urls: [], trailer_url: null,
  },
  {
    id: 'dredge', igdb_id: 164867, title: 'Dredge', duration_hours: 10, average_rating: 82, release_year: 2023,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co9kyk.jpg', description: 'Pesque em um arquipélago remoto e descubra por que algumas coisas deveriam permanecer esquecidas.',
    screenshot_urls: [], trailer_url: null,
  },
  {
    id: 'sea-of-stars', igdb_id: 131890, title: 'Sea of Stars', duration_hours: 28, average_rating: 86, release_year: 2023,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co215b.jpg', description: 'Um RPG por turnos inspirado nos clássicos, com exploração, combate e uma história cheia de coração.',
    screenshot_urls: [], trailer_url: null,
  },
  {
    id: 'animal-well', igdb_id: 191435, title: 'Animal Well', duration_hours: 7, average_rating: 88, release_year: 2024,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co4hdh.jpg', description: 'Explore um labirinto surreal e denso em segredos, iluminando velas e resolvendo mistérios.',
    screenshot_urls: [], trailer_url: null,
  },
  {
    id: 'balatro', igdb_id: 251833, title: 'Balatro', duration_hours: 14, average_rating: 90, release_year: 2024,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co9f4g.jpg', description: 'Um construtor de baralho hipnótico inspirado em pôquer, cheio de combos e possibilidades.',
    screenshot_urls: [], trailer_url: null,
  },
  {
    id: 'gris', igdb_id: 22917, title: 'GRIS', duration_hours: 4, average_rating: 84, release_year: 2018,
    image_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co1qv5.jpg', description: 'Uma experiência serena e evocativa sobre esperança, perda e um mundo que recupera suas cores.',
    screenshot_urls: [], trailer_url: null,
  },
];

export function demoRanking(formula: RankingFormula = 'preference'): RankingItem[] {
  return demoGames.slice(1).map((game, index) => {
    const voterCount = Math.max(1, 5 - Math.floor(index / 3));
    const voters = index % 2 === 0 ? demoProfiles.slice(0, voterCount) : demoProfiles.slice(1, voterCount + 1);
    const wouldNotPlay = index % 3 === 1 ? demoProfiles.slice(-Math.min(2, 1 + index % 2)) : [];
    const wouldPlay = voters.filter(person => !wouldNotPlay.some(other => other.id === person.id));
    const neutral = index % 4 === 2 ? demoProfiles.slice(-1).filter(person => !voters.some(other => other.id === person.id) && !wouldNotPlay.some(other => other.id === person.id)) : [];
    const completedBy = demoProfiles.slice(index % 3, index % 3 + (index % 2));
    const choiceProfiles = {
      would_play: wouldPlay,
      neutral,
      would_not_play: wouldNotPlay.map((person, reasonIndex) => ({ ...person, reason: reasonIndex % 2 ? 'cannot_run' as const : 'other' as const, reasonText: reasonIndex % 2 ? null : 'Não é o tipo de jogo que estou querendo jogar neste mês.' })),
    };
    const choiceCounts = countChoices(choiceProfiles);
    const allVoters = choiceParticipants(choiceProfiles);
    const playtimePoints = legacyPlaytimePoints(game.duration_hours);
    const legacyTotalPoints = rankingScore('legacy', game, choiceCounts, completedBy.length);
    const myChoice = (Object.entries(choiceProfiles).find(([, people]) => people.some(person => person.id === 'demo-user'))?.[0] || null) as RankingItem['myChoice'];
    const myParticipant = myChoice === 'would_not_play' ? choiceProfiles.would_not_play.find(person => person.id === 'demo-user') : null;
    return { game, addedAt: new Date(Date.now() - index * 7_200_000).toISOString(), choiceCounts, choiceProfiles, myChoice, myReason: myParticipant?.reason || null, myReasonText: myParticipant?.reasonText || null, votesCount: allVoters.length, completedCount: completedBy.length, voters: allVoters, completedBy, playtimePoints, ratingMultiplier: (game.average_rating ?? 50) / 100, totalPoints: rankingScore(formula, game, choiceCounts, completedBy.length), legacyTotalPoints, votedByMe: myChoice !== null, completedByMe: completedBy.some(item => item.id === 'demo-user'), inBacklog: demoGames.slice(1, 6).some(item => item.id === game.id) };
  }).sort(compareRankingItems);
}

export const demoProgress: GameProgress[] = demoProfiles.map((profile, index) => ({
  id: `progress-${profile.id}`,
  user_id: profile.id,
  game_id: 'hades',
  status: index < 2 ? 'finished' : index < 4 ? 'started' : 'not_started',
  rating: index < 2 ? 9 - index : null,
  started_at: index < 4 ? new Date(Date.now() - (index + 4) * 86400000).toISOString() : null,
  finished_at: index < 2 ? new Date(Date.now() - (index + 1) * 86400000).toISOString() : null,
  profile,
}));

export const demoComments: ClubComment[] = [
  {
    id: 'comment-1', user_id: 'bia', game_id: 'hades', club_month: monthKey(), parent_id: null, spoiler: null,
    body: 'O ritmo da progressão me pegou de surpresa. Mesmo depois de perder, sempre tem uma conversa nova esperando no salão.',
    created_at: new Date(Date.now() - 18_000_000).toISOString(), updated_at: new Date(Date.now() - 18_000_000).toISOString(), profile: demoProfiles[1],
    reactions: [{ emoji: '🔥', users: demoProfiles.slice(0, 3), reactedByMe: true }, { emoji: '💜', users: demoProfiles.slice(2, 4), reactedByMe: false }],
    replies: [
      {
        id: 'reply-1', user_id: 'caio', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-1', spoiler: null,
        body: 'Sim! O jogo transforma cada tentativa em parte da história, não só em repetição.',
        created_at: new Date(Date.now() - 16_200_000).toISOString(), updated_at: new Date(Date.now() - 16_200_000).toISOString(), profile: demoProfiles[2],
        reactions: [{ emoji: '🎯', users: [demoProfiles[1], demoProfiles[3]], reactedByMe: false }], replies: [],
      },
      {
        id: 'reply-2', user_id: 'leo', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-1', spoiler: null,
        body: 'E os diálogos lembram até das escolhas pequenas. Achei que uma fala fosse se repetir, mas veio outra completamente diferente.',
        created_at: new Date(Date.now() - 14_400_000).toISOString(), updated_at: new Date(Date.now() - 14_400_000).toISOString(), profile: demoProfiles[4],
        reactions: [{ emoji: '👀', users: demoProfiles.slice(0, 2), reactedByMe: true }], replies: [],
      },
      {
        id: 'reply-3', user_id: 'demo-user', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-1', spoiler: null,
        body: 'Foi isso que me convenceu a continuar depois da primeira parede de dificuldade. Perder deixou de parecer tempo desperdiçado.',
        created_at: new Date(Date.now() - 12_600_000).toISOString(), updated_at: new Date(Date.now() - 12_600_000).toISOString(), profile: demoProfiles[0],
        reactions: [{ emoji: '✨', users: demoProfiles.slice(1, 4), reactedByMe: false }], replies: [],
      },
    ],
  },
  {
    id: 'comment-2', user_id: 'luiza', game_id: 'hades', club_month: monthKey(), parent_id: null, spoiler: null,
    body: 'A direção de arte é absurda. Cada personagem parece ter saído de uma graphic novel.',
    created_at: new Date(Date.now() - 10_800_000).toISOString(), updated_at: new Date(Date.now() - 10_800_000).toISOString(), profile: demoProfiles[3],
    reactions: [{ emoji: '😍', users: [demoProfiles[0]], reactedByMe: true }],
    replies: [
      {
        id: 'reply-4', user_id: 'bia', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-2', spoiler: null,
        body: 'A paleta do Tártaro já seria linda sozinha, mas adoro como cada região muda completamente a temperatura das cores.',
        created_at: new Date(Date.now() - 9_000_000).toISOString(), updated_at: new Date(Date.now() - 9_000_000).toISOString(), profile: demoProfiles[1],
        reactions: [{ emoji: '🎨', users: demoProfiles.slice(0, 4), reactedByMe: true }], replies: [],
      },
      {
        id: 'reply-5', user_id: 'caio', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-2', spoiler: null,
        body: 'E ainda funciona em movimento. Mesmo com a tela cheia de efeitos, quase sempre consigo entender o que está acontecendo.',
        created_at: new Date(Date.now() - 7_200_000).toISOString(), updated_at: new Date(Date.now() - 7_200_000).toISOString(), profile: demoProfiles[2],
        reactions: [], replies: [],
      },
    ],
  },
  {
    id: 'comment-3', user_id: 'leo', game_id: 'hades', club_month: monthKey(), parent_id: null, spoiler: null,
    body: 'Qual arma acabou virando a favorita de vocês? Comecei gostando do arco, mas o escudo ficou muito mais divertido quando desbloqueei novos aspectos.',
    created_at: new Date(Date.now() - 5_400_000).toISOString(), updated_at: new Date(Date.now() - 5_400_000).toISOString(), profile: demoProfiles[4],
    reactions: [{ emoji: '🛡️', users: [demoProfiles[2]], reactedByMe: false }],
    replies: [{
      id: 'reply-6', user_id: 'demo-user', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-3', spoiler: null,
      body: 'As manoplas. O alcance curto parecia uma desvantagem, mas mudou completamente o ritmo das minhas tentativas.',
      created_at: new Date(Date.now() - 3_600_000).toISOString(), updated_at: new Date(Date.now() - 3_600_000).toISOString(), profile: demoProfiles[0],
      reactions: [{ emoji: '🥊', users: [demoProfiles[4], demoProfiles[1]], reactedByMe: false }], replies: [],
    }],
  },
  {
    id: 'comment-4', user_id: 'caio', game_id: 'hades', club_month: monthKey(), parent_id: null, spoiler: null,
    body: 'Cheguei ao chefe final pela primeira vez hoje. Não passei, mas agora a luta parece possível — e isso já foi uma vitória.',
    created_at: new Date(Date.now() - 1_800_000).toISOString(), updated_at: new Date(Date.now() - 1_800_000).toISOString(), profile: demoProfiles[2],
    reactions: [{ emoji: '👏', users: demoProfiles.slice(0, 5), reactedByMe: true }],
    replies: [{
      id: 'reply-7', user_id: 'bia', game_id: 'hades', club_month: monthKey(), parent_id: 'comment-4', spoiler: { hint: null },
      body: 'Na segunda fase ele volta com a vida cheia. Guarda o chamado do deus pra esse momento que muda tudo.',
      created_at: new Date(Date.now() - 1_200_000).toISOString(), updated_at: new Date(Date.now() - 1_200_000).toISOString(), profile: demoProfiles[1],
      reactions: [{ emoji: '🙏', users: [demoProfiles[2]], reactedByMe: false }], replies: [],
    }],
  },
  {
    id: 'comment-5', user_id: 'bia', game_id: 'hades', club_month: monthKey(), parent_id: null, spoiler: { hint: 'depois do primeiro final' },
    body: 'Vencer o Hades não encerra a história. O Zagreus encontra a Perséfone na superfície, e as próximas fugas servem para trazê-la de volta para casa.',
    created_at: new Date(Date.now() - 900_000).toISOString(), updated_at: new Date(Date.now() - 900_000).toISOString(), profile: demoProfiles[1],
    reactions: [{ emoji: '🥹', users: demoProfiles.slice(0, 2), reactedByMe: true }], replies: [],
  },
];

export const demoMonths = [monthKey(), shiftMonth(monthKey(), -1), shiftMonth(monthKey(), -2)];

type DemoClosedProgress = readonly [ProgressStatus, number | null, number | null, number | null];
type DemoClosedReaction = readonly [string, readonly string[]];
type DemoClosedComment = readonly [author: string, day: number, hour: number, body: string, reactions: readonly DemoClosedReaction[], replies?: readonly DemoClosedComment[]];

interface DemoClosedCycleTemplate {
  offset: number;
  gameId: string;
  progress: Readonly<Record<string, DemoClosedProgress>>;
  comments: readonly DemoClosedComment[];
}

const demoClosedCycleTemplates: readonly DemoClosedCycleTemplate[] = [
  {
    offset: -1,
    gameId: 'outer-wilds',
    progress: {
      'demo-user': ['finished', 9, 2, 16],
      bia: ['finished', 10, 1, 10],
      caio: ['started', null, 6, null],
      luiza: ['finished', 9.5, 1, 19],
      leo: ['finished', 7.5, 4, 27],
    },
    comments: [
      ['bia', 3, 14, 'Comecei sem saber nada e já estou com um caderno cheio de anotações. Que jogo!', [['🌌', ['luiza', 'demo-user', 'leo']]]],
      ['caio', 8, 21, 'Alguém mais se perdeu dentro do Gigante? A tempestade não me deixa chegar em lugar nenhum.', [['😵', ['leo']]], [
        ['luiza', 8, 22, 'Sem spoiler: observe os tornados com calma. Eles levam a lugares.', [['🙏', ['caio']]]],
      ]],
      ['bia', 10, 23, 'Terminei. Não consigo falar sobre o final ainda, só fiquei olhando os créditos.', [['😭', ['luiza', 'demo-user', 'leo', 'caio']], ['💜', ['luiza']]]],
      ['luiza', 15, 13, 'A música do final ainda está na minha cabeça. Que trilha sonora.', [['🎻', ['bia', 'demo-user']]]],
      ['demo-user', 15, 15, 'Joguem sem guia. Sério, a graça é descobrir tudo sozinho.', [['🎯', ['bia', 'leo', 'luiza']]]],
      ['leo', 15, 19, 'O controle da nave ainda me vence, mas o mistério compensa.', [['😂', ['caio', 'bia']]]],
      ['caio', 15, 22, 'Hoje entendi o que acontece no Sol. Fiquei de boca aberta.', [['🤯', ['demo-user', 'luiza', 'bia', 'leo']]]],
      ['luiza', 19, 20, 'Fechei o loop. Vou sentir falta desse sistema solar.', [['🔥', ['bia', 'demo-user']]]],
      ['leo', 27, 22, 'Terminei no limite. Valeu cada tentativa frustrada.', [['👏', ['bia', 'luiza', 'demo-user']]]],
    ],
  },
  {
    offset: -2,
    gameId: 'celeste',
    progress: {
      'demo-user': ['finished', 9, 1, 7],
      bia: ['finished', 8, 3, 12],
      caio: ['finished', 10, 1, 4],
      luiza: ['started', null, 9, null],
      leo: ['not_started', null, null, null],
    },
    comments: [
      ['caio', 2, 12, 'Os morangos são opcionais, mas eu já sei que vou pegar todos.', [['🍓', ['demo-user', 'bia']]]],
      ['caio', 4, 23, 'Zerei! O capítulo final é a melhor subida de montanha que já joguei.', [['🏔️', ['demo-user', 'bia', 'luiza']]], [
        ['demo-user', 5, 9, 'Ainda estou no Templo Espelhado, sem spoilers por favor.', [['🙈', ['caio']]]],
      ]],
      ['bia', 7, 18, 'Gosto como o jogo trata a ansiedade sem soar didático.', [['💜', ['luiza', 'demo-user', 'caio', 'leo']]]],
      ['demo-user', 7, 21, 'Terminei hoje. Morri 1.400 vezes e não me arrependo de nenhuma.', [['💀', ['caio', 'bia']]]],
      ['luiza', 20, 16, 'Comecei atrasada, mas a trilha sonora me pegou de jeito.', [['🎹', ['bia']]]],
    ],
  },
];

function demoClosedComment(gameId: string, month: string, id: string, parentId: string | null, [author, day, hour, body, reactions, replies = []]: DemoClosedComment): ClubComment {
  const at = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, day, hour + 3)).toISOString();
  const profile = demoProfiles.find(item => item.id === author) ?? demoProfiles[0];
  return {
    id, user_id: author, game_id: gameId, club_month: month, parent_id: parentId, spoiler: null, body, created_at: at, updated_at: at, profile,
    reactions: reactions.map(([emoji, userIds]) => ({
      emoji,
      users: userIds.map(userId => demoProfiles.find(item => item.id === userId) ?? demoProfiles[0]),
      reactedByMe: userIds.includes('demo-user'),
    })),
    replies: replies.map((reply, index) => demoClosedComment(gameId, month, `${id}-reply-${index + 1}`, id, reply)),
  };
}

export interface DemoClosedCycle {
  month: string;
  gameId: string;
  startedAt: string;
  closedAt: string;
  progress: GameProgress[];
  comments: ClubComment[];
}

export function demoClosedCycles(currentMonth = monthKey()): DemoClosedCycle[] {
  return demoClosedCycleTemplates.map(template => {
    const month = shiftMonth(currentMonth, template.offset);
    const dayAt = (day: number | null) => day === null ? null : `${month}-${String(day).padStart(2, '0')}T18:00:00.000Z`;
    return {
      month,
      gameId: template.gameId,
      startedAt: `${month}-01T03:00:00.000Z`,
      closedAt: `${shiftMonth(month, 1)}-01T02:00:00.000Z`,
      progress: demoProfiles.map(profile => {
        const [status, rating, startDay, finishDay] = template.progress[profile.id] ?? ['not_started', null, null, null];
        return {
          id: `demo-closed-${month}-${profile.id}`,
          user_id: profile.id,
          game_id: template.gameId,
          status,
          rating,
          rating_mode: 'simple',
          rating_details: null,
          started_at: dayAt(startDay),
          finished_at: dayAt(finishDay),
          profile,
        } satisfies GameProgress;
      }),
      comments: template.comments.map((comment, index) => demoClosedComment(template.gameId, month, `demo-closed-${month}-${index + 1}`, null, comment)),
    };
  });
}

export function demoClubCycles(currentMonth = demoMonths[0]): ClubCycle[] {
  const gameOf = (gameId: string) => ({ ...(demoGames.find(game => game.id === gameId) ?? demoGames[0]) });
  const active: ClubCycle = { month: currentMonth, game_id: demoGames[0].id, status: 'active', game: gameOf(demoGames[0].id) };
  return [
    active,
    ...demoClosedCycles(currentMonth).map(past => ({
      month: past.month,
      game_id: past.gameId,
      status: 'closed' as const,
      started_at: past.startedAt,
      closed_at: past.closedAt,
      game: gameOf(past.gameId),
    })),
  ];
}

export function demoClosedCycle(month: string, gameId: string, currentMonth = monthKey()): DemoClosedCycle | null {
  return demoClosedCycles(currentMonth).find(cycle => cycle.month === month && cycle.gameId === gameId) ?? null;
}

export function demoCommentsFor(gameId: string, month: string): ClubComment[] {
  const closed = demoClosedCycle(month, gameId);
  if (closed) return closed.comments;
  return demoComments.filter(comment => comment.game_id === gameId).map(comment => ({ ...comment, club_month: month }));
}
