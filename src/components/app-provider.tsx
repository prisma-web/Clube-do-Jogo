'use client';

import { apiFetch } from '@/lib/api-client';
import { fetchProductUpdateHistory, markProductUpdateSeen, readProductUpdateDigest } from '@/lib/product-update-release';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { ProductUpdateDigest } from '@clube-do-jogo/domain';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, CircleAlert, LoaderCircle, X } from 'lucide-react';
import { apiRoutes, type ApiRequestBody, type DataClient } from '@clube-do-jogo/data';
import { createClient } from '@/lib/supabase/client';
import { createWebDataClient } from '@/lib/data';
import { demoGames, demoMonths, demoProfiles, demoProgress } from '@/lib/demo-data';
import type { AppRole, ClubCycle, Game, Profile, RewardGrant } from '@/lib/types';
import { monthKey, shiftMonth } from '@/lib/utils';
import { DEFAULT_THEME, isThemeId, THEME_STORAGE_KEY, type ThemeId } from '@/lib/themes';
import { invalidateStaleQueries } from '@/hooks/use-stale-query';
import { RewardCelebration } from './reward-celebration';
import { ProductUpdateDialog } from './product-update-dialog';

interface AppContextValue {
  user: User | { id: string; email?: string } | null;
  profile: Profile | null;
  authLoading: boolean;
  isDemo: boolean;
  dataClient: DataClient;
  role: AppRole;
  isAdmin: boolean;
  selectedMonth: string;
  availableMonths: string[];
  cycles: ClubCycle[];
  activeCycle: ClubCycle | null;
  clubRevision: number;
  isHistorical: boolean;
  theme: ThemeId;
  unlockedThemeIds: ThemeId[];
  setSelectedMonth: (month: string) => void;
  setTheme: (theme: ThemeId) => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<Profile, 'name' | 'bio' | 'avatar_url' | 'avatar_crop'>>) => Promise<boolean>;
  refreshClubState: () => Promise<void>;
  setClubGame: (game: Game, mode: 'current' | 'next') => Promise<{ succeeded: boolean; undoEventId?: string }>;
  previewClubGameUndo: (eventId: string) => Promise<ClubUndoPreview | null>;
  undoClubGameChange: (eventId: string, forceDelete?: boolean) => Promise<ClubUndoResult>;
  redoClubGameChange: (eventId: string) => Promise<{ succeeded: boolean; undoEventId?: string }>;
  runOperation: <T>(label: string, operation: () => PromiseLike<T>) => Promise<T>;
  runOptimistic: (label: string, apply: () => void, rollback: () => void, operation: () => PromiseLike<unknown>) => Promise<boolean>;
  notify: (message: string) => void;
  productUpdate: ProductUpdateDigest | null;
}

export interface ClubUndoPreview {
  event_id: string;
  cycle_month: string;
  action: 'created' | 'game_changed';
  comments: number;
  reactions: number;
  votes: number;
  ranking_rows: number;
  progress_snapshots: number;
  note_snapshots: number;
  reward_grants: number;
}

interface ClubUndoResult {
  succeeded: boolean;
  redoEventId?: string;
  previousUndoEventId?: string;
  redoExpiresAt?: string;
}

const AppContext = createContext<AppContextValue | null>(null);
const MONTH_STORAGE_KEY = 'clube-do-jogo:selected-month';
const DEMO_REWARD_STORAGE_KEY = 'clube-do-jogo:demo-reward-seen:ori';
const ORI_REWARD_MONTH = '2026-07';

function demoRewardGrant(seen: boolean, cycle: ClubCycle): RewardGrant {
  return {
    id: 'demo-ori-reward',
    reward_id: 'demo-ori-theme',
    granted_at: new Date().toISOString(),
    seen_at: seen ? new Date().toISOString() : null,
    reward: {
      id: 'demo-ori-theme',
      club_month: ORI_REWARD_MONTH,
      code: `${ORI_REWARD_MONTH}-theme-ori`,
      kind: 'theme',
      name: 'Tema Floresta de Nibel',
      description: 'Uma floresta noturna iluminada por espíritos e vida bioluminescente.',
      theme_id: 'ori',
      image_url: null,
      cycle: {
        month: ORI_REWARD_MONTH,
        game: {
          title: cycle.game?.title || demoGames[0].title,
          image_url: cycle.game?.image_url || demoGames[0].image_url,
        },
      },
    },
  };
}

