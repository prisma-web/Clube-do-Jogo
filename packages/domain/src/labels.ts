import type { ClubBadge, ClubBadgeKind } from './badges';
import type { CycleNextStep } from './club-view';
import { formatMonth } from './dates';
import type { GameLog, GameStatus } from './diary';
import type { FollowState } from './follow';
import type { GotyAudience, GotyCategorySection, GotyEventStatus } from './goty';
import type { LibraryQuickFilter, LibrarySortMode } from './library';
import type { DateChoice, GameActionId } from './registros';
import type { ClubMemberRole, MeetingGame } from './meetings';
import type { ClubDesktopTab } from './sections';
import type { AddToVoteOutcome, AddToVoteState } from './vote-targets';
import type { RatingScale } from './ratings';
import type { RetrospectiveHighlightKind, RetrospectiveScope } from './retrospective';
import type { ProfileNumber } from './profile-view';
import type { AppRole, DiscoverSource, ProgressStatus, RatingCriterion, VoteChoice, VoteReason } from './types';

export const voteChoiceLabels: Readonly<Record<VoteChoice, string>> = {
  would_play: 'Jogaria',
  neutral: 'Neutro',
  would_not_play: 'Não',
};

export function voteChoiceAriaLabel(choice: VoteChoice, count?: number, closed = false): string {
  const label = voteChoiceLabels[choice];
  const text = count === undefined ? label : `${label}: ${count} ${count === 1 ? 'voto' : 'votos'}`;
  return closed ? `${text}. Ver quem votou` : text;
}

export const voteLimitReachedHint = 'Você já usou todos os seus votos “Jogaria” neste ciclo.';

export const voteReasonLabels: Readonly<Record<VoteReason, string>> = {
  played_before: 'Já joguei e prefiro não repetir',
  cannot_run: 'Não consigo rodar',
  too_expensive: 'Muito caro',
  too_long: 'Longo demais para o ciclo',
  not_interested: 'Não tenho interesse',
  played_similar: 'Jogamos um parecido há pouco tempo',
  other: 'Outro',
};

export const missingVoteReasonLabel = 'Sem motivo informado';

export function voteReasonLabel(reason?: VoteReason | null): string {
  return reason && Object.prototype.hasOwnProperty.call(voteReasonLabels, reason)
    ? voteReasonLabels[reason]
    : missingVoteReasonLabel;
}

export const progressStatusLabels: Readonly<Record<ProgressStatus, string>> = {
  not_started: 'Não iniciado',
  started: 'Comecei',
  finished: 'Finalizado',
};

export const cycleNextStepLabels: Readonly<Record<CycleNextStep, string>> = {
  start: 'Começar a jogar',
  resume: 'Voltar a jogar',
  log: 'Registrar',
  rate: 'Dar minha nota',
  done: 'Registrar',
};

export const gameActionLabels: Readonly<Record<GameActionId, string>> = {
  start: 'Comecei a jogar',
  add: 'Já joguei',
  drop: 'Larguei',
  pause: 'Pausei',
  finish: 'Terminei',
  resume: 'Voltei a jogar',
  complete: 'Fiz 100%',
  replay: 'Jogar de novo',
  restart: 'Jogar do zero',
  rate: 'Dar nota',
};

export const gameActionShortLabels: Partial<Record<GameActionId, string>> = {
  start: 'Comecei',
  replay: 'De novo',
  restart: 'Do zero',
  resume: 'Voltei',
};

export const dateChoiceLabels: Readonly<Record<DateChoice, string>> = {
  today: 'Hoje',
  yesterday: 'Ontem',
  day: 'Outro dia',
  month: 'Só o mês',
  year: 'Só o ano',
  none: 'Não lembro',
};

export const ratingScaleLabels: Readonly<Record<RatingScale, string>> = {
  5: 'Estrelas',
  10: 'De 0 a 10',
};

export const registroLabels = {
  section: 'Seus registros',
  all: 'Ver todos',
  followed: 'Quem você segue',
  add: 'Adicionar',
  edit: 'Editar registro',
  remove: 'Apagar registro',
  undo: 'Desfazer',
  undated: 'Sem data',
  started: 'Comecei',
  finished: 'Terminei',
  dropped: 'Larguei',
  result: 'Até onde fui',
  rating: 'Nota',
  review: 'O que você achou?',
  dropReview: 'O que fez você parar?',
  platform: 'Plataforma',
  visibility: 'Quem vê',
} as const;

export const registroMessages = {
  start: 'Começou hoje',
  replay: 'Começou de novo',
  restart: 'Começou do zero',
  pause: 'Pausado',
  resume: 'De volta ao jogo',
  saved: 'Registro salvo',
  removed: 'Registro apagado',
} as const;

export const profileNumberLabels: Readonly<Record<ProfileNumber, { one: string; many: string }>> = {
  followers: { one: 'seguidor', many: 'seguidores' },
  following: { one: 'seguindo', many: 'seguindo' },
};

export const profileTotalLabels = {
  finished: { one: 'finalizado', many: 'finalizados' },
  finishedGames: { one: 'jogo finalizado', many: 'jogos finalizados' },
  average: 'média',
} as const;

export const libraryQuickFilterLabels: Readonly<Record<LibraryQuickFilter, string>> = {
  all: 'Todos',
  started: 'Comecei',
  finished: 'Finalizados',
  not_started: 'Não iniciados',
  favorites: 'Favoritos',
};

export const librarySortModeLabels: Readonly<Record<LibrarySortMode, string>> = {
  updated_desc: 'Atualizados recentemente',
  updated_asc: 'Atualizados há mais tempo',
  title_asc: 'Título: A–Z',
  title_desc: 'Título: Z–A',
  duration_asc: 'Menor duração',
  duration_desc: 'Maior duração',
  rating_desc: 'Maior nota',
  rating_asc: 'Menor nota',
};

export type CatalogDiscoverSource = Exclude<DiscoverSource, 'popular' | 'friends' | 'ranking' | 'announced'>;

export function exploreSource(saved: string): CatalogDiscoverSource {
  return saved in discoverSourceLabels ? (saved as CatalogDiscoverSource) : 'recent';
}

export type GamesOrder = CatalogDiscoverSource | 'announced';

export function exploreOrder(saved: string): GamesOrder {
  return saved === 'announced' ? 'announced' : exploreSource(saved);
}

export const gamesOrderLabels: Readonly<Record<GamesOrder, string>> = {
  recent: 'Lançamentos',
  rated: 'Melhores notas',
  anticipated: 'Futuros',
  announced: 'Anúncios',
};

export const discoverSourceLabels: Readonly<Record<CatalogDiscoverSource, string>> = {
  recent: 'Lançamentos',
  rated: 'Melhores notas',
  anticipated: 'Futuros',
};

export const ratingCriterionLabels: Readonly<Record<RatingCriterion, string>> = {
  graphics: 'Gráficos',
  gameplay: 'Gameplay',
  story: 'História',
  music: 'Música',
  fun: 'Diversão',
};

export const appRoleLabels: Readonly<Record<AppRole, string>> = {
  admin: 'Admin',
  member: 'Usuário comum',
};

export const gotyCategorySectionOrder: readonly GotyCategorySection[] = ['main', 'craft', 'genre', 'community_esports'];

export const gotyCategorySectionLabels: Readonly<Record<GotyCategorySection, string>> = {
  main: 'Principais',
  craft: 'Arte e técnica',
  genre: 'Gêneros',
  community_esports: 'Comunidade e esports',
};

export type GotyBallotFilter = 'all' | 'pending' | 'answered' | GotyCategorySection;

