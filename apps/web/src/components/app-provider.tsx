"use client";

import type { TablesUpdate } from "@clube-do-jogo/data";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { clearQueryCache } from "@/hooks/use-stale-query";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { subscribeChannel } from "@/lib/realtime";
import { apiFetch } from "@/lib/api-client";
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
  THEME_STORAGE_KEY,
  type ThemeId,
} from "@/lib/themes";
import { clubErrorMessage } from "@/lib/club-errors";
import { releaseBrowserPush } from "@/lib/push-client";
import { RewardCelebration } from "./reward-celebration";
import { ProductUpdateDialog } from "./product-update-dialog";
import { fetchLatestProductUpdate } from "@/lib/product-update-release";
import type { ProductUpdate } from "@clube-do-jogo/domain";
import { useClub } from "./club-provider";
import { useToast } from "./ui/toast";
import { clientLocalDevelopment } from "@/lib/local-preview";

interface AccountContextValue {
  user: User | { id: string; email?: string } | null;
  profile: Profile | null;
  isDemo: boolean;
  theme: ThemeId;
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
  /** Shows an error toast with a member-friendly Portuguese message. */
  showError: (error: unknown) => void;
  /** The local session was read (the user may still be null: signed out). */
  sessionKnown: boolean;
  productUpdate: ProductUpdate | null;
}

