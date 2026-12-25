import type {
  ClubInvitePreview,
  CommunityList,
  CommunityPerson,
  DiscoverItem,
  DiscoverSource,
  ExploreHome,
  ExplorePage,
  ExploreSearch,
  Game,
  GameMugshot,
  GameReview,
  GotySearchGameResult,
  LinkKind,
  ListSortOrder,
  PremiumOffer,
  ProductUpdate,
  ProductUpdateHistory,
} from '@clube-do-jogo/domain';
import type { DiaryPage, FollowDirection, FollowPeople, ListDetail } from './diary';
import type { LinkResolution } from './links';
import type { PublicProfilePage } from './visitor-profile';

export type ApiMethod = 'GET' | 'POST' | 'DELETE';

export interface ApiErrorBody {
  error: string;
}

export interface DiscoverRequestQuery {
  source?: DiscoverSource;
  q?: string;
  genre?: string;
  platform?: string;
  year?: string;
  month?: string;
  offset?: string;
  limit?: string;
  club_id?: string;
}

export interface DiscoverResponse {
  items: DiscoverItem[];
  hasMore: boolean;
}

export interface SearchGamesRequestQuery {
  q: string;
}

export interface PlatformSearchRequestQuery {
  q: string;
}

export interface PlatformSearchResult {
  igdb_platform_id: number;
  name: string;
  abbreviation: string | null;
  logo_url: string | null;
}

export interface GameMugshotsResponse {
  mugshots: GameMugshot[];
}

export interface GameCommunityRequestQuery {
  offset?: string;
}

export interface ExplorePeopleRequestQuery {
  q?: string;
  offset?: number;
  limit?: number;
}

export interface ExploreListsRequestQuery extends ExplorePeopleRequestQuery {
  genre?: number;
  year?: number;
  sort?: ListSortOrder;
}

export const COMMUNITY_PAGE_SIZE = 24;
export const COMMUNITY_MAX_PAGE_SIZE = 40;
export const GAME_COMMUNITY_PAGE_SIZE = 6;
export const GAME_COMMUNITY_MAX_OFFSET = 600;

export interface GotyResolveCoversRequest {
  limit?: number;
  offset?: number;
  editionYear?: number;
}

export interface GotyResolveCoversResponse {
  updated: number;
  unmatched: number;
  next: number;
  remaining: number;
}

export interface GotySearchGamesRequestQuery {
  q?: string;
  includeAllYears?: 'true' | 'false';
  limit?: string;
}

export interface GotySearchGamesResponse {
  items: GotySearchGameResult[];
  source: 'catalog' | 'curated';
  only2026: boolean;
}

export interface PushSubscribeRequest {
  endpoint?: string;
  expirationTime?: number | null;
  keys?: { p256dh?: string; auth?: string };
}

export interface PushSubscribeResponse {
  ok: true;
}

export interface PushDispatchResult {
  sent: number;
  configured: boolean;
  native: { queued: number; configured: boolean; error?: string };
}

export interface PushNotConfigured {
  sent: number;
  configured: false;
}

export interface PushUnchanged {
  sent: number;
  changed: false;
}

export type PushVotingThresholdRequest =
  | { clubId: string; action: 'opened' | 'closed'; voteMonth: string }
  | { clubId: string; action: 'vote-saved'; voteMonth: string; gameId?: string; gameIds?: string[] };

export type PushVotingThresholdResponse =
  | { changed: boolean }
  | PushNotConfigured
  | PushUnchanged
  | { changed: boolean; recipients: number; deliveries: PushDispatchResult[] };

export interface PushClubGameRequest {
  clubId: string;
  gameId: string;
  month: string;
}

export type PushClubGameResponse =
  | PushNotConfigured
  | PushUnchanged
  | PushDispatchResult
  | (PushDispatchResult & { changed: false });

export interface PushCommentRequest {
  commentId: string;
}

