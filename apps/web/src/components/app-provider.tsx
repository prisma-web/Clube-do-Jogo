"use client";

import {
  acknowledgeRewardGrant,
  clearPendingVoteEffects,
  createDataClient,
  DEMO_VOTE_LIMIT,
  fetchRewardGrants,
  patchAccountProfile,
  previewCycleUndo,
  readAccountProfile,
  readClubVoteLimit,
  redoCycleChange,
  setScopedClubGame,
  undoCycleChange,
  type CycleUndoPreview,
  type DataClient,
} from "@clube-do-jogo/data";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAccountRatingScale } from "@/hooks/use-rating-scale";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClientProvider, keys, publicProfileQuery, resetDemoSession, useClientSession, type ClientSession } from "@clube-do-jogo/client";
import { dropQueries, holdQueries, startQueryPersistence } from "@/lib/query-client";
import { bootProfileTheme, OWN_PROFILE, profileInPath, profileThemeCookie } from "@/lib/profile-theme";
import { createDataPort } from "@/lib/supabase/client";
import { clearAccountCache, readAccountCache, writeAccountCache } from "@/lib/account-cache";
import { cfBackend } from "@/lib/cf-backend";
import { isRememberedMember, rememberMember } from "@/lib/member-hint";
import { showsSessionRetry } from "@/lib/session-paths";
import { retryWebSession, signOutOfWeb, watchWebSession } from "@/lib/web-session";
import { apiFetch } from "@/lib/api-client";
import { catalogVisitorEdge, webApiTransport } from "@/lib/catalog-edge";
import type {
  AppRole,
  ClubCycle,
  Game,
  Profile,
  RewardGrant,
} from "@/lib/types";
import { monthKey, shiftMonth } from "@/lib/utils";
import {
  DEFAULT_THEME,
  isThemeId,
  resolveTheme,
  REWARD_THEME_IDS,
  THEME_STORAGE_KEY,
  type ThemeId,
} from "@/lib/themes";
import { linksToProductUpdate } from "@/lib/product-update-request";
import { keepLoading } from "@/lib/keep-loading";
import { clubErrorMessage } from "@/lib/club-errors";
import { releaseBrowserPush, syncBrowserPush } from "@/lib/push-client";
import { fetchProductUpdateHistory, markProductUpdateSeen, readProductUpdateDigest } from "@/lib/product-update-release";
import { authMessage, markRewardGrantSeen, nextUnseenRewardGrant, SESSION_RETRY, type ProductUpdateDigest } from "@clube-do-jogo/domain";
import { demoClubCycles } from "@clube-do-jogo/domain/demo";
import { ACTIVE_RANKING_FORMULA } from "@/lib/ranking";
import { useClub } from "./club-provider";
import { useToast } from "./ui/toast";
import { WhenEngaged } from "./when-engaged";
import { clientLocalDevelopment } from "@/lib/local-preview";

const RewardCelebration = dynamic(keepLoading(() => import("./reward-celebration").then((module) => module.RewardCelebration)), { ssr: false });
const ProductUpdateDialog = dynamic(keepLoading(() => import("./product-update-dialog").then((module) => module.ProductUpdateDialog)), { ssr: false });

interface AccountContextValue {
  user: { id: string; email?: string } | null;
  profile: Profile | null;
  isDemo: boolean;
  theme: ThemeId;
  ownTheme: ThemeId;
  unlockedThemeIds: ThemeId[];
  setTheme: (theme: ThemeId) => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (
    patch: Partial<
      Pick<Profile, "name" | "bio" | "avatar_url" | "avatar_crop">
    >,
  ) => Promise<boolean>;
  runOperation: <T>(
    label: string,
    operation: () => PromiseLike<T>,
  ) => Promise<T>;
  runOptimistic: (
    label: string,
    apply: () => void,
    rollback: () => void,
    operation: () => PromiseLike<unknown>,
  ) => Promise<boolean>;
  notify: (message: string) => void;
  showError: (error: unknown) => void;
  sessionKnown: boolean;
  sessionUnavailable: boolean;
  productUpdate: ProductUpdateDigest | null;
}

interface AppContextValue extends AccountContextValue {
  dataClient: DataClient;
  authLoading: boolean;
  role: AppRole;
  isAdmin: boolean;
  selectedMonth: string;
  availableMonths: string[];
  cycles: ClubCycle[];
  activeCycle: ClubCycle | null;
  cyclesFailed: boolean;
  clubRevision: number;
  isHistorical: boolean;
  voteLimit: number | null;
  setSelectedMonth: (month: string) => void;
  refreshClubState: () => Promise<void>;
  setClubGame: (
    game: Game,
    mode: "current" | "next",
  ) => Promise<{ succeeded: boolean; undoEventId?: string }>;
  previewClubGameUndo: (eventId: string) => Promise<ClubUndoPreview | null>;
  undoClubGameChange: (
    eventId: string,
    forceDelete?: boolean,
  ) => Promise<ClubUndoResult>;
  redoClubGameChange: (
    eventId: string,
  ) => Promise<{ succeeded: boolean; undoEventId?: string }>;
}

