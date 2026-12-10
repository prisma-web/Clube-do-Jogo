import { CLUB_OPEN_FAILED } from './labels';
import { DEMO_RETROSPECTIVE_YEAR } from './retrospective-demo';
import {
  retrospectiveViewParams,
  formatRetrospectiveCount,
  retrospectiveMemberName,
  type RetrospectiveAvailability,
  type RetrospectivePersonalSummary,
  type RetrospectiveStage,
  type RetrospectiveView,
  type RetrospectiveYearData,
} from './retrospective';

export const RETROSPECTIVE_JOURNEY_STEP_MS = 4_500;
export const RETROSPECTIVE_ONBOARDING_SEEN_KEY = 'clube-do-jogo:retrospective-onboarding-seen:2026';
export const RETROSPECTIVE_BANNER_DISMISSED_KEY = 'clube-do-jogo:retrospective-banner-dismissed:2026';
export const RETROSPECTIVE_STILL_CLOSE_PERCENT = 85;

export function retrospectiveHref(slug: string | null | undefined, year: number): string {
  return slug ? `/c/${slug}/retrospectiva/${year}` : `/retrospectiva/${year}`;
}

export interface RetrospectiveShareState {
  view: RetrospectiveView;
  month?: string | null;
  memberId?: string | null;
  compareId?: string | null;
}

export function retrospectiveShareHref(slug: string | null | undefined, year: number, state: RetrospectiveShareState): string {
  const params = new URLSearchParams();
  if (state.view !== 'club') params.set('modo', retrospectiveViewParams[state.view]);
  if (state.month) params.set('ciclo', state.month);
  if (state.memberId) params.set('membro', state.memberId);
  if (state.compareId) params.set('comparar', state.compareId);
  const query = params.toString();
  return `${retrospectiveHref(slug, year)}${query ? `?${query}` : ''}`;
}

export function parseRetrospectiveYear(value: string | undefined): number {
  const year = Number(value);
  return value && /^\d{4}$/.test(value) && Number.isInteger(year) ? year : DEMO_RETROSPECTIVE_YEAR;
}

export function resolveRetrospectivePersonalId(
  data: Pick<RetrospectiveYearData, 'personalByUserId' | 'members'>,
  memberParam: string | null,
  userId: string | null,
): string | null {
  if (memberParam && Object.hasOwn(data.personalByUserId, memberParam)) return memberParam;
  if (userId && Object.hasOwn(data.personalByUserId, userId)) return userId;
  return data.members[0]?.id ?? null;
}

export function retrospectiveSubtitle(view: RetrospectiveView, personal: Pick<RetrospectivePersonalSummary, 'isSelf' | 'profile'> | null): string {
  if (view === 'personal' && personal) {
    return personal.isSelf ? 'Sua jornada pelos ciclos do clube' : `A jornada de ${retrospectiveMemberName(personal.profile)} pelos ciclos do clube`;
  }
  return view === 'card' ? 'Um cartão do ano para guardar ou compartilhar' : 'A jornada do clube, ciclo a ciclo';
}

export function retrospectiveSupportVotes(stage: Pick<RetrospectiveStage, 'voteCounts' | 'voteTotal'>): { count: string; noun: string } {
  const value = stage.voteCounts.would_play || stage.voteTotal;
  return { count: formatRetrospectiveCount(value), noun: value === 1 ? 'voto' : 'votos' };
}