export const gotyBallotFilterLabels: Readonly<Record<GotyBallotFilter, string>> = {
  all: 'Todas',
  pending: 'Pendentes',
  answered: 'Respondidas',
  ...gotyCategorySectionLabels,
};

const pluralOf = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const gotyCopy = {
  resultsPublished: 'Resultados publicados',
  votingClosed: 'Palpites encerrados',
  votingOpen: 'Palpites abertos',
  votingOpensAt: (when: string) => `Palpites abrem em ${when}`,
  votingClosesInDays: (days: number) => `Palpites fecham em ${days} dias`,
  votingClosesTomorrow: (clock: string) => `Palpites fecham amanhã, ${clock}`,
  votingClosesToday: (clock: string) => `Palpites fecham hoje, ${clock}`,
  ceremonyHost: 'The Game Awards',
  noGuess: 'Sem palpite',
  winnerLine: (title: string) => `Vencedor: ${title}`,
  winnerBadge: 'Vencedor',
  hit: 'Acertou',
  miss: 'Errou',
  missingCategories: (count: number) => pluralOf(count, 'Falta 1 categoria', `Faltam ${count} categorias`),
  allGuessed: 'Todas as categorias têm palpite',
  guessIntro: 'Um palpite por categoria. Cada um fica salvo na hora.',
  votingNotOpenYet: 'Os palpites ainda não abriram',
  noGuessesGiven: 'Você não deu palpites',
  awaitingWinners: 'Aguardando os vencedores',
  hitMainCategory: 'Você acertou o Jogo do Ano',
  confirmedAt: (when: string) => `Confirmado em ${when}`,
  confirmed: 'Confirmado',
  correctCount: (count: number) => pluralOf(count, 'acerto', 'acertos'),
  announcedCount: (count: number) => pluralOf(count, 'apurada', 'apuradas'),
  announcedFraction: (announced: number, total: number) => `${announced}/${total} apuradas`,
  cardFallback: 'Bolão e Seu GOTY',
  cardAnswered: (answered: number, total: number) => `${answered} de ${total} palpites`,
  cardGuess: 'Palpitar',
  cardContinue: 'Continuar',
  cardResults: 'Resultados',
  cardOpen: 'Abrir',
  cardOpenLabel: 'Abrir o GOTY',
  cardInvite: 'Dê seus palpites para o The Game Awards',
  confirmWithBlanksTitle: 'Confirmar com categorias em branco?',
  confirmWithBlanksMessage: (missing: number) =>
    `${pluralOf(missing, 'Falta 1 categoria', `Faltam ${missing} categorias`)}. Confirmar mostra que você terminou; dá para reabrir até o prazo.`,
  guessersLine: (count: number) => pluralOf(count, 'pessoa palpitou', 'pessoas palpitaram'),
  heroCaptionWinner: (title: string) => `Jogo do Ano: ${title}`,
  heroCaptionChosen: (title: string) => `Seu Jogo do Ano: ${title}`,
  heroCaptionEmpty: 'Jogo do Ano: sem palpite',
  rankingTitle: 'Ranking',
  guessingTitle: 'Quem está palpitando',
  rankingEmpty: 'Ninguém deu palpites ainda.',
  rankingFooterScored: 'Toque em alguém para ver os palpites.',
  rankingFooterUnscored: 'A pontuação começa quando os vencedores forem registrados. Toque em alguém para ver os palpites.',
  rankingHitMainCategory: 'Acertou o Jogo do Ano',
  guessesUnit: 'palpites',
  statusHelp: 'Aberto aceita palpites até o prazo. Encerrado trava os palpites. Apurado mostra os resultados como finais.',
  deadlineFormatError: 'Use o formato DD/MM/AAAA HH:mm.',
  deadlineInvalidError: 'Data ou horário inválido.',
  deadlineMissingDayError: 'Data inexistente no calendário.',
  openError: 'Não foi possível abrir o GOTY',
  loadError: 'Não foi possível carregar o GOTY',
  sectionsLabel: 'Seção do GOTY',
  tabBolao: 'Bolão',
  tabPersonal: 'Seu GOTY',
  audienceLabel: 'De quem são os palpites e as escolhas',
  openMainLabel: (caption: string) => `${caption}. Abrir Jogo do Ano`,
  progressLabel: 'Seu progresso no Bolão',
  guessesOf: (answered: number, total: number) => `${answered} de ${total} palpites`,
  announcedIn: (announced: number) => `em ${announced} ${pluralOf(announced, 'apurada', 'apuradas')}`,
  correctBarLabel: 'Acertos',
  guessesBarLabel: 'Palpites dados',
  placeUnit: 'lugar',
  accuracyUnit: 'de acerto',
  reopen: 'Reabrir para ajustes',
  confirm: 'Confirmar',
  confirmGuesses: 'Confirmar palpites',
  start: 'Começar',
  confirmedToast: 'Palpites confirmados',
  reopenedToast: 'Palpites reabertos para ajustes',
  closedAwaitingWinner: 'Palpites encerrados. O vencedor aparece aqui depois da cerimônia.',
  guessPosition: (index: number, total: number, section: string) => `${index} de ${total} · ${section}`,
  previousCategory: 'Categoria anterior',
  nextCategory: 'Próxima',
  skipCategory: 'Pular',
  finish: 'Concluir',
  seeMore: (count: number) => `Ver mais ${count}`,
  memberFallback: 'Membro',
  you: 'você',
  guessesOfPerson: (name: string) => `Palpites de ${name}`,
  sourcePrefix: 'Indicados e categorias oficiais do',
  adminTitle: 'Apuração',
  adminSubtitle: 'Administradores',
  adminBolao: 'Bolão',
  adminStatusLabel: 'Estado do Bolão',
  deadlineLabel: 'Prazo dos palpites',
  noDeadline: 'Sem prazo',
  saveDeadline: 'Salvar prazo',
  personalOpenLabel: 'Seu GOTY aceita escolhas',
  personalOpenFooter: 'Independente do Bolão: as escolhas pessoais podem continuar abertas depois da cerimônia.',
  syncCovers: 'Buscar capas no catálogo',
  coversFound: (count: number) => `${count} ${pluralOf(count, 'capa encontrada', 'capas encontradas')}`,
  noNewCovers: 'Nenhuma capa nova no catálogo',
  coversError: 'Não foi possível buscar as capas.',
  officialWinners: 'Vencedores oficiais',
  searchCategoryLabel: 'Buscar categoria',
  searchCategoryPlaceholder: 'Categoria',
  winnerOf: (category: string) => `Vencedor de ${category}`,
  setWinner: 'Definir',
  noWinner: 'Não definido',
  yourPicks: 'Suas escolhas',
  picksOf: (picked: number, total: number) => `${picked} de ${total}`,
  personalClosed: 'As escolhas do Seu GOTY estão fechadas.',
  changePickLabel: (category: string, title: string) => `Trocar ${category}: ${title}`,
  choosePickLabel: (category: string) => `Escolher ${category}`,
  mainPickPrompt: 'Qual foi o seu jogo do ano?',
  change: 'Trocar',
  choose: 'Escolher',
  noPick: 'Sem escolha',
  pickRemoved: (title: string) => `${title} saiu do Seu GOTY`,
  wallTitle: 'Mural',
  peopleUnit: (count: number) => pluralOf(count, 'pessoa', 'pessoas'),
  people: (count: number) => `${count} ${pluralOf(count, 'pessoa', 'pessoas')}`,
  picksUnit: (count: number) => pluralOf(count, 'escolha', 'escolhas'),
  wallEmptyIntro: 'As escolhas dos seus clubes e de quem você segue aparecem aqui.',
  wallCategoryLabel: 'Categoria do mural',
  wallAll: 'Todas',
  wallEmptyCategory: 'Ninguém escolheu nesta categoria ainda.',
  wallEmpty: 'Ninguém fez escolhas ainda.',
  wallMakeYours: 'Fazer a sua',
  wallTopTitle: 'Mais escolhidos',
  youToo: 'você também',
  showcasesTitle: 'Escolhas de cada pessoa',
  categoriesOf: (picked: number, total: number) => `${picked} de ${total} categorias`,
  inCommon: 'em comum',
  gameFallback: 'Jogo',
  openGamePage: 'Abrir a página do jogo',
  personalOf: (name: string) => `Seu GOTY de ${name}`,
  pickerTitle: 'Escolher jogo',
  searchGame: 'Buscar jogo',
  searchGame2026: 'Buscar jogo de 2026',
  games2026: 'Jogos de 2026',
  yourPick: 'Sua escolha',
  removePick: 'Remover',
  noGameFound: 'Nenhum jogo encontrado',
  no2026GameFound: 'Nenhum lançamento de 2026 encontrado',
  no2026GameHint: 'Tente outro nome ou ligue Outros anos.',
  saving: 'Salvando…',
  otherYears: 'Outros anos',
  otherYearsHint: 'Para um jogo de 2026 que o catálogo registra em outro ano',
  searchError: 'Não foi possível buscar jogos.',
} as const;