interface AppContextValue extends AccountContextValue {
  /**
   * True until the session is known and, inside a club, until the club's cycles are loaded.
   * Pages render only after this, so they never see a placeholder month.
   */
  authLoading: boolean;
  role: AppRole;
  isAdmin: boolean;
  selectedMonth: string;
  availableMonths: string[];
  cycles: ClubCycle[];
  activeCycle: ClubCycle | null;
  /** Bumped only when the club's cycles actually change (e.g. an admin starts a new cycle). */
  clubRevision: number;
  isHistorical: boolean;
  /** How many "Jogaria" votes a member may cast per cycle in this club (null = unknown). */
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

export interface ClubUndoPreview {
  event_id: string;
  cycle_month: string;
  action: "created" | "game_changed";
  comments: number;
  reactions: number;
  votes: number;
  ranking_rows: number;
  progress_snapshots: number;
  note_snapshots: number;
  reward_grants: number;
  blocked?: boolean;
}

interface ClubUndoResult {
  succeeded: boolean;
  redoEventId?: string;
  previousUndoEventId?: string;
  redoExpiresAt?: string;
}

const AccountContext = createContext<AccountContextValue | null>(null);
const AppContext = createContext<AppContextValue | null>(null);
const MONTH_STORAGE_PREFIX = "clube-do-jogo:selected-month:";
const DEMO_REWARD_STORAGE_KEY = "clube-do-jogo:demo-reward-seen:ori";
const ORI_REWARD_MONTH = "2026-07";
const isDemoEnvironment =
  !process.env.NEXT_PUBLIC_SUPABASE_URL ||
  !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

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

/** Supabase calls resolve with `{ error }`; keep the original object (code, hint, details). */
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
    // Private mode or blocked storage: the choice simply is not remembered.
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

/**
 * The cycles of each club the person opened, kept in memory and in sessionStorage (this tab only), the way
 * club-provider keeps the club list. Coming back to a club (from a personal tab, or after a reload) renders
 * its cycle at once; the fresh state is fetched in the background and replaces it. Entries carry the account
 * id and are ignored for any other account; signing out clears them.
 */
type ClubStateSnapshot = { accountId: string; cycles: ClubCycle[]; voteLimit: number | null };
const CLUB_STATE_CACHE_PREFIX = "clube-do-jogo:club-state:";
const clubStateCache = new Map<string, ClubStateSnapshot | null>();

function readClubState(clubId: string, accountId: string): ClubStateSnapshot | null {
  let snapshot = clubStateCache.get(clubId);
  if (snapshot === undefined) {
    try {
      const value = JSON.parse(
        sessionStorage.getItem(CLUB_STATE_CACHE_PREFIX + clubId) || "null",
      ) as ClubStateSnapshot | null;
      snapshot = value && typeof value.accountId === "string" && Array.isArray(value.cycles) ? value : null;
    } catch {
      snapshot = null;
    }
    clubStateCache.set(clubId, snapshot);
  }
  return snapshot?.accountId === accountId ? snapshot : null;
}

function writeClubState(clubId: string, snapshot: ClubStateSnapshot) {
  clubStateCache.set(clubId, snapshot);
  try {
    sessionStorage.setItem(CLUB_STATE_CACHE_PREFIX + clubId, JSON.stringify(snapshot));
  } catch {
    // Blocked or full storage: the cycles are simply fetched again after a reload.
  }
}

function clearClubStateCache() {
  clubStateCache.clear();
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(CLUB_STATE_CACHE_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Nothing to clear.
  }
}

/** The month a club opens on, given its cycles and what was selected before (see `applyCycles`). */
function pickMonth(
  clubId: string,
  cycles: readonly ClubCycle[],
  current: string | null,
  previousActive: string | null,
) {
  const active = cycles.find((item) => item.status === "active") || null;
  const months = cycles.map((item) => item.month);
  // An explicitly chosen past cycle stays selected.
  if (current && months.includes(current) && current !== previousActive) return current;
  if (current === null) {
    // First load: a stored choice counts only while the same cycle is still active,
    // otherwise everyone opens the club on the open cycle.
    const stored = readStoredMonth(clubId);
    return stored && months.includes(stored.month) && stored.activeMonth === (active?.month ?? null)
      ? stored.month
      : active?.month || months[0] || monthKey();
  }
  // The member was on the open cycle (or on one that no longer exists): follow the
  // club to its current cycle, e.g. after an admin starts the next one.
  return active?.month || months[0] || monthKey();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { clubId } = useClub();
  const pathname = usePathname();
  const isDemo = isDemoEnvironment;
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const [user, setUser] = useState<AccountContextValue["user"]>(
    isDemo ? { id: "demo-user", email: "artur@clubedojogo.com" } : null,
  );
  const [sessionKnown, setSessionKnown] = useState(isDemo);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [rewardGrants, setRewardGrants] = useState<RewardGrant[]>([]);
  const [productUpdate, setProductUpdate] = useState<ProductUpdate | null>(null);
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void fetchLatestProductUpdate().then((update) => {
      if (active) setProductUpdate(update);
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

  // Account-level data: fetched once per signed-in user, not per club or per auth event.
  const fetchProfile = useCallback(async (id: string) => {
    const { data, error } = await createClient()
      .from("profiles")
      .select("id,name,avatar_url,avatar_crop,bio,created_at")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (data) setProfile(data as Profile);
  }, []);

  const fetchRewards = useCallback(
    async (id: string) => {
      if (isDemo) return;
      const { data, error } = await createClient()
        .from("user_reward_grants")
        .select(
          "id, reward_id, granted_at, seen_at, reward:club_rewards(id, club_month, code, kind, name, description, theme_id, image_url, cycle:club_cycles(month, game:games(title, image_url)))",
        )
        .eq("user_id", id)
        .order("granted_at", { ascending: false });
      if (error) throw error;
      setRewardGrants((data || []) as unknown as RewardGrant[]);
    },
    [isDemo],
  );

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

  // Session: INITIAL_SESSION delivers the stored session (no network). SIGNED_IN on every tab
  // focus and the hourly TOKEN_REFRESHED keep the same user and must not refetch anything.
  useEffect(() => {
    if (isDemo) return;
    const { data: listener } = createClient().auth.onAuthStateChange(
      (event, session) => {
        const next = session?.user ?? null;
        setSessionKnown(true);
        setUser((current) => {
          if (!next) return null;
          if (current?.id === next.id && event !== "USER_UPDATED")
            return current;
          return next;
        });
        if (!next) {
          clearQueryCache();
          clearClubStateCache();
          setProfile(null);
          setRewardGrants([]);
        }
      },
    );
    return () => listener.subscription.unsubscribe();
  }, [isDemo]);

  useEffect(() => {
    if (isDemo || !userId) return;
    let alive = true;
    // Deferred so Supabase calls never run inside the auth callback's lock.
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
    if (isDemo || !userId) return;
    const client = createClient();
    const unsubscribe = subscribeChannel(client, () =>
      client.channel(`reward-grants:${userId}`).on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "user_reward_grants",
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void fetchRewards(userId).catch(() => undefined);
        },
      ),
    );
    return () => {
      unsubscribe();
    };
  }, [fetchRewards, isDemo, userId]);

  // "Usar o tema do clube" applies only inside club routes (clubId comes from /c/<slug>): outside
  // them, personal screens show the person's own theme again.
  useEffect(() => {
    if (clubId || forceDefaultTheme) return;
    const personal = resolveTheme(window.localStorage.getItem(THEME_STORAGE_KEY)) || DEFAULT_THEME;
    if (document.documentElement.dataset.theme === personal) return;
    queueMicrotask(() => setThemeState(personal));
    document.documentElement.dataset.theme = personal;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [clubId, forceDefaultTheme]);

  useEffect(() => {
    if (!clubId || isDemo || forceDefaultTheme || !userId) return;
    let active = true;
    const apply = async () => {
      const [{ data: settings }, { data: preferences }] = await Promise.all([
        supabase
          .from("club_settings")
          .select("active_theme")
          .eq("club_id", clubId)
          .maybeSingle(),
        supabase
          .from("account_preferences")
          .select("use_club_theme")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);
      const chosen =
        preferences?.use_club_theme === false
          ? resolveTheme(localStorage.getItem(THEME_STORAGE_KEY))
          : resolveTheme(settings?.active_theme || null);
      if (active && chosen && !forceDefaultTheme) {
        setThemeState(chosen);
        document.documentElement.dataset.theme = chosen;
      }
    };
    const refreshTheme = () => void apply().catch(() => undefined);
    window.addEventListener("club-theme-updated", refreshTheme);
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(`club-theme:${clubId}`).on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "club_settings",
          filter: `club_id=eq.${clubId}`,
        },
        refreshTheme,
      ),
    );
    refreshTheme();
    return () => {
      active = false;
      window.removeEventListener("club-theme-updated", refreshTheme);
      unsubscribe();
    };
  }, [clubId, isDemo, supabase, forceDefaultTheme, userId]);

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
      // updated_at belongs to the database (trigger); members may only send these columns.
      return runOptimistic(
        "Atualizando perfil…",
        () => setProfile(next),
        () => setProfile(previous),
        () => createClient().from("profiles").update(patch as TablesUpdate<"profiles">).eq("id", user.id),
      );
    },
    [isDemo, profile, runOptimistic, user],
  );

  const setTheme = useCallback(
    (value: ThemeId) => {
      if (forceDefaultTheme) return;
      setThemeState(value);
      document.documentElement.dataset.theme = value;
      window.localStorage.setItem(THEME_STORAGE_KEY, value);
      const color = getComputedStyle(document.documentElement)
        .getPropertyValue("--background")
        .trim();
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", color);
    },
    [forceDefaultTheme],
  );

  const acknowledgeReward = useCallback(
    async (grantId: string) => {
      if (isDemo) {
        window.sessionStorage.setItem(DEMO_REWARD_STORAGE_KEY, "true");
        setRewardGrants((current) =>
          current.map((grant) =>
            grant.id === grantId
              ? { ...grant, seen_at: new Date().toISOString() }
              : grant,
          ),
        );
        return;
      }
      const result = await createClient().rpc("acknowledge_reward_grant", {
        target_grant_id: grantId,
      });
      const error = getOperationError(result);
      if (error) {
        showError(error);
        return;
      }
      setRewardGrants((current) =>
        current.map((grant) =>
          grant.id === grantId
            ? { ...grant, seen_at: new Date().toISOString() }
            : grant,
        ),
      );
    },
    [isDemo, showError],
  );

  const signOut = useCallback(async () => {
    if (!isDemo && userId) {
      // Notes already on the server are removed from this device; unsent ones stay here.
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
    clearQueryCache();
    clearClubStateCache();
    if (!isDemo)
      await runOperation("Saindo da conta…", async () => {
        // Every sign-out path stops this browser's web push while the session can still
        // delete the server row (idempotent; never throws).
        await releaseBrowserPush();
        return createClient().auth.signOut();
      });
  }, [isDemo, notify, runOperation, userId]);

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
    // Local demo mode (and the local full stack, by flag) exposes the reward themes for visual
    // review without changing reward availability for members anywhere else.
    const unlockAll =
      isDemo ||
      (clientLocalDevelopment() &&
        process.env.NEXT_PUBLIC_UNLOCK_ALL_THEMES === "true");
    if (unlockAll) ids.push("peaceful-island", "luminous-grove", "cosmic-campfire");
    return Array.from(new Set(ids));
  }, [isDemo, rewardGrants]);
  const pendingReward = rewardGrants.find((grant) => !grant.seen_at) || null;

  const account = useMemo<AccountContextValue>(
    () => ({
      user,
      profile,
      isDemo,
      theme,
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
      productUpdate,
    }),
    [
      isDemo,
      productUpdate,
      notify,
      profile,
      refreshProfile,
      runOperation,
      runOptimistic,
      sessionKnown,
      setTheme,
      showError,
      signOut,
      theme,
      unlockedThemeIds,
      updateProfile,
      user,
    ],
  );

  // "Salvando…": one toast while some operation runs. An error shown meanwhile replaces it and stays.
  const operationLabel = operations.at(-1)?.label;
  useEffect(() => {
    if (!operationLabel) return;
    const id = showToast({ message: operationLabel, busy: true });
    return () => dismissToast(id);
  }, [dismissToast, operationLabel, showToast]);

  return (
    <AccountContext.Provider value={account}>
      {/* Club state (and the page tree) restarts when the club changes; account data stays. */}
      <ClubStateProvider
        key={`${userId || "anonymous"}:${clubId || "personal"}`}
        setRewardGrants={setRewardGrants}
      >
        {children}
      </ClubStateProvider>
      {user && sessionKnown && productUpdate && pathname !== "/verificar" && (
        <ProductUpdateDialog update={productUpdate} />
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
  const { user, isDemo, runOptimistic, showError, sessionKnown } = account;
  const { clubId, club, loading: clubsLoading } = useClub();
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(clubId), [clubId]);
  const userId = user?.id || null;
  // What this tab already knows about the club (never read while the session is unknown, so the first
  // client render matches the server's).
  const [cached] = useState(() => {
    const snapshot = clubId && userId && !isDemo ? readClubState(clubId, userId) : null;
    return snapshot && clubId ? { ...snapshot, month: pickMonth(clubId, snapshot.cycles, null, null) } : null;
  });
  const [cycles, setCycles] = useState<ClubCycle[]>(cached?.cycles ?? []);
  const [clubLoaded, setClubLoaded] = useState(!clubId || Boolean(cached));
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
      setSelectedMonthState(nextMonth);
    },
    [clubId],
  );

  const fetchClubState = useCallback(async () => {
    if (!clubId) return;
    if (isDemo) {
      const { demoGames, demoMonths } = await loadDemoData();
      applyCycles(
        demoMonths.map((month, index) => ({
          month,
          game_id: "hades",
          status: index === 0 ? ("active" as const) : ("closed" as const),
          game: demoGames[0],
        })),
      );
      setVoteLimit(3);
      return;
    }
    const [cyclesResponse, capabilitiesResponse] = await Promise.all([
      supabase
        .from("club_cycles")
        .select(
          "id, month, game_id, status, started_at, ends_at, closed_at, selected_by, game:games (*)",
        )
        .order("month", { ascending: false }),
      supabase.rpc("club_capabilities", { target_club: clubId }),
    ]);
    if (cyclesResponse.error) throw cyclesResponse.error;
    const nextCycles = (cyclesResponse.data || []) as unknown as ClubCycle[];
    applyCycles(nextCycles);
    const limit = Number(
      (capabilitiesResponse.data as { max_votes_per_member?: unknown } | null)
        ?.max_votes_per_member,
    );
    const nextLimit = Number.isFinite(limit) && limit > 0 ? limit : null;
    setVoteLimit(nextLimit);
    if (userId) writeClubState(clubId, { accountId: userId, cycles: nextCycles, voteLimit: nextLimit });
  }, [applyCycles, clubId, isDemo, supabase, userId]);

  useEffect(() => {
    if (!clubId || !userId) return;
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
  }, [clubId, fetchClubState, showError, userId]);

  useEffect(() => {
    if (isDemo || !clubId || !userId) return;
    const unsubscribe = subscribeChannel(supabase, () =>
      supabase.channel(`cycles:${clubId}`).on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "club_cycles",
          filter: `club_id=eq.${clubId}`,
        },
        () => void fetchClubState().catch(() => {}),
      ),
    );
    return () => {
      unsubscribe();
    };
  }, [clubId, isDemo, supabase, fetchClubState, userId]);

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

  const activeCycle = cycles.find((item) => item.status === "active") || null;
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
          const result = await supabase.rpc("set_scoped_club_game", {
            target_club: clubId!,
            selected_game_id: game.id,
            mode,
          });
          rpcUndoEventId = (result.data as { undo_event_id?: string } | null)
            ?.undo_event_id;
          return result;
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
      runOptimistic,
      showError,
      supabase,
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
      const result = await supabase.rpc("scoped_cycle_undo_preview", {
        change_event_id: eventId,
      });
      const error = getOperationError(result);
      if (error) {
        showError(error);
        return null;
      }
      return result.data as ClubUndoPreview | null;
    },
    [isDemo, showError, supabase],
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
          const result = await supabase.rpc("scoped_cycle_undo", {
            change_event_id: eventId,
            force_delete: forceDelete,
          });
          const data = result.data as {
            redo_event_id?: string;
            previous_undo_event_id?: string;
            redo_expires_at?: string;
          } | null;
          rpcRedoEventId = data?.redo_event_id;
          rpcPreviousUndoEventId = data?.previous_undo_event_id;
          rpcRedoExpiresAt = data?.redo_expires_at;
          return result;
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
    [fetchClubState, isDemo, restoreDemo, runOptimistic, showError, supabase],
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
          const result = await supabase.rpc("scoped_cycle_redo", {
            change_event_id: eventId,
          });
          undoEventId = (result.data as { undo_event_id?: string } | null)
            ?.undo_event_id;
          return result;
        },
      );
      if (succeeded) await fetchClubState().catch(showError);
      return { succeeded, undoEventId };
    },
    [fetchClubState, isDemo, restoreDemo, runOptimistic, showError, supabase],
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
      authLoading,
      role,
      isAdmin: role === "admin",
      selectedMonth: month,
      availableMonths,
      cycles,
      activeCycle,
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
      clubRevision,
      cycles,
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

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp precisa estar dentro de AppProvider.");
  return value;
}
