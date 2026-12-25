import type { DiaryVisibility, ProfileStats } from './diary';
import { audienceCode, type ProfileAudience } from './diary-view';
import { profileNumberLabels, profileTotalLabels } from './labels';
import type { GameStatus } from './diary';
import { linkPath, type LinkTarget } from './links';

type VisibleProfileStats = Extract<ProfileStats, { visible: true }>;

export type ProfileNumber = 'followers' | 'following';

const PROFILE_NUMBERS: readonly ProfileNumber[] = ['followers', 'following'];

const format = (count: number) => count.toLocaleString('pt-BR');

export function profileNumbers(stats: Pick<VisibleProfileStats, ProfileNumber>) {
  return PROFILE_NUMBERS.map(key => ({
    key,
    value: format(stats[key]),
    label: profileNumberLabels[key][stats[key] === 1 ? 'one' : 'many'],
  }));
}

function finishedCount(finished: number, labels: { one: string; many: string }) {
  return finished > 0 ? { value: format(finished), label: labels[finished === 1 ? 'one' : 'many'] } : null;
}

export function profileTotals(stats: Pick<VisibleProfileStats, 'finished'>, average: string | null) {
  const finished = finishedCount(stats.finished, profileTotalLabels.finished);
  return [
    ...(finished ? [{ key: 'finished' as const, ...finished }] : []),
    ...(average === null ? [] : [{ key: 'average' as const, value: average, label: profileTotalLabels.average }]),
  ];
}

export function profileHighlights(stats: Pick<VisibleProfileStats, 'finished' | 'average_rating'>) {
  return {
    finished: finishedCount(stats.finished, profileTotalLabels.finishedGames),
    averageStars: stats.average_rating === null
      ? null
      : (stats.average_rating / 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 }),
  };
}

type DiaryStats = Pick<VisibleProfileStats, 'games_this_year' | 'finished' | 'reviews'>;

export function profileDiaryNumbers(stats: DiaryStats, year: number) {
  const numbers: ReadonlyArray<[keyof DiaryStats, string, string]> = [
    ['games_this_year', `jogo em ${year}`, `jogos em ${year}`],
    ['finished', 'finalizado', 'finalizados'],
    ['reviews', 'resenha', 'resenhas'],
  ];
  return numbers
    .filter(([key]) => stats[key] > 0)
    .map(([key, one, many]) => ({ key, value: format(stats[key]), label: stats[key] === 1 ? one : many }));
}

export function profileDiarySummary(stats: DiaryStats, year: number): string {
  return profileDiaryNumbers(stats, year).map(({ value, label }) => `${value} ${label}`).join(' · ');
}

export type ProfileSubPage = 'seguidores' | 'seguindo' | 'diario' | 'resenhas' | 'listas';

export function profileSubPath(person: LinkTarget, page: ProfileSubPage): string {
  return linkPath('perfil', person, `/${page}`);
}

export const PROFILE_RECENT = { games: 10, reviews: 3, lists: 4 } as const;

export const profileSectionTitles = {
  games: 'Últimos jogos',
  reviews: 'Resenhas',
  lists: 'Listas',
  publicLists: 'Listas públicas',
} as const;

export function latestPerGame<T extends { game: { id: string } }>(entries: readonly T[]): T[] {
  const seen = new Set<string>();
  return entries.filter(entry => !seen.has(entry.game.id) && Boolean(seen.add(entry.game.id)));
}

export interface ProfileSection<T> {
  title: string;
  items: T[];
  more: boolean;
}

export interface ProfileSectionsView<E, L> {
  games: ProfileSection<E>;
  reviews: ProfileSection<E>;
  lists: ProfileSection<L>;
}

export function profileSections<E extends { game: { id: string }; review: string | null }, L extends { visibility: DiaryVisibility }>(
  entries: readonly E[],
  hasMore: boolean,
  lists: readonly L[],
): ProfileSectionsView<E, L> {
  const games = latestPerGame(entries);
  const reviews = entries.filter(entry => entry.review);
  return {
    games: {
      title: profileSectionTitles.games,
      items: games.slice(0, PROFILE_RECENT.games),
      more: hasMore || entries.length > Math.min(games.length, PROFILE_RECENT.games),
    },
    reviews: {
      title: profileSectionTitles.reviews,
      items: reviews.slice(0, PROFILE_RECENT.reviews),
      more: hasMore || reviews.length > PROFILE_RECENT.reviews,
    },
    lists: {
      title: lists.every(list => list.visibility === 'public') ? profileSectionTitles.publicLists : profileSectionTitles.lists,
      items: lists.slice(0, PROFILE_RECENT.lists),
      more: lists.length > PROFILE_RECENT.lists,
    },
  };
}

export function profileShelves<E extends { game: { id: string }; status_after?: GameStatus | null }>(entries: readonly E[]) {
  const latest = latestPerGame(entries);
  const playing = latest.filter(entry => entry.status_after === 'playing').slice(0, PROFILE_RECENT.games);
  const shown = new Set(playing.map(entry => entry.game.id));
  return { playing, recent: latest.filter(entry => !shown.has(entry.game.id)).slice(0, PROFILE_RECENT.games) };
}