export type PushCommentResponse = PushNotConfigured | PushDispatchResult;

export interface PushRankingLeaderRequest {
  clubId: string;
  voteMonth: string;
  previousLeaderId: string | null;
  leaderId: string | null;
}

export type PushRankingLeaderResponse =
  | PushNotConfigured
  | PushUnchanged
  | (PushDispatchResult & { changed?: boolean });

export interface PushRewardsRequest {
  clubId: string;
  clubMonth: string;
}

export type PushRewardsResponse = PushNotConfigured | { sent: number } | PushDispatchResult;

export interface NativePushRegisterRequest {
  installationId: string;
  expoPushToken: string;
  projectId: string;
  platform: 'android' | 'ios';
}

export interface NativePushRegisterResponse {
  installation: {
    installationId: string;
    projectId: string;
    platform: 'android' | 'ios';
    linkedAt: string;
  };
  rotated: boolean;
  transferred: boolean;
}

export interface NativePushUnlinkRequest {
  installationId: string;
  expoPushToken: string;
}

export interface NativePushUnlinkResponse {
  unlinked: boolean;
}

export interface ProductUpdateResponse {
  history: ProductUpdateHistory | null;
  update: ProductUpdate | null;
}

export interface BillingProductsResponse {
  enabled: boolean;
  themes: { priceCents: number; currency: string };
  premium: PremiumOffer[];
}

export interface BillingCheckoutRequest {
  clubId: string;
  product: 'premium';
  months: number;
  requestId: string;
}

export interface BillingCheckoutResponse {
  url: string;
}

export interface MediaPictureResponse {
  url: string;
}

export interface NoteImageResponse {
  key: string;
  url: string;
}

export interface NoteImageUrlsRequest {
  keys: string[];
}

export interface NoteImageUrlsResponse {
  urls: Record<string, string>;
  expiresAt: string;
}

export interface ClubPictureResponse extends MediaPictureResponse {
  updatedAt: string;
}

interface RouteTypes<Query, Body, Response, ErrorStatus extends number> {
  query: Query;
  body: Body;
  response: Response;
  errorStatus: ErrorStatus;
}

export type AccountExportResponse = Record<string, unknown>;

export type CatalogRequestState = 'queued' | 'researching' | 'reviewing' | 'manual_review' | 'published' | (string & {});

export interface CatalogPendingGame {
  id: string;
  title: string;
  state: CatalogRequestState;
}

export interface CatalogPendingQuery {
  q: string;
}

export interface CatalogRequestBody {
  id: string;
}

export interface CatalogRequestResponse {
  state: CatalogRequestState;
}

export interface HealthResponse {
  status: 'ok';
  catalogConfigured: boolean;
  billingEnabled: boolean;
}

export interface HealthReadyResponse {
  status: 'ready' | 'unavailable';
}

export interface ClubInviteCreateRequest {
  email?: string;
  maxUses?: number;
  expiresDays?: number;
}

export interface ClubInviteCreateResponse {
  url: string;
}

export interface InviteAcceptResponse {
  slug?: string;
}

export interface PublicProfileDiaryRequestQuery {
  offset: string;
}

export interface PublicProfilePeopleRequestQuery {
  direction: FollowDirection;
}