export const dateTimeFieldLabels = {
  date: 'Data',
  time: 'Hora',
  timeFormat: 'Use o formato 19:30.',
  timeMissing: 'Informe a hora.',
  dateMissing: 'Escolha a data.',
  bothMissing: 'Escolha a data e a hora.',
  future: 'Escolha um horário no futuro.',
} as const;

export const gotyEventStatusLabels: Readonly<Record<GotyEventStatus, { readonly label: string; readonly description: string }>> = {
  open: { label: 'Aberto', description: 'Aceita votos' },
  locked: { label: 'Encerrado', description: 'Bloqueia edição' },
  results_published: { label: 'Apurado', description: 'Resultados finais' },
};

export const gotyAudienceLabels: Readonly<Record<GotyAudience, string>> = {
  clubs: 'Meus clubes',
  following: 'Quem eu sigo',
};

export const retrospectiveScopeLabels: Readonly<Record<RetrospectiveScope, string>> = {
  club: 'Clube',
  personal: 'Pessoal',
};

export const retrospectiveHighlightLabels: Readonly<Record<RetrospectiveHighlightKind, string>> = {
  top_rated: 'Maior nota média',
  most_divisive: 'Notas mais divididas',
  most_discussed: 'Mais comentado',
  most_completed: 'Mais finalizado',
  longest_wall: 'Mais abandonado no meio',
  game_changed: 'Jogo trocado no meio',
};

export type RetrospectiveAffinityRole = 'closest' | 'furthest';

export const retrospectiveAffinityRoleLabels: Readonly<Record<RetrospectiveAffinityRole, string>> = {
  closest: 'Notas mais parecidas',
  furthest: 'Notas mais diferentes',
};

export const RETROSPECTIVE_AFFINITY_EXPLANATION = 'Mede o quanto as notas de vocês batem nos jogos que ambos avaliaram: 100% significa notas idênticas e cada 1 ponto de diferença média reduz 10%.';

export const clubBadgeKindLabels: Readonly<Record<ClubBadgeKind, string>> = {
  finish_streak: 'Meses seguidos',
  first_finisher: 'Terminou primeiro',
  comment_of_month: 'Comentário do mês',
};

export function clubBadgeTitle(badge: ClubBadge): string {
  return badge.kind === 'finish_streak' ? `${badge.months} meses seguidos` : clubBadgeKindLabels[badge.kind];
}

export function clubBadgeDescription(badge: ClubBadge): string {
  const month = (value: string) => formatMonth(value, { capitalize: false });
  switch (badge.kind) {
    case 'finish_streak':
      return `Terminou o jogo do mês de ${month(badge.firstMonth)} a ${month(badge.month)}.`;
    case 'first_finisher':
      return `Primeira pessoa do clube a terminar ${badge.game.title} em ${month(badge.month)}.`;
    case 'comment_of_month':
      return `Comentário que recebeu reações de mais gente em ${month(badge.month)}: ${badge.reactors} pessoas.`;
  }
}

export const clubBadgesEmptyLabel = 'Nenhum selo ainda. Termine o jogo do mês, de preferência antes de todo mundo.';

export const gameDescriptionFallback = 'Sem descrição disponível.';

export const openGameShortLabel = 'Ver jogo';

export function openGameLabel(title: string): string {
  return `Ver o jogo ${title}`;
}

export const spoilerLabels = {
  toggle: 'Contém spoiler',
  hintPlaceholder: 'Até onde? (opcional)',
  reveal: 'toque para ver',
  notification: 'Comentário com spoiler',
} as const;

function withHint(prefix: string, hint: string | null, suffix?: string) {
  return [prefix, hint, suffix].filter(Boolean).join(' · ');
}

export function spoilerVeilLabel(hint: string | null): string {
  return withHint('Spoiler', hint, spoilerLabels.reveal);
}

export function spoilerTagLabel(hint: string | null): string {
  return withHint('Spoiler', hint);
}

export function spoilerNotificationLabel(hint: string | null): string {
  return withHint(spoilerLabels.notification, hint);
}

export const monthClosingLabels = {
  author: 'Clube do Jogo',
  shelf: 'Estante do clube',
  shelfEmpty: 'A estante enche a cada mês fechado.',
  story: 'Como foi o mês',
  clubRating: 'nota do clube',
  finished: 'terminaram',
  duration: 'duração estimada',
  highlight: 'comentário do mês',
  playingLegend: 'jogando ao mesmo tempo',
  commentsLegend: 'comentários por dia',
  openShelf: 'Ver na estante',
  noRatings: 'sem notas',
} as const;

export const clubTabLabels: Readonly<Record<ClubDesktopTab, string>> = {
  agora: 'Agora',
  votacao: 'Votação',
  encontros: 'Encontros',
  membros: 'Membros',
  estante: 'Estante',
};

export const clubDesktopLabels = {
  invite: 'Convidar',
  note: 'Anotar',
  moreActions: 'Mais opções',
  registros: 'Seus registros',
  voting: 'Votação do próximo jogo',
  vote: 'Votar',
  openVoting: 'Ver votação',
  openResult: 'Ver resultado',
  addGame: 'Adicionar jogo',
  shelfAll: 'Ver tudo',
  conversation: 'Conversa',
  expandConversation: 'Abrir a conversa em tela cheia',
  hideConversation: 'Esconder a conversa',
  showConversation: 'Mostrar a conversa',
} as const;

export function clubStartCopy({ admin, started }: { admin: boolean; started: boolean }): { title: string; message: string } {
  if (admin) {
    return {
      title: started ? 'Escolha o próximo jogo do clube' : 'Escolha o primeiro jogo do clube',
      message: started
        ? 'Abra um jogo no catálogo e defina-o como jogo do clube.'
        : 'Abra um jogo no catálogo e defina-o como jogo do clube. A conversa e a votação abrem junto.',
    };
  }
  return {
    title: started ? 'O próximo jogo ainda não foi escolhido' : 'O clube ainda não começou',
    message: `Quando um administrador escolher o ${started ? 'próximo' : 'primeiro'} jogo, ele aparece aqui.`,
  };
}

export const CLUB_OPEN_FAILED = 'Não foi possível abrir o clube.';