export const PROFILE_NAME_MAX = 80;
export const PROFILE_BIO_MAX = 50;
export const PROFILE_AVATAR_URL_MAX = 2048;

export const profileLabels = {
  memberFallback: 'Membro do clube',
  personFallback: 'Membro',
  someone: 'Esta pessoa',
  you: 'Você',
  back: 'Perfil',
  notFoundTitle: 'Perfil não encontrado',
  notFoundMessage: 'Este perfil não existe ou foi removido.',
  loadFailedTitle: 'Não foi possível carregar o perfil',
  loadFailedMessage: 'Confira sua conexão e tente de novo.',
  retry: 'Tentar de novo',
  partialFailed: 'Não foi possível carregar tudo',
  editShowcase: 'Editar vitrine',
  editIdentity: 'Foto, nome e frase',
  editFavorites: 'Editar favoritos',
  editCover: 'Editar capa',
  genres: 'Gêneros preferidos',
  genresShowLess: 'Mostrar menos gêneros',
  consoles: 'Consoles',
  tastes: 'Gêneros e consoles',
  myConsoles: 'Meus consoles',
  profileTheme: 'Tema do perfil',
  shareProfile: 'Compartilhar perfil',
  copyLink: 'Copiar link',
  editProfile: 'Editar perfil',
  share: 'Compartilhar',
  moreOptions: 'Mais opções do perfil',
  linkCopied: 'Link do perfil copiado',
  shareFailed: 'Não foi possível compartilhar agora.',
  block: 'Bloquear',
  unblock: 'Desbloquear',
  blockMessage: 'Você pode desbloquear em Ajustes, Privacidade.',
  blockFailed: 'Não foi possível bloquear.',
  unblockFailed: 'Não foi possível desbloquear.',
  removeFailed: 'Não foi possível remover.',
  report: 'Denunciar',
  reportClub: 'Clube',
  reportReason: 'O que aconteceu?',
  reportSend: 'Enviar denúncia',
  reportSent: 'Denúncia enviada aos administradores',
  reportFailed: 'Não foi possível enviar a denúncia.',
  numbers: 'Números do perfil',
  followers: 'Seguidores',
  following: 'Seguindo',
  findPeople: 'Encontre pessoas em Buscar › Pessoas.',
  nothingHere: 'Nada por aqui',
  firstRecord: 'Registrar um jogo',
  sharedOnly: 'Só aparece o que a pessoa compartilha com você.',
  noLists: 'Nenhuma lista por aqui',
  sharedListsOnly: 'Só aparecem as listas que a pessoa compartilha com você.',
  olderEntries: 'Mostrar mais antigos',
  olderFailed: 'Não foi possível carregar mais registros.',
  finished: 'Jogos finalizados',
  favorites: 'Jogos favoritos',
  hasReview: 'Tem resenha',
  name: 'Nome',
  bio: 'Frase',
  avatarLink: 'Link do avatar',
  avatarHintUploads: 'Envie uma foto, cole um link ou escolha uma imagem na galeria de um jogo.',
  avatarHint: 'Ou escolha uma imagem na galeria de um jogo.',
  avatarBroken: 'Não foi possível exibir essa imagem. Use outro link ou escolha uma imagem na página de um jogo.',
  nameMissing: 'Informe um nome.',
  adjustPhoto: 'Ajustar foto',
  uploadPhoto: 'Enviar foto',
  avatarCropCaption: 'Sua foto',
  saveChanges: 'Salvar alterações',
  favoritesTitle: 'Favoritos do perfil',
  favoritesHint: 'Todos aparecem no seu perfil. Toque no olho para esconder um jogo.',
  favoritesEmptyHint: 'Os jogos que você favoritar aparecem no seu perfil.',
  addFavorite: 'Adicionar favorito',
  hidden: 'Escondido',
  showOnProfile: 'Mostrar no perfil',
  hideFromProfile: 'Esconder do perfil',
  saveFavorites: 'Salvar favoritos',
  favoritesSaved: 'Favoritos do perfil atualizados',
  saveGenres: 'Salvar gêneros',
  genresSaved: 'Gêneros salvos',
  genresFailed: 'Não foi possível salvar os gêneros.',
  themeHint: 'Quem abre seu perfil vê o app neste tema enquanto estiver nele. Ao sair, volta ao tema de cada um.',
  themeNone: 'Nenhum: cada um vê no próprio tema',
  themeFailed: 'Não foi possível mudar o tema do perfil.',
  previewRegion: 'Visualização como visitante',
  previewAs: 'Como',
  previewLeave: 'Sair',
  previewClosed: 'Seu perfil é fechado: quem não segue você vê só isto.',
  privacy: 'Privacidade',
  record: 'Registro',
  seeGame: 'Ver o jogo',
  spoilers: 'Contém spoilers',
  reveal: 'Mostrar',
  searchGame: 'Buscar jogo',
  favoritesBack: 'Favoritos',
  genresGroup: 'Gêneros',
  loadingProfile: 'Carregando perfil',
  loadingFavorites: 'Carregando favoritos',
} as const;