export interface ApiContracts {
  accountExport: RouteTypes<never, never, AccountExportResponse, 401 | 413 | 503>;
  discover: RouteTypes<DiscoverRequestQuery, never, DiscoverResponse, 401 | 500>;
  searchGames: RouteTypes<SearchGamesRequestQuery, never, Game[], 400 | 401 | 500>;
  searchAll: RouteTypes<SearchGamesRequestQuery, never, ExploreSearch, 400 | 503>;
  exploreHome: RouteTypes<never, never, ExploreHome, 503>;
  exploreLists: RouteTypes<ExploreListsRequestQuery, never, ExplorePage<CommunityList>, 400 | 503>;
  explorePeople: RouteTypes<ExplorePeopleRequestQuery, never, ExplorePage<CommunityPerson>, 400 | 503>;
  publicList: RouteTypes<never, never, ListDetail, 404 | 429 | 503>;
  publicProfile: RouteTypes<never, never, PublicProfilePage, 404 | 429 | 503>;
  publicProfileDiary: RouteTypes<PublicProfileDiaryRequestQuery, never, DiaryPage, 400 | 404 | 429 | 503>;
  publicProfilePeople: RouteTypes<PublicProfilePeopleRequestQuery, never, FollowPeople, 400 | 404 | 429 | 503>;
  searchPlatforms: RouteTypes<PlatformSearchRequestQuery, never, PlatformSearchResult[], 400 | 401 | 500>;
  game: RouteTypes<never, never, Game, 400 | 404>;
  catalogGame: RouteTypes<never, never, Game, 400 | 404 | 503>;
  link: RouteTypes<never, never, LinkResolution, 404 | 429 | 503>;
  gameMedia: RouteTypes<never, never, Game, 401 | 404>;
  gameMugshots: RouteTypes<never, never, GameMugshotsResponse, 401 | 404>;
  gameReviews: RouteTypes<GameCommunityRequestQuery, never, ExplorePage<GameReview>, 400 | 503>;
  gameLists: RouteTypes<GameCommunityRequestQuery, never, ExplorePage<CommunityList>, 400 | 503>;
  mediaAvatar: RouteTypes<never, Blob | Uint8Array<ArrayBuffer>, MediaPictureResponse, 400 | 401 | 404 | 413 | 502>;
  clubPicture: RouteTypes<never, Blob | Uint8Array<ArrayBuffer>, ClubPictureResponse, 400 | 401 | 403 | 404 | 413 | 429 | 502>;
  mediaNote: RouteTypes<never, Blob | Uint8Array<ArrayBuffer>, NoteImageResponse, 400 | 401 | 404 | 413 | 502>;
  noteImageUrls: RouteTypes<never, NoteImageUrlsRequest, NoteImageUrlsResponse, 400 | 401 | 403 | 404 | 502>;
  gotyResolveCovers: RouteTypes<never, GotyResolveCoversRequest, GotyResolveCoversResponse, 401 | 500 | 503>;
  gotySearchGames: RouteTypes<GotySearchGamesRequestQuery, never, GotySearchGamesResponse, 401 | 500 | 503>;
  pushSubscribe: RouteTypes<never, PushSubscribeRequest, PushSubscribeResponse, 400 | 401 | 500>;
  pushVotingThreshold: RouteTypes<never, PushVotingThresholdRequest, PushVotingThresholdResponse, 400 | 401 | 500>;
  pushClubGame: RouteTypes<never, PushClubGameRequest, PushClubGameResponse, 400 | 401 | 403 | 500>;
  pushComment: RouteTypes<never, PushCommentRequest, PushCommentResponse, 400 | 401 | 404>;
  pushRankingLeader: RouteTypes<never, PushRankingLeaderRequest, PushRankingLeaderResponse, 400 | 401 | 500>;
  pushRewards: RouteTypes<never, PushRewardsRequest, PushRewardsResponse, 400 | 401 | 403 | 500>;
  pushNativeRegister: RouteTypes<never, NativePushRegisterRequest, NativePushRegisterResponse, 400 | 401 | 403 | 500 | 503>;
  pushNativeUnlink: RouteTypes<never, NativePushUnlinkRequest, NativePushUnlinkResponse, 400 | 401 | 403 | 500>;
  productUpdate: RouteTypes<never, never, ProductUpdateResponse, never>;
  billingProducts: RouteTypes<never, never, BillingProductsResponse, never>;
  billingCheckout: RouteTypes<never, BillingCheckoutRequest, BillingCheckoutResponse, 400 | 401 | 403 | 409 | 410 | 500 | 502 | 503>;
  catalogPending: RouteTypes<CatalogPendingQuery, never, CatalogPendingGame[], 503>;
  catalogRequestStatus: RouteTypes<never, never, CatalogPendingGame, 400 | 404 | 503>;
  catalogRequest: RouteTypes<never, CatalogRequestBody, CatalogRequestResponse, 400 | 401 | 404 | 429 | 503>;
  health: RouteTypes<never, never, HealthResponse, never>;
  healthReady: RouteTypes<never, never, HealthReadyResponse, 503>;
  clubInviteCreate: RouteTypes<never, ClubInviteCreateRequest, ClubInviteCreateResponse, 400 | 401 | 403 | 429 | 500 | 503>;
  invitePreview: RouteTypes<never, never, ClubInvitePreview, 404 | 410 | 429 | 503>;
  inviteAccept: RouteTypes<never, never, InviteAcceptResponse, 400 | 401 | 403 | 409 | 429 | 503>;
}