export type ClubUndoPreview = CycleUndoPreview;

interface ClubUndoResult {
  succeeded: boolean;
  redoEventId?: string;
  previousUndoEventId?: string;
  redoExpiresAt?: string;
}

const AccountContext = createContext<AccountContextValue | null>(null);
const AppContext = createContext<AppContextValue | null>(null);

type AppStore = {
  value: AppContextValue;
  subscribe: (listener: () => void) => () => void;
  publish: (value: AppContextValue) => void;
};

function createAppStore(initial: AppContextValue): AppStore {
  const listeners = new Set<() => void>();
  const store: AppStore = {
    value: initial,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(value) {
      if (store.value === value) return;
      store.value = value;
      listeners.forEach((listener) => listener());
    },
  };
  return store;
}

const AppStoreContext = createContext<AppStore | null>(null);

function createPicker<K extends keyof AppContextValue>(store: AppStore, keys: K[]) {
  let last: Pick<AppContextValue, K> | null = null;
  return () => {
    const value = store.value;
    if (last && keys.every((key) => Object.is(last![key], value[key]))) return last;
    const next = {} as Pick<AppContextValue, K>;
    for (const key of keys) next[key] = value[key];
    last = next;
    return next;
  };
}
const MONTH_STORAGE_PREFIX = "clube-do-jogo:selected-month:";
const DEMO_REWARD_STORAGE_KEY = "clube-do-jogo:demo-reward-seen:ori";
const ORI_REWARD_MONTH = "2026-07";
const isDemoEnvironment =
  !cfBackend &&
  (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const noSubscription = () => () => {};

function paintTheme(theme: ThemeId) {
  document.documentElement.dataset.theme = theme;
  const color = getComputedStyle(document.documentElement)
    .getPropertyValue("--background")
    .trim();
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", color);
}

const loadDemoData = () => import("@/lib/demo-data");

function demoRewardGrant(
  seen: boolean,
  cycle: ClubCycle,
  fallback: Pick<Game, "title" | "image_url">,
): RewardGrant {
  return {
    id: "demo-ori-reward",
    reward_id: "demo-ori-theme",
    granted_at: new Date().toISOString(),
    seen_at: seen ? new Date().toISOString() : null,
    reward: {
      id: "demo-ori-theme",
      club_month: ORI_REWARD_MONTH,
      code: `${ORI_REWARD_MONTH}-theme-ori`,
      kind: "theme",
      name: "Tema Bosque Luminoso",
      description:
        "Uma floresta noturna iluminada por espíritos e vida bioluminescente.",
      theme_id: "luminous-grove",
      image_url: null,
      cycle: {
        month: ORI_REWARD_MONTH,
        game: {
          title: cycle.game?.title || fallback.title,
          image_url: cycle.game?.image_url || fallback.image_url,
        },
      },
    },
  };
}

function getOperationError(result: unknown): unknown {
  if (!result || typeof result !== "object" || !("error" in result))
    return null;
  return (result as { error?: unknown }).error || null;
}

function readStoredMonth(clubId: string) {
  try {
    const raw = window.localStorage.getItem(MONTH_STORAGE_PREFIX + clubId);
    if (!raw) return null;
    const value = JSON.parse(raw) as { month?: unknown; activeMonth?: unknown };
    return typeof value.month === "string"
      ? {
          month: value.month,
          activeMonth:
            typeof value.activeMonth === "string" ? value.activeMonth : null,
        }
      : null;
  } catch {
    return null;
  }
}

function writeStoredMonth(
  clubId: string,
  month: string,
  activeMonth: string | null,
) {
  try {
    if (month === activeMonth)
      window.localStorage.removeItem(MONTH_STORAGE_PREFIX + clubId);
    else
      window.localStorage.setItem(
        MONTH_STORAGE_PREFIX + clubId,
        JSON.stringify({ month, activeMonth }),
      );
  } catch {
  }
}

function cyclesSignature(cycles: readonly ClubCycle[]) {
  return cycles
    .map(
      (cycle) =>
        `${cycle.id || ""}:${cycle.month}:${cycle.status}:${cycle.game_id}`,
    )
    .join("|");
}

type ClubState = { cycles: ClubCycle[]; voteLimit: number | null };
const CLUB_STATE_CACHE_PREFIX = "clube-do-jogo:club-state:";
const clubStateCache = new Map<string, { accountId: string; value: ClubState } | null>();

function readClubState(clubId: string, accountId: string): ClubState | null {
  let saved = clubStateCache.get(clubId);
  if (saved === undefined) {
    saved = readAccountCache<ClubState>(CLUB_STATE_CACHE_PREFIX + clubId);
    if (!Array.isArray(saved?.value.cycles)) saved = null;
    clubStateCache.set(clubId, saved);
  }
  return saved?.accountId === accountId ? saved.value : null;
}

function writeClubState(clubId: string, accountId: string, value: ClubState) {
  clubStateCache.set(clubId, { accountId, value });
  writeAccountCache(CLUB_STATE_CACHE_PREFIX + clubId, accountId, value);
}

function clearClubStateCache() {
  clubStateCache.clear();
  clearAccountCache(CLUB_STATE_CACHE_PREFIX);
}

function pickMonth(
  clubId: string,
  cycles: readonly ClubCycle[],
  current: string | null,
  previousActive: string | null,
) {
  const active = cycles.find((item) => item.status === "active") || null;
  const months = cycles.map((item) => item.month);
  if (current && months.includes(current) && current !== previousActive) return current;
  if (current === null) {
    const stored = readStoredMonth(clubId);
    return stored && months.includes(stored.month) && stored.activeMonth === (active?.month ?? null)
      ? stored.month
      : active?.month || months[0] || monthKey();
  }
  return active?.month || months[0] || monthKey();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { clubId, clubs, loading: clubsLoading } = useClub();
  const pathname = usePathname();
  const isDemo = isDemoEnvironment;
  const queryClient = useQueryClient();
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const knownIdentity = useRef<string | null | undefined>(isDemo ? "demo-user" : undefined);
  const [user, setUser] = useState<AccountContextValue["user"]>(
    isDemo ? { id: "demo-user", email: "artur@clubedojogo.com" } : null,
  );
  const [sessionKnown, setSessionKnown] = useState(isDemo);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [rewardGrants, setRewardGrants] = useState<RewardGrant[]>([]);
  const [productUpdate, setProductUpdate] = useState<ProductUpdateDigest | null>(null);
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void fetchProductUpdateHistory().then((history) => {
      if (!active) return;
      const digest = history && readProductUpdateDigest(history);
      if (digest && !digest.pending) markProductUpdateSeen(digest);
      setProductUpdate(digest);
    });
    return () => {
      active = false;
    };
  }, [signedIn]);
  const [operations, setOperations] = useState<{ id: string; label: string }[]>(
    [],
  );
  const { show: showToast, dismiss: dismissToast } = useToast();
  const toast = useMemo(() => ({ show: showToast, dismiss: dismissToast }), [dismissToast, showToast]);
  const userId = user?.id || null;
  const forceDefaultTheme =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_FORCE_DEFAULT_THEME === "true";

  const showError = useCallback(
    (value: unknown) => {
      console.error("[clube-do-jogo]", value);
      toast.show({ message: clubErrorMessage(value), tone: "error", duration: 5000 });
    },
    [toast],
  );

  const notify = useCallback((message: string) => void toast.show({ message, duration: 2600 }), [toast]);

  const runOperation = useCallback(
    async function runOperation<T>(
      label: string,
      operation: () => PromiseLike<T>,
    ) {
      const id = crypto.randomUUID();
      setOperations((current) => [...current, { id, label }]);
      try {
        const result = await operation();
        const error = getOperationError(result);
        if (error) showError(error);
        return result;
      } catch (error) {
        showError(error);
        throw error;
      } finally {
        setOperations((current) => current.filter((item) => item.id !== id));
      }
    },
    [showError],
  );

  const runOptimistic = useCallback(
    async (
      label: string,
      apply: () => void,
      rollback: () => void,
      operation: () => PromiseLike<unknown>,
    ) => {
      const id = crypto.randomUUID();
      apply();
      setOperations((current) => [...current, { id, label }]);
      try {
        const result = await operation();
        const error = getOperationError(result);
        if (error) throw error;
        return true;
      } catch (error) {
        rollback();
        showError(error);
        return false;
      } finally {
        setOperations((current) => current.filter((item) => item.id !== id));
      }
    },
    [showError],
  );

  const fetchProfile = useCallback(async (id: string) => {
    const data = await readAccountProfile(createDataPort().database, id);
    if (data) setProfile(data);
  }, []);

  const fetchRewards = useCallback(
    async (id: string) => {
      if (isDemo) return;
      setRewardGrants(await fetchRewardGrants(createDataPort().database, id));
    },
    [isDemo],
  );

  useAccountRatingScale(isDemo ? null : userId);

  useEffect(() => {
    if (!isDemo) return;
    let alive = true;
    void loadDemoData().then(({ demoProfiles }) => {
      if (alive) setProfile((current) => current || demoProfiles[0]);
    });
    return () => {
      alive = false;
    };
  }, [isDemo]);

  const reportUnavailable = useEffectEvent((error: unknown) => {
    setSessionKnown(true);
    setSessionUnavailable(true);
    if (user) {
      holdQueries(true);
      return;
    }
    if (showsSessionRetry(pathname, isRememberedMember())) return;
    toast.show({
      message: authMessage(error, "Não foi possível restaurar sua sessão."),
      tone: "error",
      duration: 5000,
      action: { label: SESSION_RETRY.action, onAction: () => void retryWebSession() },
    });
  });

  useEffect(() => {
    if (isDemo) return;
    const apply = (event: string, next: AccountContextValue["user"]) => {
      const nextId = next?.id ?? null;
      if (knownIdentity.current !== undefined && knownIdentity.current !== nextId) {
        clearPendingVoteEffects();
        dropQueries(queryClient);
        setSessionEpoch((epoch) => epoch + 1);
      }
      knownIdentity.current = nextId;
      holdQueries(false);
      setSessionKnown(true);
      setSessionUnavailable(false);
      setUser((current) => {
        if (!next) return null;
        if (current?.id === next.id && event !== "USER_UPDATED")
          return current;
        return next;
      });
      if (!next) {
        clearClubStateCache();
        setProfile(null);
        setRewardGrants([]);
      }
    };
    const stopWatching = watchWebSession((change) => {
      if (change.status === "known") {
        const { event, session } = change;
        rememberMember(Boolean(session));
        apply(event, session ? { id: session.userId, ...(session.email ? { email: session.email } : {}) } : null);
        return;
      }
      reportUnavailable(change.error);
    });
    return () => {
      stopWatching();
      holdQueries(false);
    };
  }, [isDemo, queryClient]);

  useEffect(() => {
    if (isDemo || !userId) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void Promise.all([fetchProfile(userId), fetchRewards(userId)]).catch(
        (error) => {
          if (alive) showError(error);
        },
      );
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [fetchProfile, fetchRewards, isDemo, showError, userId]);

  useEffect(() => {
    if (!isDemo && userId) void syncBrowserPush(userId);
  }, [isDemo, userId]);

  useEffect(() => {
    if (isDemo || !userId) return;
    return createDataPort().realtime.watch(
      [{ event: "INSERT", table: "user_reward_grants", filter: `user_id=eq.${userId}` }],
      { onChange: () => void fetchRewards(userId).catch(() => undefined) },
    );
  }, [fetchRewards, isDemo, userId]);

  useEffect(() => {
    if (forceDefaultTheme) return;
    const stored = resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
    if (isThemeId(stored)) queueMicrotask(() => setThemeState(stored));
    else if (stored) window.localStorage.removeItem(THEME_STORAGE_KEY);
  }, [forceDefaultTheme]);

  const updateProfile = useCallback(
    async (
      patch: Partial<
        Pick<Profile, "name" | "bio" | "avatar_url" | "avatar_crop">
      >,
    ) => {
      if (!user || !profile) return false;
      const previous = profile;
      const next = { ...profile, ...patch };
      if (isDemo) {
        setProfile(next);
        return true;
      }
      return runOptimistic(
        "Atualizando perfil…",
        () => setProfile(next),
        () => setProfile(previous),
        () => patchAccountProfile(createDataPort().database, user.id, patch),
      );
    },
    [isDemo, profile, runOptimistic, user],
  );

  const profileOnScreen = profileInPath(pathname);
  const profileId = profileOnScreen === OWN_PROFILE ? userId : profileOnScreen;
  const catalogEdge = catalogVisitorEdge({ sessionKnown, userId, clubId, isDemo });
  const dataClient = useMemo(
    () => createDataClient({
      port: createDataPort(clubId),
      api: webApiTransport(catalogEdge),
      rankingFormula: ACTIVE_RANKING_FORMULA,
      clubId,
      localCatalog: clientLocalDevelopment() && process.env.NEXT_PUBLIC_LOCAL_CATALOG_FULLSTACK === "true",
    }),
    [catalogEdge, clubId],
  );
  const clientSession = useMemo<ClientSession>(
    () => ({
      ready: sessionKnown,
      userId,
      isDemo,
      sessionEpoch,
      dataClient,
      dataPort: (id) => (isDemo ? null : createDataPort(id)),
      newId: () => crypto.randomUUID(),
      notify: { show: (next) => void toast.show(next), dismiss: () => toast.dismiss() },
    }),
    [dataClient, isDemo, sessionEpoch, sessionKnown, toast, userId],
  );
  useEffect(() => {
    if (isDemo || !sessionKnown || !userId) return;
    return startQueryPersistence(queryClient, { userId, isDemo: false, sessionEpoch });
  }, [isDemo, queryClient, sessionEpoch, sessionKnown, userId]);
  const clubList = clubsLoading ? null : clubs.map((club) => club.id).join(",");
  const seenClubList = useRef<string | null>(null);
  useEffect(() => {
    if (clubList === null) return;
    const seen = seenClubList.current;
    seenClubList.current = clubList;
    if (seen !== null && seen !== clubList) void queryClient.invalidateQueries({ queryKey: keys.clubCards(clientSession) });
  }, [clientSession, clubList, queryClient]);
  const profileCard = useQuery(publicProfileQuery(clientSession, profileId ?? ""));
  const bootTheme = useSyncExternalStore(
    noSubscription,
    () => bootProfileTheme(profileOnScreen),
    () => null,
  );
  const profileTheme =
    !profileOnScreen || forceDefaultTheme
      ? null
      : profileCard.data === undefined
        ? bootTheme
        : resolveTheme(profileCard.data?.profile_theme);
  const paintedProfileTheme = useRef<ThemeId | null>(null);
  const paintOwnOrProfile = useEffectEvent((next: ThemeId | null) => {
    if (next === paintedProfileTheme.current) return;
    paintedProfileTheme.current = next;
    paintTheme(next ?? resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY)) ?? DEFAULT_THEME);
  });
  useLayoutEffect(() => paintOwnOrProfile(profileTheme), [profileTheme]);
  const knownProfileTheme = profileOnScreen && profileCard.data !== undefined ? resolveTheme(profileCard.data?.profile_theme) : undefined;
  useEffect(() => {
    if (profileOnScreen && knownProfileTheme !== undefined) document.cookie = profileThemeCookie(profileOnScreen, knownProfileTheme);
  }, [knownProfileTheme, profileOnScreen]);

  const setTheme = useCallback(
    (value: ThemeId) => {
      if (forceDefaultTheme) return;
      setThemeState(value);
      window.localStorage.setItem(THEME_STORAGE_KEY, value);
      if (!profileTheme) paintTheme(value);
    },
    [forceDefaultTheme, profileTheme],
  );

  const acknowledgeReward = useCallback(
    async (grantId: string) => {
      if (isDemo) {
        window.sessionStorage.setItem(DEMO_REWARD_STORAGE_KEY, "true");
        setRewardGrants((current) =>
          markRewardGrantSeen(current, grantId, new Date().toISOString()),
        );
        return;
      }
      try {
        await acknowledgeRewardGrant(createDataPort().database, grantId);
      } catch (error) {
        showError(error);
        return;
      }
      setRewardGrants((current) =>
        markRewardGrantSeen(current, grantId, new Date().toISOString()),
      );
    },
    [isDemo, showError],
  );

  const signOut = useCallback(async () => {
    if (!isDemo && userId) {
      const notes = await import("@/lib/notes-sync")
        .then(({ clearSyncedLocalNotes }) => clearSyncedLocalNotes(userId))
        .catch(() => null);
      if (notes?.unsynced)
        notify(
          notes.unsynced === 1
            ? "1 anotação ainda não enviada continua salva neste aparelho até ser sincronizada."
            : `${notes.unsynced} anotações ainda não enviadas continuam salvas neste aparelho até serem sincronizadas.`,
        );
    }
    clearPendingVoteEffects();
    dropQueries(queryClient);
    if (isDemo) resetDemoSession(dataClient);
    setSessionEpoch((epoch) => epoch + 1);
    clearClubStateCache();
    if (!isDemo)
      await runOperation("Saindo da conta…", async () => {
        await releaseBrowserPush();
        return signOutOfWeb();
      });
  }, [dataClient, isDemo, notify, queryClient, runOperation, userId]);

  const refreshProfile = useCallback(async () => {
    if (userId && !isDemo) await fetchProfile(userId);
  }, [fetchProfile, isDemo, userId]);

  const unlockedThemeIds = useMemo(() => {
    const ids = rewardGrants
      .filter(
        (grant) =>
          grant.reward.kind === "theme" && isThemeId(grant.reward.theme_id),
      )
      .map((grant) => grant.reward.theme_id as ThemeId);
    const unlockAll =
      isDemo ||
      (clientLocalDevelopment() &&
        process.env.NEXT_PUBLIC_UNLOCK_ALL_THEMES === "true");
    if (unlockAll) ids.push(...REWARD_THEME_IDS);
    return Array.from(new Set(ids));
  }, [isDemo, rewardGrants]);
  const pendingReward = nextUnseenRewardGrant(rewardGrants);

  const account = useMemo<AccountContextValue>(
    () => ({
      user,
      profile,
      isDemo,
      theme: profileTheme ?? theme,
      ownTheme: theme,
      unlockedThemeIds,
      setTheme,
      signOut,
      refreshProfile,
      updateProfile,
      runOperation,
      runOptimistic,
      notify,
      showError,
      sessionKnown,
      sessionUnavailable,
      productUpdate,
    }),
    [
      isDemo,
      productUpdate,
      notify,
      profile,
      profileTheme,
      refreshProfile,
      runOperation,
      runOptimistic,
      sessionKnown,
      sessionUnavailable,
      setTheme,
      showError,
      signOut,
      theme,
      unlockedThemeIds,
      updateProfile,
      user,
    ],
  );

  const operationLabel = operations.at(-1)?.label;
  useEffect(() => {
    if (!operationLabel) return;
    const id = showToast({ message: operationLabel, busy: true });
    return () => dismissToast(id);
  }, [dismissToast, operationLabel, showToast]);

  return (
    <ClientProvider value={clientSession}>
    <AccountContext.Provider value={account}>
      <ClubStateProvider
        key={`${userId || "anonymous"}:${clubId || "personal"}`}
        setRewardGrants={setRewardGrants}
      >
        {children}
      </ClubStateProvider>
      {user && sessionKnown && productUpdate && pathname !== "/verificar" && (
        <WhenEngaged now={productUpdate.pending || linksToProductUpdate()}>
          <ProductUpdateDialog digest={productUpdate} />
        </WhenEngaged>
      )}
      {clubId && pendingReward && (
        <RewardCelebration
          key={pendingReward.id}
          grant={pendingReward}
          onAcknowledge={() => acknowledgeReward(pendingReward.id)}
          onUseTheme={async (themeId) => {
            if (isThemeId(themeId)) setTheme(themeId);
            await acknowledgeReward(pendingReward.id);
          }}
        />
      )}
    </AccountContext.Provider>
    </ClientProvider>
  );
}