export function profileShareTitle(name: string): string {
  return `${name} no Clube do Jogo`;
}

export function blockQuestion(name: string): string {
  return `Bloquear ${name}?`;
}

export function blockResultLabel(name: string, blocked: boolean): string {
  return blocked ? `${name} bloqueado para você` : `${name} desbloqueado`;
}

export function reportTitle(name: string): string {
  return `Denunciar ${name}`;
}

export function reportIntro(clubNames: readonly string[]): string {
  return `${clubNames.length > 1 ? 'Só os administradores do clube escolhido' : `Só os administradores de ${clubNames[0] ?? ''}`} leem o que você enviar.`;
}

export const REPORT_REASON_MIN = 5;
export const REPORT_REASON_MAX = 2000;

export function peopleEmptyTitle(direction: 'followers' | 'following', self: boolean, name: string): string {
  if (direction === 'followers') return self ? 'Ninguém segue você ainda' : `Ninguém segue ${name} ainda`;
  return self ? 'Você ainda não segue ninguém' : `${name} ainda não segue ninguém`;
}

export function hiddenPeopleNote(hidden: number, anyShown: boolean): string {
  return `${anyShown ? 'E mais' : 'São'} ${hidden} ${hidden === 1 ? 'pessoa cujo perfil você não vê' : 'pessoas cujos perfis você não vê'}.`;
}

export function showMoreLabel(rest: number): string {
  return `Mostrar mais ${rest}`;
}

export const TILES_SHOWN = 5;
export const SHOW_LESS = 'Ver menos';

export type TilesToggle = { kind: 'more'; rest: number } | { kind: 'less' } | null;

export function collapsedTiles(total: number, open: boolean, limit = TILES_SHOWN): { count: number; toggle: TilesToggle } {
  const rest = total - limit;
  if (rest <= 1) return { count: total, toggle: null };
  return open ? { count: total, toggle: { kind: 'less' } } : { count: limit, toggle: { kind: 'more', rest } };
}

export function averageRatingNote(formatted: string): string {
  return `${formatted} de média`;
}

export function recordTitle(author?: string | null): string {
  return author ? `Registro de ${author}` : profileLabels.record;
}

export function bioTooLong(max = PROFILE_BIO_MAX): string {
  return `Encurte para até ${max} caracteres.`;
}

export function genresHint(max: number): string {
  return `Escolha até ${max}. Eles aparecem no seu perfil.`;
}

export function avatarUrlProblem(value: string): string {
  if (!value) return '';
  if (value.length > PROFILE_AVATAR_URL_MAX) return 'Esse link de imagem é longo demais.';
  try {
    if (!/\s/.test(value) && new URL(value).protocol === 'https:') return '';
  } catch {
  }
  return 'Use um link de imagem que comece com https://.';
}

export function zoomPhotoLabel(name: string): string {
  return `Ampliar foto de ${name}`;
}

export function photoTitle(name: string): string {
  return `foto de ${name}`;
}

export function profileDisplayName(name: string | null | undefined): string {
  return name?.trim() || profileLabels.memberFallback;
}

export const PROFILE_AUDIENCES: ReadonlyArray<{ audience: ProfileAudience; label: string; hint: string }> = [
  {
    audience: { follower: false },
    label: 'Qualquer pessoa',
    hint: 'Quem não segue você, com conta ou sem: vê o que é público.',
  },
  {
    audience: { follower: true },
    label: 'Um seguidor',
    hint: 'Quem segue você: vê o que é público e o que é para seguidores.',
  },
];

export function parseAudience(value: string | null | undefined): ProfileAudience {
  return PROFILE_AUDIENCES.find(entry => audienceCode(entry.audience) === value)?.audience ?? PROFILE_AUDIENCES[0].audience;
}

export function previewAudience(audience: ProfileAudience) {
  return PROFILE_AUDIENCES.find(entry => audienceCode(entry.audience) === audienceCode(audience)) ?? PROFILE_AUDIENCES[0];
}

export function previewLibraryNote({ library_visibility, profile_locked }: { library_visibility: string; profile_locked: boolean }): string {
  if (library_visibility === 'private') return 'Seus status e consoles não aparecem para ninguém.';
  return profile_locked
    ? 'Seus status e consoles aparecem só para seguidores que estão nos seus clubes.'
    : 'Seus status e consoles aparecem só para quem está nos seus clubes.';
}

export function sectionsAudience(own: boolean, preview: ProfileAudience | null): ProfileAudience | null {
  return preview ?? (own ? { follower: true } : null);
}

export function profileClosed(card: { profile_locked?: boolean; can_view?: boolean } | null | undefined, preview: ProfileAudience | null): boolean {
  return preview ? card?.profile_locked === true && !preview.follower : card?.can_view === false;
}

export function registroCount(count: number): string {
  return `${count} ${count === 1 ? 'registro' : 'registros'}`;
}

export function moveLabel(title: string): string {
  return `Mover ${title}`;
}

export function pickGameLabel(title: string, picked: boolean): string {
  return picked ? `Remover ${title}` : `Adicionar ${title}`;
}