export const followLabels: Readonly<Record<FollowState, string>> = {
  open: 'Seguir',
  locked: 'Pedir para seguir',
  requested: 'Pedido enviado',
  following: 'Seguindo',
};

export function followActionLabel(state: FollowState, name: string): string {
  switch (state) {
    case 'open': return `Seguir ${name}`;
    case 'locked': return `Pedir para seguir ${name}`;
    case 'requested': return `Pedido enviado para ${name}. Cancelar pedido`;
    case 'following': return `Seguindo ${name}. Deixar de seguir`;
  }
}

export function followResultLabel(before: FollowState, after: FollowState, name: string): string {
  if (after === 'following') return `Você segue ${name}`;
  if (after === 'requested') return followLabels.requested;
  return before === 'requested' ? 'Pedido cancelado' : `Você deixou de seguir ${name}`;
}

export const followRequestLabels = {
  title: 'Pedidos para seguir',
  refuse: 'Recusar',
  accept: 'Aceitar',
  accepted: 'Pedido aceito',
  refused: 'Pedido recusado',
  remove: 'Remover dos meus seguidores',
} as const;

export function followerRemovedLabel(name: string): string {
  return `${name} não segue mais você`;
}

export const lockedProfileLabels = {
  title: 'Este perfil é fechado',
  message: 'Só seguidores veem jogos, listas e favoritos.',
  unavailableTitle: 'Perfil indisponível',
  unavailable: 'Você não pode ver este perfil.',
} as const;

export const privacyLabels = {
  locked: 'Perfil fechado',
  lockedNote: 'Só quem você aceitar vê seu perfil. Os outros veem foto, nome, frase e número de seguidores. Nada muda nos seus clubes.',
  audience: 'Quem pode ver',
  newItems: 'Novos registros e listas',
  library: 'Status e consoles',
  notes: 'Anotações são sempre privadas.',
} as const;

export const libraryVisibilityLabels: Readonly<Record<'private' | 'club_members', string>> = {
  club_members: 'Meus clubes',
  private: 'Só eu',
};

export const secretVotingLabels = {
  setting: 'Voto secreto',
  settingDescription:
    'Cada pessoa vê só os próprios votos. A colocação e os votos dos outros aparecem quando um administrador revelar, e aí os votos ficam trancados.',
  hiddenTitle: 'Votação secreta',
  hiddenMessage: 'Você vê só os seus votos. O ranking aparece quando um administrador revelar.',
  revealedTitle: 'Votos revelados',
  revealedMessage: 'Os votos estão trancados. Um administrador pode escondê-los de novo para liberar mudanças.',
  hiddenVotes: 'Votos secretos',
  seeVotes: 'Ver votos',
  yourVote: 'Seu voto',
  noVote: 'Você não votou',
  reveal: 'Revelar votos',
  hide: 'Esconder',
  revealConfirmTitle: 'Revelar os votos?',
  revealConfirmMessage: 'Todos passam a ver o ranking e os votos, que ficam trancados até você esconder de novo. O clube recebe um aviso.',
  hideConfirmTitle: 'Esconder os votos?',
  hideConfirmMessage: 'O ranking volta a ficar secreto e todos podem mudar o voto de novo.',
  disableConfirmTitle: 'Desligar o voto secreto?',
  disableConfirmMessage: 'Os votos de todos, inclusive os já feitos, ficam visíveis para o clube.',
  disable: 'Desligar',
  revealed: 'Votos revelados. O clube foi avisado.',
  hidden: 'Votos escondidos. A votação está aberta de novo.',
  enabled: 'Voto secreto ativado.',
  disabled: 'Voto aberto ativado.',
} as const;

export const votingProgressLabels = {
  unvotedFilter: 'Não votei',
  quickVoting: 'Votação rápida',
  quickVotingAction: 'Votar rápido',
  allVotedTitle: 'Você votou em todos os jogos',
  allVotedMessage: 'Quando entrar um jogo novo na votação, ele aparece aqui.',
  noneUnvoted: 'Você já votou em todos os jogos.',
  participation: 'Quem falta votar',
  participationDescription: 'Só administradores veem. Mostra quem ainda não votou em cada jogo, não o voto.',
  everyoneVoted: 'Todo mundo votou em todos os jogos.',
  memberDone: 'Votou em todos',
  expandAll: 'Expandir todos',
  collapseAll: 'Recolher todos',
} as const;

export function quickVotingLimitMessage(limit: number): string {
  return `Limite de ${limit} “Jogaria”. Troque no ranking.`;
}

export const voteReasonOrder: readonly VoteReason[] = ['played_before', 'played_similar', 'too_long', 'not_interested', 'cannot_run', 'too_expensive', 'other'];

export const votingTabLabels = {
  wouldPlaySpendsVotes: 'Só “Jogaria” gasta voto.',
  removeWouldPlayToSwap: 'Remova um “Jogaria” para trocar.',
  addToMyGames: 'Adicionar a Meus Jogos',
  alreadyInMyGames: 'Já está em Meus Jogos',
  addedToMyGames: 'Adicionado a Meus Jogos',
  voteRemoved: (title: string) => `Voto removido de ${title}`,
  gameAdded: (title: string) => `${title} entrou na votação`,
  votesUsed: (used: number, limit: number) => `${Math.min(used, limit)} de ${limit} votos`,
  searchPrompt: 'Busque pelo nome do jogo',
  searchPromptMessage: 'Seu voto coloca o jogo na votação do clube.',
  searchNotFound: 'Nenhum jogo encontrado',
  searchNotFoundMessage: 'O catálogo ainda não tem este jogo. Adicione-o só para o clube.',
  notFoundQuestion: 'Não achou o jogo?',
  addCustomGame: (club: string) => `Adicionar jogo personalizado ao ${club}`,
} as const;

export function pendingVotesLabel(count: number): string {
  return count === 1 ? 'Falta 1 jogo' : `Faltam ${count} jogos`;
}

export function pendingVotesMessage(count: number): string {
  return `${pendingVotesLabel(count)} para você votar`;
}


export const errorLabels = {
  generic: 'Não foi possível concluir. Tente de novo.',
  action: 'Não foi possível concluir a ação.',
  forbidden: 'Você não tem permissão para fazer isso.',
  offline: 'Sem conexão com a internet. Verifique sua rede e tente novamente.',
  sessionExpired: 'Sua sessão expirou. Entre novamente para continuar.',
} as const;

export type ListSortOrder = 'recent' | 'size';

export const listSortLabels: Readonly<Record<ListSortOrder, string>> = {
  recent: 'Mais recentes',
  size: 'Mais jogos',
};
export function pendingVotesCall(count: number): string {
  return count === 1 ? 'Vote em 1 jogo' : `Vote em ${count} jogos`;
}

export function pendingVotesReminder(count: number): string {
  return count === 1 ? 'Você tem 1 jogo pendente de votar' : `Você tem ${count} jogos pendentes de votar`;
}

export const addToVoteLabels = {
  action: 'Adicionar à votação',
  short: 'Votação',
  title: 'Adicionar à votação',
  description: 'Seu voto “Jogaria” coloca o jogo na votação de cada clube escolhido.',
  done: 'Concluir',
  noClubs: 'Entre em um clube para votar.',
  demo: 'A votação fica nos clubes de verdade.',
  loadFailed: 'Não foi possível ver a votação deste clube.',
  states: {
    open: 'Votação aberta',
    voted: 'Você já votou',
    limit: 'Seus votos “Jogaria” acabaram',
    closed: 'Sem votação aberta',
    locked: 'Votos revelados e trancados',
  } satisfies Record<AddToVoteState, string>,
  outcomes: {
    added: 'Adicionado',
    already: 'Já estava na votação',
    limit: 'Limite de votos atingido',
    blocked: 'Não permitido',
    failed: 'Não deu certo. Tente de novo.',
  } satisfies Record<AddToVoteOutcome, string>,
} as const;