export const retrospectiveCopy = {
  title: (year: number) => `Retrospectiva ${year}`,
  closedTitle: (year: number) => `Retrospectiva ${year} encerrada`,
  closedMessage: (availability: Pick<RetrospectiveAvailability, 'endsLabel'>) => `Este especial ficou disponível até ${availability.endsLabel}.`,
  loading: 'Carregando retrospectiva',
  errorTitle: 'Não foi possível abrir a retrospectiva',
  errorFallback: 'Tente novamente em instantes.',
  help: 'Como funciona',
  copyLink: 'Copiar link',
  linkCopied: 'Link copiado. Só quem participa do clube consegue abrir.',
  linkUnavailable: 'Não foi possível montar o link da retrospectiva agora.',
  linkCopyFailed: 'Não foi possível copiar o link. Copie o endereço da barra do navegador.',
  tryAgain: 'Tentar de novo',
  clubNotFoundTitle: 'Clube não encontrado',
  clubNotFoundMessage: 'Você não participa deste clube.',
  myClubs: 'Ver meus clubes',
  openClubFailed: CLUB_OPEN_FAILED,
  openGame: (title: string) => `Abrir ${title}`,
  outlierDetail: (mine: string, average: string, sign: string, delta: string) => `Nota ${mine} contra média ${average} do clube (${sign}${delta})`,
  passportTitle: (year: number) => `Retrospectiva ${year}`,
  passportSummaryCopied: 'Resumo copiado',
  passportImageFailed: 'Não foi possível gerar a imagem do cartão.',
  passportDownload: 'Baixar imagem',
  yearLabel: 'Ano',
  partialYear: 'Ano em andamento · ',
  availableUntil: (availability: Pick<RetrospectiveAvailability, 'endsLabel'>) => `Disponível até ${availability.endsLabel}`,
  modesLabel: 'Modo da retrospectiva',
  cardTab: 'Cartão',
  emptyTitle: (year: number) => `Nenhum ciclo em ${year}`,
  emptyMessage: 'Quando o clube fechar o primeiro jogo do ano, a jornada aparece aqui.',
  cyclesOnMap: (count: number) => `${count} ${count === 1 ? 'ciclo' : 'ciclos'} no mapa`,
  startJourney: 'Percorrer ciclos',
  journeyCounter: (index: number, total: number) => `Ciclo ${index + 1} de ${total}`,
  journeyPrevious: 'Ciclo anterior',
  journeyPause: 'Pausar percurso',
  journeyResume: 'Continuar percurso',
  journeyNext: 'Próximo ciclo',
  journeyStop: 'Encerrar percurso',
  nowSuffix: ' · agora',
  inProgressSuffix: ' · em andamento',
  onboardingTitle: 'Como funciona a retrospectiva',
  onboardingDescription: 'Três passos rápidos antes de explorar.',
  onboardingStepLabel: (index: number, total: number) => `Passo ${index + 1} de ${total}`,
  skip: 'Pular',
  back: 'Voltar',
  next: 'Próximo',
  start: 'Começar',
  kpiDetails: (label: string, value: string) => `${label}: ${value}. Ver detalhes`,
  highlights: 'Destaques do ano',
  criteriaLeaders: 'Campeões por critério',
  credits: 'Créditos do ano',
  finishes: 'Zeradas',
  estimatedHours: 'Horas estimadas',
  comments: 'Comentários',
  reactions: 'Reações',
  mostUsed: 'Mais usada',
  privateSection: 'Diário e recompensas',
  privateNotes: 'Anotações',
  privateRewards: 'Recompensas',
  selfOnly: 'Só você vê',
  privateNotice: (name: string) => `As anotações do diário e as recompensas de ${name} são privadas.`,
  journeyOf: 'Jornada de',
  yearSummary: 'Resumo do ano',
  finished: 'Finalizados',
  longestStreak: 'Maior sequência',
  streakValue: (count: number) => `${count} ${count === 1 ? 'ciclo' : 'ciclos'}`,
  averageRating: 'Nota média',
  yourGoty: 'Seu GOTY',
  outlierTitle: 'Onde mais discordou do clube',
  backToYear: 'Voltar ao ano',
  viewGame: 'Ver jogo',
  gameChange: 'Troca de jogo',
  gameChangeFrom: (previous: string | null) => (previous ? `O ciclo começou com ${previous}.` : 'O jogo deste ciclo foi trocado no caminho.'),
  howItArrived: 'Como chegou aqui',
  runnerUp: '2º lugar na votação:',
  whoPlayed: 'Quem jogou',
  finishedOf: (finishers: number, members: number) => `${finishers} de ${members} zeraram`,
  viewJourneyOf: (name: string) => `Ver a jornada de ${name}`,
  finishedAria: 'Finalizou',
  favoriteAria: 'Favorito',
  nobodyPlayed: 'Ninguém registrou progresso neste ciclo.',
  criteria: 'Critérios',
  club: 'Clube',
  nobodyDetailed: 'Ninguém detalhou os critérios deste jogo.',
  discussion: 'Discussão e recompensa',
  yourPassage: 'Sua passagem',
  passageOf: (name: string) => `Passagem de ${name}`,
  progress: 'Progresso',
  rating: 'Nota',
  clubRating: 'Nota do clube',
  vote: 'Voto',
  noVote: 'Sem voto registrado',
  notes: 'Anotações',
  compareWith: 'Comparar com',
  clubAverage: 'Média do clube',
  compareMember: 'Comparar com um membro',
  clear: 'Limpar',
  affinityPercent: 'de afinidade de notas',
  affinityCommon: (games: number, delta: string) => `${games} jogos avaliados em comum · diferença média de ${delta}`,
  affinityShort: (games: number, delta: string) => `${games} jogos em comum · diferença média de ${delta}`,
  stillClose: 'Mesmo sendo o mais diferente do grupo, vocês ainda concordaram bastante.',
  seeCommonGames: 'Ver jogos em comum',
  affinityDetailTitle: (name: string) => `Afinidade com ${name}`,
  affinityDetailDescription: 'Notas de cada jogo que vocês dois avaliaram.',
  game: 'Jogo',
  difference: 'Diferença',
  equal: 'igual',
  compareOnMap: 'Comparar no mapa',
  allAffinities: 'Todas as afinidades',
  allAffinitiesCount: (count: number) => `Ver todas as afinidades (${count})`,
  allAffinitiesDescription: (self: boolean, name: string) => `Do mais parecido ao mais diferente de ${self ? 'você' : name}.`,
  gameByGame: (count: number) => `Jogo a jogo (${count})`,
  versusClub: (left: string) => `${left} vs Média do clube`,
  clubAverageNote: (members: number) => `A média do clube divide o total do ano pelos ${members} membros.`,
  finishedGames: 'Jogos finalizados',
  finishesRank: (rank: number, members: number) => `${rank}º de ${members}`,
  equalToClub: 'igual ao clube',
  versusClubDelta: (signed: string) => `${signed} vs clube`,
  affinityMissing: (left: string, right: string) => `Ainda faltam pelo menos 2 jogos avaliados por ${left === 'Você' ? 'vocês dois' : `${left} e ${right}`} para calcular a afinidade.`,
  onlyLabel: (name: string) => `Só ${name === 'Você' ? 'você' : name}`,
  finishedInCommon: 'Zerados em comum',
  passportOf: 'Cartão de',
  passportMember: 'Membro',
  passportShowRating: 'Mostrar nota média',
  passportPrivacy: 'Anotações do diário nunca entram no cartão.',
  passportShare: 'Compartilhar',
  passportShareFailed: 'Não foi possível compartilhar o cartão.',
  bannerTitle: (year: number) => `Retrospectiva ${year} no ar`,
  bannerBody: 'Veja a jornada do clube, compare suas notas com o grupo ou com um amigo e compartilhe seu cartão.',
  bannerAction: 'Explorar retrospectiva',
  bannerDismiss: 'Dispensar aviso da retrospectiva',
} as const;