function getOperationError(result: unknown): Error | null {
  if (!result || typeof result !== 'object' || !('error' in result)) return null;
  const error = (result as { error?: unknown }).error;
  if (!error) return null;
  if (error instanceof Error) return error;
  if (typeof error === 'object' && error && 'message' in error) return new Error(String(error.message));
  return new Error(String(error));
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const isDemo = !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const supabase = useMemo(() => createClient(), []);
  const dataClient = useMemo(() => createWebDataClient(supabase), [supabase]);
  const [user, setUser] = useState<AppContextValue['user']>(isDemo ? { id: 'demo-user', email: 'artur@clubedojogo.com' } : null);
  const [profile, setProfile] = useState<Profile | null>(isDemo ? demoProfiles[0] : null);
  const [authLoading, setAuthLoading] = useState(!isDemo);
  const [selectedMonth, setSelectedMonthState] = useState(monthKey());
  const [availableMonths, setAvailableMonths] = useState<string[]>(isDemo ? demoMonths : [monthKey()]);
  const [role, setRole] = useState<AppRole>(isDemo ? 'admin' : 'member');
  const [cycles, setCycles] = useState<ClubCycle[]>(() => isDemo ? dataClient.demo.readCycles() : []);
  const [clubRevision, setClubRevision] = useState(0);
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
  const [rewardGrants, setRewardGrants] = useState<RewardGrant[]>([]);
  const [operations, setOperations] = useState<{ id: string; label: string }[]>([]);
  const [toasts, setToasts] = useState<{ id: string; message: string }[]>([]);
  const [notices, setNotices] = useState<{ id: string; message: string }[]>([]);
  const [productUpdate, setProductUpdate] = useState<ProductUpdateDigest | null>(null);
  const demoClubUndos = useRef(new Map<string, { beforeCycles: ClubCycle[]; beforeMonth: string; afterCycles: ClubCycle[]; afterMonth: string; previousEventId?: string; revertedAt?: number }>());
  const demoLatestClubEvent = useRef<string | undefined>(undefined);

  const showError = useCallback((value: unknown) => {
    const id = crypto.randomUUID();
    const detail = value instanceof Error ? value.message : 'Não foi possível concluir a ação.';
    const message = detail && detail !== 'Não foi possível concluir a ação.'
      ? `Não foi possível concluir a ação. ${detail}`
      : detail;
    setToasts(current => [...current, { id, message }]);
    window.setTimeout(() => setToasts(current => current.filter(item => item.id !== id)), 5000);
  }, []);

  const notify = useCallback((message: string) => {
    const id = crypto.randomUUID();
    setNotices(current => [...current, { id, message }]);
    window.setTimeout(() => setNotices(current => current.filter(item => item.id !== id)), 2600);
  }, []);

  const runOperation = useCallback(async function runOperation<T>(label: string, operation: () => PromiseLike<T>) {
    const id = crypto.randomUUID();
    setOperations(current => [...current, { id, label }]);
    try {
      const result = await operation();
      const error = getOperationError(result);
      if (error) showError(error);
      return result;
    } catch (error) {
      showError(error);
      throw error;
    } finally {
      setOperations(current => current.filter(item => item.id !== id));
    }
  }, [showError]);

  const runOptimistic = useCallback(async (label: string, apply: () => void, rollback: () => void, operation: () => PromiseLike<unknown>) => {
    const id = crypto.randomUUID();
    apply();
    setOperations(current => [...current, { id, label }]);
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
      setOperations(current => current.filter(item => item.id !== id));
    }
  }, [showError]);

  const fetchProfile = useCallback(async (userId: string) => {
    const { profile: data, isAdmin } = await dataClient.readSessionProfile(userId, false, { ignoreErrors: true });
    if (data) setProfile(data);
    setRole(isAdmin ? 'admin' : 'member');
  }, [dataClient]);

  const updateProfile = useCallback(async (patch: Partial<Pick<Profile, 'name' | 'bio' | 'avatar_url' | 'avatar_crop'>>) => {
    if (!user || !profile) return false;
    const previous = profile;
    const next = { ...profile, ...patch };
    if (isDemo) {
      dataClient.demo.updateProfile(user.id, patch);
      invalidateStaleQueries('goty-2026:');
      setProfile(next);
      return true;
    }
    return runOptimistic(
      'Atualizando perfil…',
      () => setProfile(next),
      () => setProfile(previous),
      () => dataClient.updateProfileFields({ userId: user.id, patch }),
    );
  }, [dataClient, isDemo, profile, runOptimistic, user]);

  const fetchRewards = useCallback(async (userId: string) => {
    if (isDemo) return;
    setRewardGrants(await dataClient.readRewardGrants(userId));
  }, [dataClient, isDemo]);

  const fetchClubState = useCallback(async () => {
    if (isDemo) return;
    const { cycles: nextCycles } = await dataClient.readCycles(false);
    const active = nextCycles.find(item => item.status === 'active') || null;
    const months = nextCycles.map(item => item.month);
    setCycles(nextCycles);
    setAvailableMonths(months.length ? months : [monthKey()]);
    setSelectedMonthState(current => months.includes(current) ? current : active?.month || months[0] || monthKey());
    setClubRevision(current => current + 1);
  }, [dataClient, isDemo]);

  useEffect(() => {
    const stored = window.localStorage.getItem(MONTH_STORAGE_KEY);
    if (stored && /^\d{4}-\d{2}$/.test(stored)) {
      queueMicrotask(() => setSelectedMonthState(stored));
    }
  }, []);

  useEffect(() => {
    void fetchProductUpdateHistory().then(history => {
      const digest = history && readProductUpdateDigest(history);
      if (digest && !digest.pending) markProductUpdateSeen(digest);
      setProductUpdate(digest);
    });
  }, []);

  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeId(stored)) queueMicrotask(() => setThemeState(stored));
    else if (stored) window.localStorage.removeItem(THEME_STORAGE_KEY);
  }, []);

  useEffect(() => {
    if (!isDemo) return;
    const rewardCycle = cycles.find(cycle => cycle.month === ORI_REWARD_MONTH);
    const eligible = rewardCycle?.status === 'closed'
      && demoProgress.some(progress =>
        progress.user_id === user?.id
        && progress.game_id === rewardCycle.game_id
        && progress.status === 'finished',
      );
    if (!eligible) {
      queueMicrotask(() => setRewardGrants([]));
      return;
    }
    const seen = window.sessionStorage.getItem(DEMO_REWARD_STORAGE_KEY) === 'true';
    queueMicrotask(() => setRewardGrants([demoRewardGrant(seen, rewardCycle)]));
  }, [cycles, isDemo, user?.id]);

  useEffect(() => {
    if (isDemo) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        void Promise.all([fetchProfile(data.session.user.id), fetchClubState(), fetchRewards(data.session.user.id)]).finally(() => setAuthLoading(false));
      } else {
        setAuthLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) {
        void Promise.all([fetchProfile(session.user.id), fetchClubState(), fetchRewards(session.user.id)]).finally(() => setAuthLoading(false));
      } else {
        setProfile(null);
        setRewardGrants([]);
        setRole('member');
        setAuthLoading(false);
      }
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [fetchClubState, fetchProfile, fetchRewards, isDemo, supabase]);

  useEffect(() => {
    if (isDemo || !user) return;
    const channel = supabase
      .channel(`reward-grants:${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'user_reward_grants',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        void fetchRewards(user.id);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchRewards, isDemo, supabase, user]);

  const setSelectedMonth = useCallback((value: string) => {
    if (!availableMonths.includes(value)) return;
    setSelectedMonthState(value);
    window.localStorage.setItem(MONTH_STORAGE_KEY, value);
  }, [availableMonths]);

  const setClubGame = useCallback(async (game: Game, mode: 'current' | 'next') => {
    const previousCycles = cycles;
    const previousMonth = selectedMonth;
    const active = cycles.find(item => item.status === 'active') || null;
    const targetMonth = mode === 'next' ? shiftMonth(active?.month || monthKey(), 1) : active?.month || monthKey();
    const optimisticCycles = mode === 'next' && active
      ? [{ month: targetMonth, game_id: game.id, status: 'active' as const, started_at: new Date().toISOString(), game }, ...cycles.map(item => item.status === 'active' ? { ...item, status: 'closed' as const, closed_at: new Date().toISOString() } : item)]
      : active
        ? cycles.map(item => item.status === 'active' ? { ...item, game_id: game.id, game } : item)
        : [{ month: targetMonth, game_id: game.id, status: 'active' as const, started_at: new Date().toISOString(), game }, ...cycles];
    const apply = () => {
      setCycles(optimisticCycles);
      setAvailableMonths(optimisticCycles.map(item => item.month).sort().reverse());
      setSelectedMonthState(targetMonth);
      window.localStorage.setItem(MONTH_STORAGE_KEY, targetMonth);
      setClubRevision(current => current + 1);
    };
    const rollback = () => {
      setCycles(previousCycles);
      setAvailableMonths(previousCycles.map(item => item.month).sort().reverse());
      setSelectedMonthState(previousMonth);
      window.localStorage.setItem(MONTH_STORAGE_KEY, previousMonth);
      setClubRevision(current => current + 1);
    };
    if (isDemo) {
      for (const [eventId, undo] of demoClubUndos.current) if (undo.revertedAt) demoClubUndos.current.delete(eventId);
      const undoEventId = `demo-cycle-${crypto.randomUUID()}`;
      demoClubUndos.current.set(undoEventId, { beforeCycles: previousCycles, beforeMonth: previousMonth, afterCycles: optimisticCycles, afterMonth: targetMonth, previousEventId: demoLatestClubEvent.current });
      demoLatestClubEvent.current = undoEventId;
      dataClient.demo.setCycles(optimisticCycles);
      apply();
      return { succeeded: true, undoEventId };
    }
    let rpcUndoEventId: string | undefined;
    const succeeded = await runOptimistic(
      mode === 'next' ? 'Iniciando novo ciclo…' : active ? 'Trocando jogo do ciclo…' : 'Criando ciclo…',
      apply,
      rollback,
      async () => {
        const result = await supabase.rpc('set_club_game', { selected_game_id: game.id, mode });
        rpcUndoEventId = (result.data as { undo_event_id?: string } | null)?.undo_event_id;
        return result;
      },
    );
    if (succeeded) {
      await fetchClubState();
      void apiFetch(apiRoutes.pushClubGame.path, {
        method: apiRoutes.pushClubGame.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: game.id, month: targetMonth } satisfies ApiRequestBody<'pushClubGame'>),
      });
      if (mode === 'next' && active?.month) {
        void apiFetch(apiRoutes.pushRewards.path, {
          method: apiRoutes.pushRewards.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clubMonth: active.month } satisfies ApiRequestBody<'pushRewards'>),
        });
      }
    }
    return { succeeded, undoEventId: rpcUndoEventId };
  }, [cycles, dataClient, fetchClubState, isDemo, runOptimistic, selectedMonth, supabase]);

  const previewClubGameUndo = useCallback(async (eventId: string): Promise<ClubUndoPreview | null> => {
    if (isDemo) {
      const undo = demoClubUndos.current.get(eventId);
      return undo ? { event_id: eventId, cycle_month: undo.afterMonth, action: 'created', comments: 0, reactions: 0, votes: 0, ranking_rows: 0, progress_snapshots: 0, note_snapshots: 0, reward_grants: 0 } : null;
    }
    const result = await supabase.rpc('get_club_game_undo_preview', { change_event_id: eventId });
    const error = getOperationError(result);
    if (error) { showError(error); return null; }
    return result.data as ClubUndoPreview | null;
  }, [isDemo, showError, supabase]);

  const undoClubGameChange = useCallback(async (eventId: string, forceDelete = false): Promise<ClubUndoResult> => {
    const demoUndo = demoClubUndos.current.get(eventId);
    if (isDemo && demoUndo) {
      dataClient.demo.setCycles(demoUndo.beforeCycles);
      setCycles(demoUndo.beforeCycles);
      setAvailableMonths(demoUndo.beforeCycles.map(item => item.month).sort().reverse());
      setSelectedMonthState(demoUndo.beforeMonth);
      window.localStorage.setItem(MONTH_STORAGE_KEY, demoUndo.beforeMonth);
      setClubRevision(current => current + 1);
      demoUndo.revertedAt = Date.now();
      demoLatestClubEvent.current = demoUndo.previousEventId;
      return { succeeded: true, redoEventId: eventId, previousUndoEventId: demoUndo.previousEventId, redoExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString() };
    }
    let rpcRedoEventId: string | undefined;
    let rpcPreviousUndoEventId: string | undefined;
    let rpcRedoExpiresAt: string | undefined;
    const succeeded = await runOptimistic(
      'Revertendo decisão do ciclo…',
      () => undefined,
      () => undefined,
      async () => {
        const result = await supabase.rpc('undo_club_game_change', { change_event_id: eventId, force_delete: forceDelete });
        const data = result.data as { redo_event_id?: string; previous_undo_event_id?: string; redo_expires_at?: string } | null;
        rpcRedoEventId = data?.redo_event_id;
        rpcPreviousUndoEventId = data?.previous_undo_event_id;
        rpcRedoExpiresAt = data?.redo_expires_at;
        return result;
      },
    );
    if (succeeded) await fetchClubState();
    return { succeeded, redoEventId: rpcRedoEventId, previousUndoEventId: rpcPreviousUndoEventId, redoExpiresAt: rpcRedoExpiresAt };
  }, [dataClient, fetchClubState, isDemo, runOptimistic, supabase]);

  const redoClubGameChange = useCallback(async (eventId: string) => {
    const demoUndo = demoClubUndos.current.get(eventId);
    if (isDemo && demoUndo?.revertedAt && Date.now() - demoUndo.revertedAt <= 5 * 60_000) {
      dataClient.demo.setCycles(demoUndo.afterCycles);
      setCycles(demoUndo.afterCycles);
      setAvailableMonths(demoUndo.afterCycles.map(item => item.month).sort().reverse());
      setSelectedMonthState(demoUndo.afterMonth);
      window.localStorage.setItem(MONTH_STORAGE_KEY, demoUndo.afterMonth);
      setClubRevision(current => current + 1);
      delete demoUndo.revertedAt;
      demoLatestClubEvent.current = eventId;
      return { succeeded: true, undoEventId: eventId };
    }
    let undoEventId: string | undefined;
    const succeeded = await runOptimistic('Refazendo decisão do ciclo…', () => undefined, () => undefined, async () => {
      const result = await supabase.rpc('redo_club_game_change', { change_event_id: eventId });
      undoEventId = (result.data as { undo_event_id?: string } | null)?.undo_event_id;
      return result;
    });
    if (succeeded) await fetchClubState();
    return { succeeded, undoEventId };
  }, [dataClient, fetchClubState, isDemo, runOptimistic, supabase]);

  const setTheme = useCallback((value: ThemeId) => {
    setThemeState(value);
    document.documentElement.dataset.theme = value;
    window.localStorage.setItem(THEME_STORAGE_KEY, value);
    const color = getComputedStyle(document.documentElement).getPropertyValue('--background').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, []);

  const acknowledgeReward = useCallback(async (grantId: string) => {
    if (isDemo) {
      window.sessionStorage.setItem(DEMO_REWARD_STORAGE_KEY, 'true');
      setRewardGrants(current => current.map(grant => grant.id === grantId ? { ...grant, seen_at: new Date().toISOString() } : grant));
      return;
    }
    const result = await supabase.rpc('acknowledge_reward_grant', { target_grant_id: grantId });
    const error = getOperationError(result);
    if (error) {
      showError(error);
      return;
    }
    setRewardGrants(current => current.map(grant => grant.id === grantId ? { ...grant, seen_at: new Date().toISOString() } : grant));
  }, [isDemo, showError, supabase]);

  const signOut = useCallback(async () => {
    if (!isDemo) await runOperation('Saindo da conta…', () => supabase.auth.signOut());
  }, [isDemo, runOperation, supabase]);

  const unlockedThemeIds = useMemo(() => {
    const ids = rewardGrants
      .filter(grant => grant.reward.kind === 'theme' && isThemeId(grant.reward.theme_id))
      .map(grant => grant.reward.theme_id as ThemeId);
    if (isDemo && !ids.includes('crossing')) ids.push('crossing');
    if (isDemo && !ids.includes('cosmic-campfire')) ids.push('cosmic-campfire');
    return Array.from(new Set(ids));
  }, [isDemo, rewardGrants]);
  const pendingReward = rewardGrants.find(grant => !grant.seen_at) || null;

  const value = useMemo<AppContextValue>(() => ({
    user,
    profile,
    authLoading,
    isDemo,
    dataClient,
    role,
    isAdmin: role === 'admin',
    selectedMonth,
    availableMonths,
    cycles,
    activeCycle: cycles.find(item => item.status === 'active') || null,
    clubRevision,
    isHistorical: selectedMonth !== cycles.find(item => item.status === 'active')?.month,
    theme,
    unlockedThemeIds,
    setSelectedMonth,
    setTheme,
    signOut,
    runOperation,
    runOptimistic,
    notify,
    setClubGame,
    previewClubGameUndo,
    undoClubGameChange,
    redoClubGameChange,
    refreshClubState: fetchClubState,
    refreshProfile: async () => {
      if (user) await fetchProfile(user.id);
    },
    updateProfile,
    productUpdate,
  }), [authLoading, availableMonths, clubRevision, cycles, dataClient, fetchClubState, fetchProfile, isDemo, notify, previewClubGameUndo, productUpdate, profile, redoClubGameChange, role, runOperation, runOptimistic, selectedMonth, setClubGame, setSelectedMonth, setTheme, signOut, theme, undoClubGameChange, unlockedThemeIds, updateProfile, user]);

  const currentOperation = operations.at(-1);

  return (
    <AppContext.Provider value={value}>
      {children}
      {user && !authLoading && productUpdate && <ProductUpdateDialog digest={productUpdate} />}
      {pendingReward && (
        <RewardCelebration
          key={pendingReward.id}
          grant={pendingReward}
          onAcknowledge={() => acknowledgeReward(pendingReward.id)}
          onUseTheme={async themeId => {
            if (isThemeId(themeId)) setTheme(themeId);
            await acknowledgeReward(pendingReward.id);
          }}
        />
      )}
      <AnimatePresence mode="wait">
        {currentOperation && (
          <motion.div
            key={currentOperation.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-[300] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-[#17171c]/95 px-3.5 py-2 text-xs font-bold text-white shadow-xl shadow-black/35 backdrop-blur-md"
          >
            <LoaderCircle className="size-3.5 animate-spin text-violet-300" />
            {currentOperation.label}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none fixed inset-x-3 top-[max(4rem,calc(env(safe-area-inset-top)+4rem))] z-[340] flex flex-col items-center gap-2" aria-live="assertive">
        <AnimatePresence initial={false}>
          {toasts.map(toast => (
            <motion.div
              key={toast.id}
              role="alert"
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.97 }}
              className="pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-2xl border border-red-400/20 bg-[#211416]/95 px-4 py-3 text-xs font-semibold leading-relaxed text-red-100 shadow-2xl shadow-black/40 backdrop-blur-md"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-300" />
              <span className="min-w-0 flex-1">{toast.message}</span>
              <button aria-label="Fechar aviso" onClick={() => setToasts(current => current.filter(item => item.id !== toast.id))} className="grid size-6 shrink-0 place-items-center rounded-full text-red-200/60 hover:bg-white/10 hover:text-red-100"><X className="size-3.5" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[340] flex flex-col items-center gap-2 min-[960px]:bottom-5" aria-live="polite">
        <AnimatePresence initial={false}>
          {notices.map(notice => <motion.div key={notice.id} role="status" initial={{ opacity: 0, y: 10, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.97 }} className="success-toast flex items-center gap-2 rounded-full border border-emerald-400/20 bg-[#102019]/95 px-4 py-2.5 text-xs font-bold text-emerald-100 shadow-2xl shadow-black/35 backdrop-blur-md"><CheckCircle2 className="size-4 text-emerald-300" />{notice.message}</motion.div>)}
        </AnimatePresence>
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp precisa estar dentro de AppProvider.');
  return value;
}