export function addToVoteConfirmLabel(count: number): string {
  if (count === 0) return 'Escolha um clube';
  return count === 1 ? 'Adicionar a 1 clube' : `Adicionar a ${count} clubes`;
}

export function addToVoteStateLabel(state: AddToVoteState, myChoice: VoteChoice | null): string {
  return state === 'voted' && myChoice ? `Você votou ${voteChoiceLabels[myChoice]}` : addToVoteLabels.states[state];
}

export function addToVoteToast(outcome: AddToVoteOutcome, gameTitle: string, clubName: string): string {
  if (outcome === 'added') return `${gameTitle} entrou na votação · ${clubName}`;
  return `${addToVoteLabels.outcomes[outcome]} · ${clubName}`;
}


export const visitorLabels = {
  paused: 'As páginas públicas estão em pausa para quem não entrou. Entre na sua conta ou volte mais tarde.',
  failed: 'Tente de novo em alguns instantes.',
  tooMany: 'Muitas solicitações. Tente novamente em um minuto.',
} as const;

export const linkLabels = {
  failedTitle: 'Não foi possível abrir o link',
  offline: 'Sem conexão. Tente de novo quando voltar.',
  retry: 'Tentar de novo',
} as const;

export const listLabels = {
  create: 'Criar lista',
  newTitle: 'Nova lista',
  editTitle: 'Editar lista',
  createAction: 'Criar',
  saveAction: 'Salvar',
  titleField: 'Título',
  titlePlaceholder: 'Ex.: Metroidvanias essenciais',
  descriptionField: 'Descrição',
  descriptionPlaceholder: 'Do que é esta lista? (opcional)',
  ranked: 'Lista ranqueada',
  rankedTag: 'Ranqueada',
  rankedHint: 'Numa lista ranqueada os jogos são numerados e a ordem é a sua classificação.',
  titleRequired: 'Dê um título à lista.',
  saveFailed: 'Não foi possível salvar a lista. Tente de novo.',
  updated: 'Lista atualizada',
  deleted: 'Lista excluída',
  reordered: 'Ordem da lista atualizada',
  linkCopied: 'Link da lista copiado',
  shareFailed: 'Não foi possível compartilhar agora.',
  options: 'Opções da lista',
  share: 'Compartilhar',
  copyLink: 'Copiar link',
  viewAs: 'Ver a lista como',
  viewCovers: 'Capas',
  viewSynopsis: 'Com sinopse',
  delete: 'Excluir lista',
  deleteTitle: 'Excluir esta lista?',
  deleteConfirm: 'Excluir',
  addGame: 'Adicionar jogo',
  addSheet: 'Adicionar à lista',
  reorder: 'Organizar',
  reorderDone: 'Concluir',
  reorderHint: 'Organizando: arraste a alça de um jogo ou use as setas para mudar a ordem, e toque em Concluir.',
  you: 'Você',
  empty: 'Lista vazia',
  emptyOwn: 'Adicione o primeiro jogo.',
  emptyOther: 'Ainda não há jogos nesta lista.',
  noLists: 'Nenhuma lista ainda',
  notFound: 'Lista não encontrada',
  notFoundMessage: 'Ela pode ser privada, só para seguidores, ou ter sido excluída.',
  seeLists: 'Ver listas',
  loadFailed: 'Não foi possível abrir a lista',
  loading: 'Carregando a lista',
  noteTitle: 'Nota do item',
  noteField: 'Por que este jogo está na lista?',
  notePlaceholder: 'Uma nota curta (opcional)',
  addNote: 'Adicionar nota',
  editNote: 'Editar nota',
  noteShort: 'Nota',
  removeItem: 'Remover desta lista',
  removeItemShort: 'Tirar',
} as const;

export function listItemRemovedLabel(title: string): string {
  return `Removido da lista: ${title}`;
}

export function listItemAddedLabel(listTitle: string): string {
  return `Adicionado a ${listTitle}`;
}

export function listDeleteMessage(title: string): string {
  return `“${title}” e as notas dos itens serão apagadas. Os jogos continuam no seu diário.`;
}

export function listNoteCountLabel(length: number, max: number): string {
  return `${length} de ${max} caracteres`;
}
export const rewardCelebrationLabels = {
  useTheme: 'Usar tema agora',
  notNow: 'Agora não',
  close: 'Fechar',
} as const;

export function rewardCelebrationReason(gameTitle: string | null | undefined, month: string): { before: string; game: string | null; after: string } {
  const name = formatMonth(month, { includeYear: false });
  return gameTitle
    ? { before: 'Sua recompensa por terminar ', game: gameTitle, after: `, o jogo de ${name}.` }
    : { before: `Sua recompensa por terminar o jogo de ${name}.`, game: null, after: '' };
}

export const appUpdateLabels = {
  title: 'Atualização do app',
  available: (version: string) => `Versão ${version} disponível`,
  description: (installed: string) => `Você está na ${installed}. A atualização baixa a nova versão e abre o instalador do Android.`,
  notes: 'Novidades',
  permissionHint: 'Na primeira vez, o Android pede para permitir que o Clube do Jogo instale apps.',
  progress: 'Baixando atualização',
  downloading: (percent: number) => `Baixando… ${percent}%`,
  installing: 'Abrindo o instalador do Android…',
  failed: 'Não foi possível baixar a atualização. Confira a conexão e tente de novo.',
  update: 'Atualizar',
  later: 'Depois',
  cancel: 'Cancelar',
  retry: 'Tentar de novo',
} as const;

export const accountLabels = {
  title: 'Ajustes',
  viewProfile: 'Ver meu perfil',
  profileFallback: 'Meu perfil',
  appearance: 'Aparência',
  notifications: 'Notificações',
  preferences: 'Preferências',
  consoles: 'Meus consoles',
  privacy: 'Privacidade',
  security: 'Conta e segurança',
  community: 'Regras da comunidade',
  terms: 'Termos de uso',
  privacyPolicy: 'Política de privacidade',
  support: 'Suporte',
  signOut: 'Sair da conta',
} as const;


export const notificationCenterLabels = {
  title: 'Notificações',
  allRead: 'Tudo lido',
  markAllFailed: 'Não foi possível marcar como lidas.',
  markOneFailed: 'Não foi possível marcar como lida. Tente novamente.',
  loadFailed: 'Não foi possível carregar as notificações.',
  errorTitle: 'Não foi possível carregar as notificações',
  emptyTitle: 'Nenhuma notificação',
  emptyMessage: 'Encontros, respostas, menções e novidades dos seus clubes aparecem aqui.',
} as const;

export function unreadNotificationsLabel(unread: number): string {
  if (unread === 0) return notificationCenterLabels.allRead;
  return unread === 1 ? '1 não lida' : `${unread} não lidas`;
}