export type ApiRouteKey = keyof ApiContracts;
export type ApiRequestQuery<K extends ApiRouteKey> = ApiContracts[K]['query'];
export type ApiRequestBody<K extends ApiRouteKey> = ApiContracts[K]['body'];
export type ApiResponse<K extends ApiRouteKey> = ApiContracts[K]['response'];
export type ApiErrorStatus<K extends ApiRouteKey> = ApiContracts[K]['errorStatus'];
export type ApiResult<K extends ApiRouteKey> = ApiResponse<K> | ApiErrorBody;

type AllKeys<T> = T extends unknown ? keyof T : never;
type ValueAt<T, P extends PropertyKey> = T extends unknown ? (P extends keyof T ? T[P] : never) : never;

export type Unvalidated<T> = [T] extends [readonly unknown[]]
  ? unknown
  : [T] extends [object]
    ? { [P in AllKeys<T>]?: Unvalidated<NonNullable<ValueAt<T, P>>> }
    : unknown;

export type ApiUntrustedBody<K extends ApiRouteKey> = Unvalidated<ApiRequestBody<K>>;

export interface ApiSearchParams<K extends ApiRouteKey> {
  get(name: Extract<keyof ApiRequestQuery<K>, string>): string | null;
}

export function isSearchableQuery(query: string): boolean {
  return query.length >= 2 && query.length <= 120;
}

export function normalizeSearchQuery(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.append(name, String(value));
  }
  return `${path}?${params.toString()}`;
}

const profilePath = (profileId: string) => `/api/profiles/${encodeURIComponent(profileId)}`;

function gamePath(gameId: string, leaf: 'media' | 'mugshots' | 'reviews' | 'lists') {
  return `/api/games/${encodeURIComponent(gameId)}/${leaf}`;
}