function ClubStateProvider({
  children,
  setRewardGrants,
}: {
  children: React.ReactNode;
  setRewardGrants: React.Dispatch<React.SetStateAction<RewardGrant[]>>;
}) {
  const account = useContext(AccountContext)!;
  const { user, isDemo, runOptimistic, showError, sessionKnown, sessionUnavailable } = account;
  const { clubId, club, loading: clubsLoading } = useClub();
  const pathname = usePathname();
  const session = useClientSession();
  const { dataClient } = session;
  const queryClient = useQueryClient();
  const port = useMemo(() => createDataPort(clubId), [clubId]);
  const userId = user?.id || null;
  const [cached] = useState(() => {
    const snapshot = clubId && userId && !isDemo ? readClubState(clubId, userId) : null;
    return snapshot && clubId ? { ...snapshot, month: pickMonth(clubId, snapshot.cycles, null, null) } : null;
  });
  const [cycles, setCycles] = useState<ClubCycle[]>(cached?.cycles ?? []);
  const [clubLoaded, setClubLoaded] = useState(!clubId || Boolean(cached?.cycles.length));
  const [readFailed, setReadFailed] = useState(false);
  const [selectedMonth, setSelectedMonthState] = useState<string | null>(cached?.month ?? null);
  const [clubRevision, setClubRevision] = useState(0);
  const [voteLimit, setVoteLimit] = useState<number | null>(cached?.voteLimit ?? null);
  const signature = useRef<string | null>(cached ? cyclesSignature(cached.cycles) : null);
  const selectedRef = useRef<string | null>(cached?.month ?? null);
  const activeMonthRef = useRef<string | null>(
    cached?.cycles.find((item) => item.status === "active")?.month ?? null,
  );
  const demoClubUndos = useRef(
    new Map<
      string,
      {
        beforeCycles: ClubCycle[];
        beforeMonth: string;
        afterCycles: ClubCycle[];
        afterMonth: string;
        previousEventId?: string;
        revertedAt?: number;
      }
    >(),
  );
  const demoLatestClubEvent = useRef<string | undefined>(undefined);

  const applyCycles = useCallback(
    (nextCycles: ClubCycle[]) => {
      if (!clubId) return;
      const active = nextCycles.find((item) => item.status === "active") || null;
      const nextMonth = pickMonth(clubId, nextCycles, selectedRef.current, activeMonthRef.current);
      const nextSignature = cyclesSignature(nextCycles);
      if (signature.current !== null && signature.current !== nextSignature)
        setClubRevision((value) => value + 1);
      signature.current = nextSignature;
      activeMonthRef.current = active?.month || null;
      selectedRef.current = nextMonth;
      setCycles(nextCycles);
      setReadFailed(false);
      setSelectedMonthState(nextMonth);
    },
    [clubId],
  );

  const currentSession = useRef<typeof session | null>(null);
  useEffect(() => {
    currentSession.current = session;
    return () => {
      currentSession.current = null;
    };
  }, [session]);

  const fetchClubState = useCallback(async () => {
    if (!clubId) return;
    if (isDemo) {
      applyCycles(demoClubCycles());
      setVoteLimit(DEMO_VOTE_LIMIT);
      return;
    }
    const [cycleState, nextLimit] = await Promise.all([
      dataClient.readCycles(false).catch((error: unknown) => {
        if (currentSession.current === session) setReadFailed(true);
        throw error;
      }),
      readClubVoteLimit(port.database, clubId).catch(() => null),
    ]);
    if (currentSession.current !== session) return;
    const nextCycles = cycleState.cycles;
    queryClient.setQueryData(keys.cycles(session), cycleState);
    applyCycles(nextCycles);
    setVoteLimit(nextLimit);
    if (userId) writeClubState(clubId, userId, { cycles: nextCycles, voteLimit: nextLimit });
  }, [applyCycles, clubId, dataClient, isDemo, port, queryClient, session, userId]);

  useEffect(() => {
    if (!clubId || !userId || sessionUnavailable) return;
    let alive = true;
    void Promise.resolve()
      .then(fetchClubState)
      .catch((error) => {
        if (alive) showError(error);
      })
      .finally(() => {
        if (alive) setClubLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [clubId, fetchClubState, sessionUnavailable, showError, userId]);

  useEffect(() => {
    if (isDemo || !clubId || !userId) return;
    return port.realtime.watch(
      [{ event: "*", table: "club_cycles", filter: `club_id=eq.${clubId}` }],
      { onChange: () => void fetchClubState().catch(() => {}) },
    );
  }, [clubId, isDemo, port, fetchClubState, userId]);

  useEffect(() => {
    if (!isDemo || !userId) return;
    const rewardCycle = cycles.find(
      (cycle) => cycle.month === ORI_REWARD_MONTH,
    );
    if (rewardCycle?.status !== "closed") return;
    let alive = true;
    void loadDemoData().then(({ demoGames, demoProgress }) => {
      if (!alive) return;
      const eligible = demoProgress.some(
        (progress) =>
          progress.user_id === userId &&
          progress.game_id === rewardCycle.game_id &&
          progress.status === "finished",
      );
      const seen =
        window.sessionStorage.getItem(DEMO_REWARD_STORAGE_KEY) === "true";
      setRewardGrants(
        eligible ? [demoRewardGrant(seen, rewardCycle, demoGames[0])] : [],
      );
    });
    return () => {
      alive = false;
    };
  }, [cycles, isDemo, setRewardGrants, userId]);

  const seenRevision = useRef(clubRevision);
  useEffect(() => {
    if (seenRevision.current === clubRevision) return;
    seenRevision.current = clubRevision;
    void queryClient.invalidateQueries({ queryKey: keys.club(session) });
  }, [clubRevision, queryClient, session]);

  const activeCycle = cycles.find((item) => item.status === "active") || null;
  const cyclesFailed = readFailed && cycles.length === 0;
  const month = selectedMonth || activeCycle?.month || monthKey();
  const availableMonths = useMemo(
    () => (cycles.length ? cycles.map((item) => item.month) : [month]),
    [cycles, month],
  );

  const setSelectedMonth = useCallback(
    (value: string) => {
      if (!clubId || !cycles.some((item) => item.month === value)) return;
      selectedRef.current = value;
      setSelectedMonthState(value);
      writeStoredMonth(clubId, value, activeMonthRef.current);
    },
    [clubId, cycles],
  );

  const setClubGame = useCallback(
    async (game: Game, mode: "current" | "next") => {
      const previousCycles = cycles;
      const previousMonth = month;
      const active = cycles.find((item) => item.status === "active") || null;
      const targetMonth =
        mode === "next"
          ? shiftMonth(active?.month || monthKey(), 1)
          : active?.month || monthKey();
      const optimisticCycles =
        mode === "next" && active
          ? [
              {
                month: targetMonth,
                game_id: game.id,
                status: "active" as const,
                started_at: new Date().toISOString(),
                game,
              },
              ...cycles.map((item) =>
                item.status === "active"
                  ? {
                      ...item,
                      status: "closed" as const,
                      closed_at: new Date().toISOString(),
                    }
                  : item,
              ),
            ]
          : active
            ? cycles.map((item) =>
                item.status === "active"
                  ? { ...item, game_id: game.id, game }
                  : item,
              )
            : [
                {
                  month: targetMonth,
                  game_id: game.id,
                  status: "active" as const,
                  started_at: new Date().toISOString(),
                  game,
                },
                ...cycles,
              ];
      const show = (nextCycles: ClubCycle[], nextMonth: string) => {
        setCycles(nextCycles);
        selectedRef.current = nextMonth;
        activeMonthRef.current =
          nextCycles.find((item) => item.status === "active")?.month || null;
        setSelectedMonthState(nextMonth);
        if (clubId) writeStoredMonth(clubId, nextMonth, activeMonthRef.current);
        setClubRevision((current) => current + 1);
      };
      const apply = () => show(optimisticCycles, targetMonth);
      const rollback = () => show(previousCycles, previousMonth);
      if (isDemo) {
        for (const [eventId, undo] of demoClubUndos.current)
          if (undo.revertedAt) demoClubUndos.current.delete(eventId);
        const undoEventId = `demo-cycle-${crypto.randomUUID()}`;
        demoClubUndos.current.set(undoEventId, {
          beforeCycles: previousCycles,
          beforeMonth: previousMonth,
          afterCycles: optimisticCycles,
          afterMonth: targetMonth,
          previousEventId: demoLatestClubEvent.current,
        });
        demoLatestClubEvent.current = undoEventId;
        apply();
        return { succeeded: true, undoEventId };
      }
      let rpcUndoEventId: string | undefined;
      const succeeded = await runOptimistic(
        mode === "next"
          ? "Iniciando novo ciclo…"
          : active
            ? "Trocando jogo do ciclo…"
            : "Criando ciclo…",
        apply,
        rollback,
        async () => {
          ({ undoEventId: rpcUndoEventId } = await setScopedClubGame(port.database, {
            clubId: clubId!,
            gameId: game.id,
            mode,
          }));
        },
      );
      if (succeeded) {
        await fetchClubState().catch(showError);
        void apiFetch("/api/push/club-game", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clubId, gameId: game.id, month: targetMonth }),
        }).catch(() => undefined);
        if (mode === "next" && active?.month) {
          void apiFetch("/api/push/rewards", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clubId, clubMonth: active.month }),
          }).catch(() => undefined);
        }
      }
      return { succeeded, undoEventId: rpcUndoEventId };
    },
    [
      clubId,
      cycles,
      fetchClubState,
      isDemo,
      month,
      port,
      runOptimistic,
      showError,
    ],
  );

  const previewClubGameUndo = useCallback(
    async (eventId: string): Promise<ClubUndoPreview | null> => {
      if (isDemo) {
        const undo = demoClubUndos.current.get(eventId);
        return undo
          ? {
              event_id: eventId,
              cycle_month: undo.afterMonth,
              action: "created",
              comments: 0,
              reactions: 0,
              votes: 0,
              ranking_rows: 0,
              progress_snapshots: 0,
              note_snapshots: 0,
              reward_grants: 0,
            }
          : null;
      }
      try {
        return await previewCycleUndo(port.database, eventId);
      } catch (error) {
        showError(error);
        return null;
      }
    },
    [isDemo, port, showError],
  );

  const restoreDemo = useCallback(
    (nextCycles: ClubCycle[], nextMonth: string) => {
      setCycles(nextCycles);
      selectedRef.current = nextMonth;
      activeMonthRef.current =
        nextCycles.find((item) => item.status === "active")?.month || null;
      setSelectedMonthState(nextMonth);
      setClubRevision((current) => current + 1);
    },
    [],
  );

  const undoClubGameChange = useCallback(
    async (eventId: string, forceDelete = false): Promise<ClubUndoResult> => {
      const demoUndo = demoClubUndos.current.get(eventId);
      if (isDemo && demoUndo) {
        restoreDemo(demoUndo.beforeCycles, demoUndo.beforeMonth);
        demoUndo.revertedAt = Date.now();
        demoLatestClubEvent.current = demoUndo.previousEventId;
        return {
          succeeded: true,
          redoEventId: eventId,
          previousUndoEventId: demoUndo.previousEventId,
          redoExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        };
      }
      let rpcRedoEventId: string | undefined;
      let rpcPreviousUndoEventId: string | undefined;
      let rpcRedoExpiresAt: string | undefined;
      const succeeded = await runOptimistic(
        "Revertendo decisão do ciclo…",
        () => undefined,
        () => undefined,
        async () => {
          ({
            redoEventId: rpcRedoEventId,
            previousUndoEventId: rpcPreviousUndoEventId,
            redoExpiresAt: rpcRedoExpiresAt,
          } = await undoCycleChange(port.database, eventId, forceDelete));
        },
      );
      if (succeeded) await fetchClubState().catch(showError);
      return {
        succeeded,
        redoEventId: rpcRedoEventId,
        previousUndoEventId: rpcPreviousUndoEventId,
        redoExpiresAt: rpcRedoExpiresAt,
      };
    },
    [fetchClubState, isDemo, port, restoreDemo, runOptimistic, showError],
  );

  const redoClubGameChange = useCallback(
    async (eventId: string) => {
      const demoUndo = demoClubUndos.current.get(eventId);
      if (
        isDemo &&
        demoUndo?.revertedAt &&
        Date.now() - demoUndo.revertedAt <= 5 * 60_000
      ) {
        restoreDemo(demoUndo.afterCycles, demoUndo.afterMonth);
        delete demoUndo.revertedAt;
        demoLatestClubEvent.current = eventId;
        return { succeeded: true, undoEventId: eventId };
      }
      let undoEventId: string | undefined;
      const succeeded = await runOptimistic(
        "Refazendo decisão do ciclo…",
        () => undefined,
        () => undefined,
        async () => {
          ({ undoEventId } = await redoCycleChange(port.database, eventId));
        },
      );
      if (succeeded) await fetchClubState().catch(showError);
      return { succeeded, undoEventId };
    },
    [fetchClubState, isDemo, port, restoreDemo, runOptimistic, showError],
  );

  const role: AppRole =
    club?.role === "owner" || club?.role === "admin" ? "admin" : "member";
  const isClubRoute = pathname.startsWith("/c/");
  const authLoading =
    !sessionKnown ||
    (Boolean(user) &&
      ((isClubRoute && clubsLoading) || (Boolean(clubId) && !clubLoaded)));

  const value = useMemo<AppContextValue>(
    () => ({
      ...account,
      dataClient,
      authLoading,
      role,
      isAdmin: role === "admin",
      selectedMonth: month,
      availableMonths,
      cycles,
      activeCycle,
      cyclesFailed,
      clubRevision,
      isHistorical: Boolean(clubId) && month !== activeCycle?.month,
      voteLimit,
      setSelectedMonth,
      refreshClubState: fetchClubState,
      setClubGame,
      previewClubGameUndo,
      undoClubGameChange,
      redoClubGameChange,
    }),
    [
      account,
      activeCycle,
      authLoading,
      availableMonths,
      clubId,
      dataClient,
      clubRevision,
      cycles,
      cyclesFailed,
      fetchClubState,
      month,
      previewClubGameUndo,
      redoClubGameChange,
      role,
      setClubGame,
      setSelectedMonth,
      undoClubGameChange,
      voteLimit,
    ],
  );

  // eslint-disable-next-line react-hooks/refs
  const [store] = useState(() => createAppStore(value));
  useLayoutEffect(() => store.publish(value), [store, value]);

  return (
    <AppStoreContext.Provider value={store}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </AppStoreContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp precisa estar dentro de AppProvider.");
  return value;
}

export function useAppPick<K extends keyof AppContextValue>(...keys: K[]): Pick<AppContextValue, K> {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error("useAppPick precisa estar dentro de AppProvider.");
  const signature = keys.join(",");
  const getSnapshot = useMemo(() => createPicker(store, signature.split(",") as K[]), [store, signature]);
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