export const customGameLabels = {
  badge: (club?: string | null) => (club ? `Personalizado · ${club}` : 'Personalizado'),
  addTitle: 'Adicionar jogo personalizado',
  addDescription: 'Para um jogo que o catálogo ainda não tem.',
  editTitle: 'Editar jogo personalizado',
  deleteAction: 'Excluir jogo personalizado',
  name: 'Nome do jogo',
  year: 'Ano',
  platform: 'Plataforma',
  platformPlaceholder: 'Ex.: PC, Switch',
  chooseCover: 'Escolher capa',
  replaceCover: 'Trocar capa',
  adjustCover: 'Ajustar capa',
  useCover: 'Usar capa',
  backToForm: 'Voltar',
  removeCover: 'Remover capa',
  coverHint: 'Opcional. PNG, JPEG ou WebP.',
  description: 'Descrição curta',
  descriptionHint: 'Opcional. Ajuda o catálogo a encontrar o jogo certo.',
  addNote:
    'Só membros do clube veem este jogo. Ele também vira um pedido para o catálogo: quando o jogo entrar lá, a ficha oficial substitui esta em votos, ciclos e diários.',
  save: 'Salvar',
  add: 'Adicionar ao clube',
  updated: 'Jogo atualizado',
  added: (title: string) => `${title} adicionado ao clube`,
  deleteTitle: 'Excluir jogo personalizado?',
  deleteMessage: 'Só dá para excluir um jogo que ainda não foi usado no clube (votos, ciclo ou diário).',
  deleteConfirm: 'Excluir',
  deleted: (title: string) => `${title} foi excluído`,
  deleteFailed: 'Não foi possível excluir o jogo.',
  saveFailed: 'Não foi possível salvar o jogo.',
  nameRequired: 'Dê um nome ao jogo.',
  yearRange: 'Use um ano entre 1950 e 2100.',
  coverType: 'Use uma imagem PNG, JPEG ou WebP.',
  coverTooLarge: 'A imagem ficou grande demais. Escolha outra imagem.',
  coverUnreadable: 'Não foi possível ler a imagem.',
  demo: 'Disponível após configurar autenticação local.',
} as const;

export type ClubGamePhase = 'choose' | 'confirm-current' | 'confirm-next' | 'done' | 'confirm-undo' | 'undone';
export type TextPart = { text: string; strong?: boolean };

export const clubGameAdminLabels = {
  moreActions: 'Mais ações',
  section: 'Definir como jogo do clube',
  titles: {
    choose: 'Definir jogo do clube',
    'confirm-current': 'Confirmar decisão',
    'confirm-next': 'Confirmar decisão',
    done: 'Decisão aplicada',
    'confirm-undo': 'Desfazer esta decisão?',
    undone: 'Decisão desfeita',
  } satisfies Record<ClubGamePhase, string>,
  chooseDescription: 'Escolha o que deve acontecer com o ciclo.',
  undoDescription: 'Revise o que será removido antes de continuar.',
  historyDescription: 'A alteração fica no histórico administrativo.',
  back: 'Voltar',
  confirm: 'Confirmar',
  undo: 'Desfazer',
  finish: 'Concluir',
  redo: 'Refazer',
  keepGoingBack: 'Continuar voltando',
  undoDecision: 'Desfazer decisão',
  doneTitle: 'Decisão registrada',
  doneMessage: 'Você pode desfazê-la e, se necessário, continuar voltando pelos ciclos anteriores.',
  undoneTitle: 'Decisão desfeita',
  undoneMessage: 'Você tem 5 minutos para refazê-la. Uma nova definição manual cancela essa possibilidade.',
  removesCycleTitle: 'O ciclo recém-criado será removido',
  removesCycleMessage:
    'O ciclo anterior será reaberto e seus retratos históricos e recompensas de encerramento serão recalculados no próximo fechamento. Seu backlog e suas anotações pessoais permanecem.',
  restoresGameTitle: 'O jogo anterior será restaurado',
  restoresGameMessage: 'Esta troca mantém votos, progresso e anotações pessoais.',
  blockedTitle: 'Não é possível desfazer',
  blockedMessage: (counts: { comments: number; reactions: number; votes: number }) =>
    `Já existem contribuições neste ciclo (${counts.comments} comentários, ${counts.reactions} reações, ${counts.votes} votos). Elas não serão apagadas por esta ação.`,
  currentChoiceTitle: (hasCycle: boolean) => (hasCycle ? 'Trocar jogo do ciclo atual' : 'Definir jogo do ciclo'),
  currentChoiceDescription: (gameTitle: string, isCurrent: boolean, activeTitle: string | null | undefined, hasCycle: boolean) =>
    isCurrent
      ? 'Este já é o jogo do ciclo ativo.'
      : hasCycle
        ? `${gameTitle} substituirá ${activeTitle || 'o jogo atual'}. Se já houver comentários, inicie um novo ciclo.`
        : `${gameTitle} será o jogo deste ciclo.`,
  nextChoiceTitle: (gameTitle: string, hasCycle: boolean) => (hasCycle ? `Encerrar ciclo e iniciar ${gameTitle}` : 'Iniciar ciclo com este jogo'),
  nextChoiceDescription: (hasCycle: boolean) => (hasCycle ? 'Encerra o ciclo atual e inicia o próximo agora.' : 'Inicia o ciclo agora.'),
} as const;

export function clubGameDescription(phase: ClubGamePhase, clubName?: string | null): string {
  const text = phase === 'choose' ? clubGameAdminLabels.chooseDescription : phase === 'confirm-undo' ? clubGameAdminLabels.undoDescription : clubGameAdminLabels.historyDescription;
  return clubName ? `${clubName} · ${text}` : text;
}

export function clubGameConfirmParts(mode: 'current' | 'next', gameTitle: string, activeTitle: string | null | undefined, hasCycle: boolean): TextPart[] {
  if (mode === 'next')
    return [{ text: `${hasCycle ? 'O ciclo atual será encerrado. ' : ''}O próximo ciclo começa agora com ` }, { text: gameTitle, strong: true }, { text: '.' }];
  return [
    { text: 'O jogo do ciclo será ' },
    { text: gameTitle, strong: true },
    { text: '.' },
    ...(activeTitle && activeTitle !== gameTitle ? [{ text: ' ' }, { text: activeTitle, strong: true }, { text: ' será substituído.' }] : []),
    { text: ' Uma troca só é permitida enquanto o ciclo não tem comentários.' },
  ];
}

export const CATALOG_PENDING_MIN_QUERY = 2;
export const CATALOG_REQUEST_POLL_MS = 15_000;

export const catalogPendingLabels = {
  title: 'Ainda em catalogação',
  description: 'Estes jogos já estão na lista aprovada. Solicitar aumenta a prioridade; a publicação depende de pesquisa e revisão e pode levar algum tempo.',
  request: 'Solicitar',
  requested: 'Solicitado',
  offline: 'Sem conexão. Tente novamente.',
} as const;

export function catalogRequestMessage(outcome: { ok: true } | { ok: false; status: number }): string {
  if (outcome.ok) return 'Solicitação registrada na fila. Você pode continuar usando o app.';
  if (outcome.status === 429) return 'Muitas solicitações em pouco tempo. Tente novamente em um minuto.';
  if (outcome.status === 401 || outcome.status === 403) return 'Sua sessão expirou. Entre novamente para solicitar.';
  return 'Não foi possível solicitar agora.';
}

export function catalogStateMessage(state: string): string | null {
  if (state === 'published') return 'Ficha publicada. A busca foi atualizada.';
  if (state === 'manual_review') return 'A ficha está em revisão antes de ser publicada.';
  if (state === 'researching' || state === 'reviewing') return 'Pesquisa e revisão em andamento. Você pode continuar usando o app.';
  return null;
}