export const apiRoutes = {
  accountExport: { method: 'GET', path: '/api/account/export' },
  discover: { method: 'GET', path: (query: DiscoverRequestQuery) => withQuery('/api/discover', query) },
  searchGames: { method: 'GET', path: (query: SearchGamesRequestQuery) => withQuery('/api/search', { q: normalizeSearchQuery(query.q) }) },
  searchAll: { method: 'GET', path: (query: SearchGamesRequestQuery) => withQuery('/api/search/all', { q: normalizeSearchQuery(query.q) }) },
  exploreHome: { method: 'GET', path: '/api/explore' },
  exploreLists: { method: 'GET', path: (query: ExploreListsRequestQuery) => withQuery('/api/explore/lists', query) },
  explorePeople: { method: 'GET', path: (query: ExplorePeopleRequestQuery) => withQuery('/api/explore/people', query) },
  publicList: { method: 'GET', path: (listId: string) => `/api/lists/${encodeURIComponent(listId)}` },
  publicProfile: { method: 'GET', path: (profileId: string) => profilePath(profileId) },
  publicProfileDiary: { method: 'GET', path: (profileId: string, query: PublicProfileDiaryRequestQuery) => withQuery(`${profilePath(profileId)}/diary`, query) },
  publicProfilePeople: { method: 'GET', path: (profileId: string, query: PublicProfilePeopleRequestQuery) => withQuery(`${profilePath(profileId)}/people`, query) },
  searchPlatforms: { method: 'GET', path: (query: PlatformSearchRequestQuery) => withQuery('/api/platforms/search', { q: normalizeSearchQuery(query.q) }) },
  game: { method: 'GET', path: (gameId: string) => `/api/games/${encodeURIComponent(gameId)}` },
  catalogGame: { method: 'GET', path: (gameId: string) => `/api/catalog/games/${encodeURIComponent(gameId)}` },
  link: { method: 'GET', path: (kind: LinkKind, segment: string) => `/api/links/${kind}/${encodeURIComponent(segment)}` },
  gameMedia: { method: 'POST', path: (gameId: string) => gamePath(gameId, 'media') },
  gameMugshots: { method: 'GET', path: (gameId: string) => gamePath(gameId, 'mugshots') },
  gameReviews: { method: 'GET', path: (gameId: string, query: GameCommunityRequestQuery) => withQuery(gamePath(gameId, 'reviews'), query) },
  gameLists: { method: 'GET', path: (gameId: string, query: GameCommunityRequestQuery) => withQuery(gamePath(gameId, 'lists'), query) },
  mediaAvatar: { method: 'POST', path: '/api/media/avatar' },
  clubPicture: { method: 'POST', path: (clubId: string) => `/api/clubs/${encodeURIComponent(clubId)}/picture` },
  mediaNote: { method: 'POST', path: '/api/media/note' },
  noteImageUrls: { method: 'POST', path: '/api/notes/image-urls' },
  gotyResolveCovers: { method: 'POST', path: '/api/goty/resolve-covers' },
  gotySearchGames: { method: 'GET', path: (query: GotySearchGamesRequestQuery) => withQuery('/api/goty/search-games', query) },
  pushSubscribe: { method: 'POST', path: '/api/push/subscribe' },
  pushVotingThreshold: { method: 'POST', path: '/api/push/voting-threshold' },
  pushClubGame: { method: 'POST', path: '/api/push/club-game' },
  pushComment: { method: 'POST', path: '/api/push/comment' },
  pushRankingLeader: { method: 'POST', path: '/api/push/ranking-leader' },
  pushRewards: { method: 'POST', path: '/api/push/rewards' },
  pushNativeRegister: { method: 'POST', path: '/api/push/native-installations' },
  pushNativeUnlink: { method: 'DELETE', path: '/api/push/native-installations' },
  productUpdate: { method: 'GET', path: '/api/product-update' },
  billingProducts: { method: 'GET', path: '/api/billing/products' },
  billingCheckout: { method: 'POST', path: '/api/billing/checkout' },
  catalogPending: { method: 'GET', path: (query: CatalogPendingQuery) => withQuery('/api/catalog/requests', { q: query.q.trim() }) },
  catalogRequestStatus: { method: 'GET', path: (id: string) => withQuery('/api/catalog/requests', { id }) },
  catalogRequest: { method: 'POST', path: '/api/catalog/requests' },
  health: { method: 'GET', path: '/api/health' },
  healthReady: { method: 'GET', path: '/api/health?ready=1' },
  clubInviteCreate: { method: 'POST', path: (clubId: string) => `/api/clubs/${encodeURIComponent(clubId)}/invites` },
  invitePreview: { method: 'GET', path: (token: string) => `/api/invites/${encodeURIComponent(token)}` },
  inviteAccept: { method: 'POST', path: (token: string) => `/api/invites/${encodeURIComponent(token)}` },
} as const satisfies { [K in ApiRouteKey]: { method: ApiMethod; path: string | ((...args: never[]) => string) } };