export const imageAvatarLabels = {
  unavailable: 'Não é possível usar esta imagem como avatar aqui.',
  use: 'Usar imagem como avatar',
  useShort: 'Usar como avatar',
  adjust: 'Ajustar enquadramento do avatar atual',
  adjustShort: 'Ajustar enquadramento',
  galleryDone: 'Imagem da galeria definida como avatar.',
  imageOf: (title: string) => `Imagem de ${title}`,
  portraitHint: 'Toque no ícone de um retrato para usá-lo como avatar.',
  portraitUse: (name: string) => `Usar ${name} como avatar`,
  portraitAdjust: (name: string) => `Ajustar o avatar ${name}`,
  portraitDone: (name: string) => `${name} agora representa seu perfil.`,
  editorTitle: 'Ajustar avatar',
  save: 'Usar avatar',
  center: 'Centralizar',
  zoom: 'Zoom',
  zoomOf: (name: string) => `Zoom de ${name}`,
  zoomIn: 'Aumentar zoom',
  zoomOut: 'Diminuir zoom',
  hint: 'Arraste para enquadrar.',
  frameOf: (name: string) => `Enquadramento de ${name}. Setas movem, mais e menos mudam o zoom.`,
} as const;

export const clubPictureLabels = {
  section: 'Imagem do clube',
  sectionFooter: 'Aparece na lista de clubes e no seletor de clubes.',
  adjust: 'Ajustar foto',
  replace: 'Trocar imagem',
  upload: 'Enviar foto',
  uploadAnother: 'Enviar outra foto',
  types: 'PNG, JPEG ou WebP',
  remove: 'Remover foto',
  arts: 'Artes',
  artGroup: 'Arte do clube',
  automatic: 'Automática',
  photoFirst: 'A foto tem prioridade: a arte aparece se ela for removida.',
  automaticArt: (art: string) => `Automática usa a arte sorteada para este clube (${art}), a mesma para todos.`,
  photoOf: (club: string) => `Foto de ${club}`,
  save: 'Usar foto',
  updated: 'Foto do clube atualizada',
  removed: 'Foto removida. O clube volta a usar a arte.',
  demo: 'Disponível após configurar autenticação local.',
} as const;

export const addToListLabels = {
  yourLists: 'Suas listas',
  empty: 'Você ainda não tem listas',
  loadFailed: 'Não foi possível carregar suas listas.',
} as const;

export const gameMenuLabels = {
  log: 'Registrar',
  favorite: 'Favoritar',
  unfavorite: 'Remover dos favoritos',
  favoriteShort: 'Favorito',
  wantShort: 'Quero',
  notes: 'Anotar',
  list: 'Adicionar a uma lista',
  listShort: 'Lista',
  registrosShort: 'Registros',
} as const;

export const tabMenuLabels = {
  inicio: { title: 'Início', all: 'Todos', friends: 'Amigos', notifications: 'Notificações' },
  clube: {
    clubShort: 'Clube',
    voting: 'Votação',
    members: 'Membros',
    shelf: 'Estante',
    meetings: 'Encontros',
    conversation: 'Conversa',
    yourClubs: 'Seus clubes',
  },
  buscar: { title: 'Buscar', search: 'Buscar', lists: 'Listas', people: 'Pessoas' },
  biblioteca: { title: 'Biblioteca', log: 'Registrar um jogo', logShort: 'Registrar', games: 'Jogos', diary: 'Diário', lists: 'Listas' },
} as const;

export const libraryLabels = {
  title: tabMenuLabels.biblioteca.title,
  tabs: 'Seções da biblioteca',
  tab: { jogos: tabMenuLabels.biblioteca.games, diario: tabMenuLabels.biblioteca.diary, listas: tabMenuLabels.biblioteca.lists },
  add: { jogos: 'Adicionar jogo', diario: tabMenuLabels.biblioteca.log, listas: listLabels.create },
  all: 'Todos',
  favorites: 'Favoritos',
  seeAll: 'Ver tudo',
} as const;

export function tabMenuUnreadLabel(unread: number): string {
  return `${unread > 99 ? '99+' : unread} ${unread === 1 ? 'nova' : 'novas'}`;
}


export const clubRoleLabels: Readonly<Record<ClubMemberRole, string>> = {
  owner: 'Dono',
  admin: 'Administrador',
  member: 'Membro',
};

export const clubMemberRoleTags: Readonly<Record<ClubMemberRole, string | null>> = {
  owner: 'Dono',
  admin: 'Admin',
  member: null,
};

export const clubAuditActionLabels: Readonly<Record<string, string>> = {
  'member.admin': 'Membro promovido a administrador',
  'member.member': 'Administrador voltou a ser membro',
  'member.transfer': 'Propriedade do clube transferida',
  'member.removed': 'Membro removido',
  'member.banned': 'Membro banido',
  'member.unban': 'Banimento removido',
  'member.leave': 'Membro saiu do clube',
  'invite.create': 'Convite criado',
  'invite.accept': 'Convite aceito',
  'invite.revoke': 'Convite revogado',
  'cycle.create': 'Novo ciclo iniciado',
  'cycle.select': 'Jogo do ciclo definido',
  'cycle.game_changed': 'Jogo do ciclo trocado',
  'cycle.undo': 'Decisão de ciclo desfeita',
  'cycle.redo': 'Decisão de ciclo refeita',
  'settings.update': 'Configurações alteradas',
  'club.archive': 'Clube arquivado',
};

export function clubAuditActionLabel(action: string): string {
  return clubAuditActionLabels[action] || action;
}

export const purchaseStatusLabels: Readonly<Record<string, string>> = {
  pending: 'Aguardando confirmação',
  paid: 'Confirmado',
  failed: 'Falhou',
  expired: 'Expirou',
  refunded: 'Reembolsado',
  disputed: 'Em disputa',
};

export type PurchaseTone = 'warning' | 'positive' | 'negative';

export const purchaseStatusTones: Readonly<Record<string, PurchaseTone>> = {
  pending: 'warning',
  paid: 'positive',
  failed: 'negative',
  disputed: 'negative',
};

export const clubReportStatusLabels = { open: 'Aberta', resolved: 'Resolvida' } as const;
export const freeOrderLabels = {
  free: 'Ordem livre',
  freeHint: 'A sua ordem. Jogos novos entram no topo.',
  recent: 'Adicionados por último',
  recentHint: 'Quando o jogo entrou nesta prateleira',
  listRecentHint: 'Quando o jogo entrou nesta lista',
  sortBy: 'Ordenar',
  sortTitle: (title: string) => `Ordenar ${title}`,
  saved: (title: string) => `A escolha fica salva para ${title} até você mudar.`,
  organize: 'Organizar',
  done: 'Concluir',
  organizing: (title: string) => `Organizando ${title}`,
  organizeHint: 'Arraste um jogo pela alça ou use as setas para mudar a ordem.',
  holdNote: 'Fora deste modo, segurar um jogo continua abrindo a roda de opções.',
  organizeNarrowed: 'Limpe a busca e os filtros para organizar.',
  saveFailed: 'Não foi possível salvar a ordem.',
  creatorFallback: 'quem criou',
  creatorOrder: (name: string) => `Ordem de ${name}`,
  temporary: (name: string) => `Só para você. Ao sair da lista, ela volta à ordem de ${name}.`,
} as const;
export const sortLabels = {
  hint: 'Arraste ou use ↑ ↓ para mover',
  handle: 'alça de arrastar',
  instructions: 'Use as setas para cima e para baixo para mover. Ou pressione Espaço para pegar, as setas para levar e Espaço de novo para soltar; Esc cancela.',
  picked: (name: string, position: number, total: number) => `${name} pego na posição ${position} de ${total}.`,
  over: (name: string, position: number, total: number) => `${name} na posição ${position} de ${total}.`,
  dropped: (name: string, position: number, total: number) => `${name} solto na posição ${position} de ${total}.`,
  moved: (name: string, position: number, total: number) => `${name} movido para a posição ${position} de ${total}.`,
  cancelled: (name: string) => `Movimento cancelado. ${name} voltou ao lugar.`,
} as const;
export const gamePageLabels = {
  notFound: 'Jogo não encontrado',
  want: 'Quero jogar',
  trailer: 'Ver trailer',
  copyLink: 'Copiar link',
  linkCopied: 'Link copiado',
  linkFailed: 'Não foi possível copiar.',
  media: 'Trailer e imagens',
  images: 'Imagens',
  allImages: 'Ver todas',
  about: 'Sobre o jogo',
  reviews: 'Análises',
  lists: 'Em listas',
  more: 'Carregar mais',
  similar: 'Parecidos',
  allSimilar: 'Ver todos',
  you: 'Você',
  signIn: 'Entrar para registrar',
  signInHint: 'Com uma conta você registra, avalia, favorita e monta listas.',
  release: 'Lançamento',
  duration: 'Duração',
  durationHours: (hours: number) => `cerca de ${hours} h`,
  sources: 'Fontes',
  genres: (count: number) => (count === 1 ? 'Gênero' : 'Gêneros'),
  platforms: (count: number) => (count === 1 ? 'Plataforma' : 'Plataformas'),
} as const;

export const trailerLabels = {
  play: 'Trailer',
  close: 'Fechar trailer',
  restore: 'Voltar ao trailer',
  unavailable: 'Não foi possível abrir o trailer',
  openYoutube: 'Abrir no YouTube',
  title: (gameTitle: string) => `Trailer de ${gameTitle}`,
} as const;

export const notesJournalLabels = {
  title: 'Anotações',
  timeline: 'Linha do tempo das anotações',
  privacy: 'só você vê',
  count: (count: number) => (count === 1 ? '1 anotação' : `${count} anotações`),
  subtitle: (count?: number) => `${count ? `${count === 1 ? '1 anotação' : `${count} anotações`} · ` : ''}só você vê`,
  emptyTitle: (gameTitle?: string | null) => (gameTitle ? `Seu diário de ${gameTitle}` : 'Seu diário deste jogo'),
  emptyMessage: 'Só você vê estas anotações; elas não vão para nenhum clube.',
  loading: 'Carregando as anotações',
  retry: 'Tentar novamente',
  deleted: 'Anotação excluída.',
  undo: 'Desfazer',
  back: 'Voltar',
  entryTime: (clock: string) => `Anotação das ${clock}`,
  edited: 'editada',
  pending: 'Aguardando envio',
  rejected: 'Não enviada',
  editing: 'editando',
  options: 'Opções da anotação',
  edit: 'Editar',
  remove: 'Excluir',
  copy: 'Copiar texto',
  copied: 'Texto copiado.',
  openImage: 'Abrir imagem da anotação',
  imageLoading: 'Carregando a imagem da anotação',
  imageOffline: 'Imagem indisponível offline',
  placeholder: 'Escreva uma anotação…',
  placeholderScene: 'Escreva sobre isto…',
  newNote: 'Nova anotação',
  editNote: 'Editar anotação',
  editingBanner: 'Editando anotação',
  cancelEdit: 'Cancelar edição',
  attachImage: 'Anexar imagem',
  replaceImage: 'Trocar imagem',
  removeImage: 'Remover imagem',
  attachedImage: 'Imagem anexada',
  sceneImage: 'Cena da galeria',
  preparingImage: 'Preparando imagem…',
  add: 'Adicionar',
  save: 'Salvar',
  tooLong: 'A anotação pode ter até 10.000 caracteres.',
  sceneFailed: 'Não deu para anexar esta imagem; a anotação cita a cena.',
  counter: (length: number, max: number) => `${length.toLocaleString('pt-BR')} de ${max.toLocaleString('pt-BR')}`,
} as const;

export const notesSyncLabels = {
  region: 'Sincronização das anotações',
  failed: (retryCount: number) => `Falha ao sincronizar${retryCount > 0 ? ` · tentativa ${retryCount}` : ''}`,
  onDevice: (count: number) => (count === 1 ? '1 anotação neste aparelho' : `${count} anotações neste aparelho`),
  keptHere: 'Elas ficam guardadas aqui e são enviadas assim que a conexão voltar.',
  serverUnreachable: 'Sem conexão com o servidor',
  sync: 'Sincronizar',
  review: (count: number) => (count === 1 ? '1 anotação precisa de revisão' : `${count} anotações precisam de revisão`),
  yours: 'Sua versão',
  server: 'Versão do servidor',
  removedOnServer: 'Removida no servidor.',
  noText: '(sem texto)',
  applying: 'Aplicando…',
  rejected: (reason: string) => `Anotação não enviada: ${reason}`,
  discard: 'Descartar',
  sendWithoutImage: 'Enviar sem a imagem',
  keepAsNew: 'Manter como nova anotação',
  editRemote: 'Editar versão do servidor',
  savedCopy: (when: string) => `Cópia salva ${when}`,
  resolutions: {
    'use-local': 'Manter minha versão',
    'use-remote': 'Usar versão do servidor',
    'restore-local': 'Restaurar minha versão',
    'accept-remote-deletion': 'Aceitar exclusão',
  },
} as const;

export const searchKindLabels = {
  jogos: { label: 'Jogos', field: 'Buscar jogos', placeholder: 'Jogo, gênero ou console' },
  tudo: { label: 'Tudo', field: 'Buscar em tudo', placeholder: 'Jogos, listas e pessoas' },
  listas: { label: 'Listas', field: 'Buscar listas', placeholder: 'Nome da lista ou de quem criou' },
  pessoas: { label: 'Pessoas', field: 'Buscar pessoas', placeholder: 'Nome da pessoa' },
} as const satisfies Record<'jogos' | 'tudo' | 'listas' | 'pessoas', { label: string; field: string; placeholder: string }>;

export function countGames(count: number): string {
  return `${count} ${count === 1 ? 'jogo' : 'jogos'}`;
}

export const meetingGameLabels = {
  section: 'De qual jogo?',
  choices: {
    current: 'Jogo atual',
    next: 'Próximo jogo (ainda em votação)',
    none: 'Sem jogo',
  } satisfies Readonly<Record<MeetingGame, string>>,
  nextHint: 'O encontro ganha o nome do jogo quando o próximo ciclo começar.',
  nextMeeting: 'Encontro do próximo jogo',
  clubMeeting: 'Encontro do clube',
  meetingOf: (gameTitle: string) => `Encontro de ${gameTitle}`,
  confirmed: 'Encontro confirmado',
  gameSet: 'Jogo definido',
} as const;

export const achievementLabels = {
  played: 'Jogo concluído',
  club: 'Jogo do mês concluído',
} as const satisfies Record<'played' | 'club', string>;

export const revealPackLabels = {
  title: 'Pacote de votos',
  open: 'Abrir o pacote',
  close: 'Guardar as cartas',
} as const;

const friendActions: Record<GameStatus, string> = {
  want: 'quer jogar',
  playing: 'começou a jogar',
  paused: 'pausou',
  finished: 'terminou',
  completed: 'fez 100%',
  abandoned: 'largou',
};

export function friendActionLabel(name: string, log: Pick<GameLog, 'status_after' | 'replay' | 'rating' | 'review'>): string {
  if (log.status_after === 'playing' && log.replay) return `${name} voltou a jogar`;
  if (log.status_after) return `${name} ${friendActions[log.status_after]}`;
  if (log.review) return `${name} escreveu uma análise`;
  return `${name} ${log.rating ? 'deu nota' : 'registrou'}`;
}

export function clubNewsLabel(count: number): string {
  return `${count > 99 ? '99+' : count} ${count === 1 ? 'novidade' : 'novidades'}`;
}
