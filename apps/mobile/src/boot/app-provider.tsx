import { AppState } from 'react-native';
import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppStateStatus } from 'react-native';
import { onlineManager, focusManager, QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
import {
  chooseActiveClub,
  clearPendingVoteEffects,
  createDataClient,
  readClubMemberships,
  type ClubMembership,
  type ClubRole,
  type CycleState,
  type DataClient,
} from '@clube-do-jogo/data';
import type { Profile } from '@clube-do-jogo/domain';
import { createQueryCacheKeeper, createQueryClient, keys, readSharedCycles, resetDemoSession } from '@clube-do-jogo/client';
import { AUTH_MESSAGES, monthKey } from '@clube-do-jogo/domain';
import {
  getMobileApiTransport,
  getMobileDataPort,
  getMobileSupabaseClient,
  getRankingFormula,
  nativeStorage,
} from '@/platform';
import { createInitialSessionGate, shouldHydrateAuthSession, type AuthSessionSnapshot } from '@/state/auth-lifecycle';
import { clearPushSession, preparePushSignOut } from '@/state/push-session';
import { publishIdentity } from '@/state/identity-scope';
import { authMessage } from '@/state/auth-messages';
import { queryCacheBuster, queryCacheIdle, queryCacheStorage } from './query-storage';
import { forgetSessionSnapshots, readSessionSnapshot, writeSessionSnapshot, type ClubSessionLoad } from './session-snapshot';
import { canRestoreOptimistically, isTransientSignOut } from './session-restore';
import type { SourceSession } from './auth-source';
import { getMobileAuthSource } from './mobile-auth';
import { activeClubStorageKey, demoClubSelection, resolveCycleSelection, selectedMonthStorageKey } from '@/state/club-session';

export interface MfaChallenge {
  userId: string;
  email: string | null;
}

interface SessionState {
  ready: boolean;
  sessionUnavailable: boolean;
  userId: string | null;
  mfaChallenge: MfaChallenge | null;
  profile: Profile | null;
  isDemo: boolean;
  isAdmin: boolean;
  error: string | null;
  selectedMonth: string;
  activeMonth: string;
  months: string[];
  clubs: ClubMembership[];
  clubId: string | null;
  clubRole: ClubRole | null;
  switchingClubId: string | null;
}

export interface AppContextValue extends SessionState {
  club: ClubMembership | null;
  isHistorical: boolean;
  sessionEpoch: number;
  isSessionCurrent(epoch: number): boolean;
  queryClient: QueryClient;
  dataClient: DataClient;
  dataClientFor(clubId: string | null): DataClient;
  setSelectedMonth(month: string): void;
  selectClub(clubId: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  enterDemo(): Promise<void>;
  refresh(options?: { selectedMonth?: string }): Promise<void>;
  recheckSession(): Promise<void>;
  showSavedProfile(profile: Profile): void;
}

const NO_CYCLES: CycleState = { cycles: [], months: [], activeMonth: '' };

interface SessionRead {
  loaded: ClubSessionLoad;
  cyclesFailure: { error: unknown } | null;
}

const AppContext = React.createContext<AppContextValue | null>(null);

function onReconnectOrForeground(attempt: () => void) {
  const foreground = AppState.addEventListener('change', (status: AppStateStatus) => {
    if (status === 'active') attempt();
  });
  const stopOnline = onlineManager.subscribe(online => {
    if (online) attempt();
  });
  return () => {
    foreground.remove();
    stopOnline();
  };
}

function authSnapshot(state: SessionState): AuthSessionSnapshot {
  return { ready: state.ready, userId: state.userId, isDemo: state.isDemo, mfaUserId: state.mfaChallenge?.userId ?? null };
}

function mfaChallengeOf(session: SourceSession): MfaChallenge {
  return { userId: session.userId, email: session.email };
}

function initialState(): SessionState {
  const month = monthKey();
  return {
    ready: false,
    sessionUnavailable: false,
    userId: null,
    mfaChallenge: null,
    profile: null,
    isDemo: false,
    isAdmin: false,
    error: null,
    selectedMonth: month,
    activeMonth: month,
    months: [month],
    clubs: [],
    clubId: null,
    clubRole: null,
    switchingClubId: null,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const queryHold = useRef<{ held: boolean; network: boolean; apply: (online: boolean) => void }>({ held: false, network: true, apply: () => undefined });
  const [queryClient] = useState(() => createQueryClient(() => queryHold.current.held));
  const [cacheKeeper] = useState(() => createQueryCacheKeeper({ queryClient, storage: queryCacheStorage, buster: queryCacheBuster, idle: queryCacheIdle }));
  const dropQueries = cacheKeeper.drop;
  const forgetStoredQueries = useCallback(() => {
    cacheKeeper.forget();
    forgetSessionSnapshots(queryCacheStorage);
  }, [cacheKeeper]);
  const dataClients = useRef(new Map<string, DataClient>());
  const dataClientFor = useCallback((clubId: string | null): DataClient => {
    const key = clubId || '';
    const cached = dataClients.current.get(key);
    if (cached) return cached;
    const created = createDataClient({
      port: getMobileDataPort(clubId),
      api: getMobileApiTransport(),
      rankingFormula: getRankingFormula(),
      clubId,
    });
    dataClients.current.set(key, created);
    return created;
  }, []);
  const [state, setState] = useState<SessionState>(initialState);
  const dataClient = useMemo(() => dataClientFor(state.clubId), [dataClientFor, state.clubId]);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const sessionEpochRef = useRef(0);
  const generationRef = useRef(0);
  const stateRef = useRef(state);
  const recheckRef = useRef<() => Promise<void>>(async () => undefined);
  const cancelRestoreRef = useRef<() => void>(() => undefined);
  const authSource = getMobileAuthSource();
  const supabase = authSource?.kind === 'cloudflare' ? null : getMobileSupabaseClient();
  stateRef.current = state;
  const holdQueries = useCallback((held: boolean) => {
    const hold = queryHold.current;
    if (hold.held === held) return;
    hold.held = held;
    hold.apply(hold.network && !held);
  }, []);

  const readClubSession = useCallback(async (userId: string, requestedClubId: string | null, requestedMonth?: string): Promise<SessionRead> => {
    const epoch = sessionEpochRef.current;
    const readScope = (clubId: string | null) => {
      const client = dataClientFor(clubId);
      const cyclesRead = clubId ? readSharedCycles(queryClient, { sessionEpoch: epoch, userId, isDemo: false, dataClient: client }, () => sessionEpochRef.current === epoch) : Promise.resolve(NO_CYCLES);
      return Promise.all([
        client.readSessionProfile(userId, false),
        cyclesRead.then((cycles) => ({ cycles, failure: null }), (error: unknown) => ({ cycles: null, failure: { error } })),
        requestedMonth ? Promise.resolve(requestedMonth) : nativeStorage.getItem(selectedMonthStorageKey(clubId)).catch(() => null),
      ]);
    };
    const clubsRead = readClubMemberships(getMobileDataPort(null)?.database ?? null, userId);
    void clubsRead.catch(() => undefined);
    const storedClubId = requestedClubId ?? (await nativeStorage.getItem(activeClubStorageKey(userId)).catch(() => null));
    const guessed = storedClubId ? readScope(storedClubId) : null;
    void guessed?.catch(() => undefined);
    const clubs = await clubsRead;
    const club = chooseActiveClub(clubs, storedClubId);
    const clubId = club?.id || null;
    const [account, { cycles, failure }, storedMonth] = guessed && clubId === storedClubId ? await guessed : await readScope(clubId);
    const loaded = {
      profile: account.profile,
      isAdmin: account.isAdmin,
      clubRole: account.clubRole,
      clubs,
      clubId,
      ...resolveCycleSelection(club ? cycles : null, storedMonth),
    };
    return { loaded, cyclesFailure: failure };
  }, [dataClientFor, queryClient]);

  const loadClubSession = useCallback(async (...request: Parameters<typeof readClubSession>): Promise<ClubSessionLoad> => {
    const { loaded, cyclesFailure } = await readClubSession(...request);
    if (cyclesFailure) throw cyclesFailure.error;
    return loaded;
  }, [readClubSession]);

  const rememberSession = useCallback((userId: string, loaded: ClubSessionLoad) => {
    try {
      writeSessionSnapshot(queryCacheStorage, userId, loaded);
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    publishIdentity({ userId: state.userId, isDemo: state.isDemo, sessionEpoch });
  }, [state.userId, state.isDemo, sessionEpoch]);

  useEffect(() => {
    if (state.isDemo || !state.userId) return undefined;
    const started = cacheKeeper.start({ userId: state.userId, isDemo: false, sessionEpoch });
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
      if (status !== 'active') started.flush();
    });
    return () => {
      subscription.remove();
      started.stop();
    };
  }, [cacheKeeper, state.userId, state.isDemo, sessionEpoch]);

  useEffect(() => {
    focusManager.setEventListener(handleFocus => {
      const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
        handleFocus(status === 'active');
      });
      handleFocus(AppState.currentState === 'active');
      return () => subscription.remove();
    });
    onlineManager.setEventListener(setOnline => {
      const hold = queryHold.current;
      hold.apply = setOnline;
      const reachable = (online: boolean) => {
        const returned = online && !hold.network;
        hold.network = online;
        setOnline(online && !hold.held);
        if (returned && hold.held) void recheckRef.current();
      };
      const update = (isConnected: boolean | null | undefined, isInternetReachable: boolean | null | undefined) => {
        reachable(Boolean(isConnected) && isInternetReachable !== false);
      };
      if (hold.held) setOnline(false);
      void Network.getNetworkStateAsync()
        .then(network => update(network.isConnected, network.isInternetReachable))
        .catch(() => reachable(true));
      const subscription = Network.addNetworkStateListener(network => update(network.isConnected, network.isInternetReachable));
      return () => subscription.remove();
    });
    return () => {
      focusManager.setEventListener(() => () => undefined);
      onlineManager.setEventListener(() => () => undefined);
    };
  }, []);

  useEffect(() => {
    if (!authSource) {
      forgetStoredQueries();
      setState(current => ({ ...current, ready: true }));
      return undefined;
    }
    const stopRefresh = authSource.bindAppState();
    let mounted = true;
    let hydrateRequest = 0;
    let pendingHydration: ReturnType<typeof setTimeout> | null = null;
    const cancelHydration = () => {
      hydrateRequest += 1;
      if (pendingHydration !== null) clearTimeout(pendingHydration);
      pendingHydration = null;
    };
    let started = false;
    let restored: { userId: string; generation: number; seeded: ClubSessionLoad } | null = null;
    let restoreFailed = false;
    cancelRestoreRef.current = () => {
      cancelHydration();
      restored = null;
      restoreFailed = false;
      holdQueries(false);
    };
    const storedAuthUser = () => authSource.storedUser();
    let stopSeededRetry: (() => void) | null = null;
    const clearSeededRetry = () => {
      stopSeededRetry?.();
      stopSeededRetry = null;
    };
    const applyLoaded = (userId: string, loaded: ClubSessionLoad, seeded: ClubSessionLoad | null) => {
      rememberSession(userId, loaded);
      setState(current => ({
        ready: true,
        sessionUnavailable: false,
        switchingClubId: null,
        userId,
        mfaChallenge: null,
        isDemo: false,
        error: null,
        ...loaded,
        ...(seeded && current.clubId === loaded.clubId && current.selectedMonth !== seeded.selectedMonth && loaded.months.includes(current.selectedMonth)
          ? { selectedMonth: current.selectedMonth }
          : null),
      }));
    };
    const retrySeededLoad = (userId: string, generation: number, seeded: ClubSessionLoad) => {
      clearSeededRetry();
      const attempt = () => {
        clearSeededRetry();
        loadClubSession(userId, null).then(
          loaded => {
            if (mounted && generation === generationRef.current) applyLoaded(userId, loaded, seeded);
          },
          () => {
            if (mounted && generation === generationRef.current) retrySeededLoad(userId, generation, seeded);
          },
        );
      };
      stopSeededRetry = onReconnectOrForeground(attempt);
    };
    const beginSession = () => {
      started = true;
      restored = null;
      holdQueries(false);
      const generation = ++generationRef.current;
      clearSeededRetry();
      clearPendingVoteEffects();
      dropQueries();
      const nextEpoch = sessionEpochRef.current + 1;
      sessionEpochRef.current = nextEpoch;
      setSessionEpoch(nextEpoch);
      return generation;
    };
    const showSession = (userId: string, seeded: ClubSessionLoad | null) => {
      if (mounted) setState(current => ({
        ...current,
        ready: Boolean(seeded),
        sessionUnavailable: false,
        userId,
        mfaChallenge: null,
        profile: null,
        isDemo: false,
        isAdmin: false,
        error: null,
        clubs: [],
        clubId: null,
        clubRole: null,
        switchingClubId: null,
        ...seeded,
      }));
    };
    const loadSession = async (userId: string, generation: number, seeded: ClubSessionLoad | null) => {
      try {
        const { loaded, cyclesFailure } = await readClubSession(userId, null);
        if (cyclesFailure && seeded) throw cyclesFailure.error;
        if (!mounted || generation !== generationRef.current) return;
        applyLoaded(userId, loaded, seeded);
        if (cyclesFailure) retrySeededLoad(userId, generation, loaded);
      } catch (error) {
        if (!mounted || generation !== generationRef.current) return;
        if (seeded) {
          retrySeededLoad(userId, generation, seeded);
          return;
        }
        setState(current => ({ ...current, ready: true, error: authMessage(error, 'Não foi possível carregar sua conta.') }));
      }
    };
    const hydrate = async (session: SourceSession | null, signedIn: boolean) => {
      const keepsDemo = () => stateRef.current.isDemo && !(session && signedIn);
      if (keepsDemo()) return;
      const request = ++hydrateRequest;
      const mfaPending = session ? await session.mfaPending() : false;
      if (!mounted || request !== hydrateRequest) return;
      if (!session && isTransientSignOut(stateRef.current.userId ?? restored?.userId ?? null, stateRef.current.isDemo, await storedAuthUser())) return;
      if (!mounted || request !== hydrateRequest || keepsDemo()) return;
      const confirmed = restored;
      if (session && !mfaPending && confirmed?.userId === session.userId) {
        restored = null;
        holdQueries(false);
        if (confirmed.generation === generationRef.current) await loadSession(confirmed.userId, confirmed.generation, confirmed.seeded);
        return;
      }
      const settled = { ...authSnapshot(stateRef.current), ready: stateRef.current.ready && !restoreFailed };
      if (!shouldHydrateAuthSession(session?.userId || null, settled, mfaPending)) {
        holdQueries(false);
        setState(current => (current.sessionUnavailable ? { ...current, sessionUnavailable: false } : current));
        return;
      }
      restoreFailed = false;
      const generation = beginSession();
      if (!session || mfaPending) forgetStoredQueries();
      if (!session) {
        if (mounted) setState(current => ({
          ...initialState(),
          ready: true,
          selectedMonth: current.selectedMonth,
        }));
        return;
      }
      if (mfaPending) {
        if (mounted) setState(current => ({
          ...initialState(),
          ready: true,
          selectedMonth: current.selectedMonth,
          mfaChallenge: mfaChallengeOf(session),
        }));
        return;
      }
      const userId = session.userId;
      const seeded = readSessionSnapshot(queryCacheStorage, userId);
      showSession(userId, seeded);
      await loadSession(userId, generation, seeded);
    };
    void storedAuthUser().then(stored => {
      if (!mounted || !stored) return;
      const seeded = readSessionSnapshot(queryCacheStorage, stored.userId);
      if (!seeded || !canRestoreOptimistically(stored, true, started)) return;
      const generation = beginSession();
      restored = { userId: stored.userId, generation, seeded };
      holdQueries(true);
      showSession(stored.userId, seeded);
    });
    const initialSessionGate = createInitialSessionGate();
    const scheduleHydrate = (session: SourceSession | null, signedIn = false) => {
      if (pendingHydration !== null) clearTimeout(pendingHydration);
      pendingHydration = setTimeout(() => {
        pendingHydration = null;
        void hydrate(session, signedIn);
      }, 0);
    };
    recheckRef.current = () =>
      authSource.read({ again: true })
        .then(({ session, error }) => { if (mounted && !error) scheduleHydrate(session); })
        .catch(() => undefined);
    const stopListening = authSource.onChange((session, renewal) => {
      initialSessionGate.observeAuthEvent();
      scheduleHydrate(session, !renewal);
    });
    const stopWaiting = authSource.onUnavailable(() => {
      if (stateRef.current.isDemo || !stateRef.current.userId) return;
      holdQueries(true);
      setState(current => ({ ...current, sessionUnavailable: true }));
    });
    const failRestore = (error: unknown) => {
      restoreFailed = authSource.kind === 'cloudflare';
      if (mounted) setState(current => ({ ...current, ready: true, sessionUnavailable: restoreFailed, error: authMessage(error, 'Não foi possível restaurar sua sessão.') }));
    };
    const stopRetryRestore = onReconnectOrForeground(() => {
      if (stateRef.current.sessionUnavailable) void recheckRef.current();
    });
    void authSource.read().then(({ session, error }) => {
      if (!initialSessionGate.shouldApplyInitialRead()) return;
      if (error && stateRef.current.ready && stateRef.current.userId) return;
      if (error) {
        failRestore(error);
        return;
      }
      scheduleHydrate(session);
    }).catch(error => {
      if (!initialSessionGate.shouldApplyInitialRead()) return;
      failRestore(error);
    });
    return () => {
      mounted = false;
      clearSeededRetry();
      cancelHydration();
      generationRef.current += 1;
      stopListening();
      stopWaiting();
      stopRetryRestore();
      recheckRef.current = async () => undefined;
      cancelRestoreRef.current = () => undefined;
      holdQueries(false);
      stopRefresh();
    };
  }, [authSource, dropQueries, forgetStoredQueries, holdQueries, loadClubSession, readClubSession, rememberSession]);

  const setSelectedMonth = useCallback((month: string) => {
    const current = stateRef.current;
    if (!current.months.includes(month)) return;
    setState(previous => ({ ...previous, selectedMonth: month, error: null }));
    void nativeStorage.setItem(selectedMonthStorageKey(current.clubId), month);
    if (current.userId && !current.isDemo && current.ready) {
      rememberSession(current.userId, {
        profile: current.profile,
        isAdmin: current.isAdmin,
        clubRole: current.clubRole,
        clubs: current.clubs,
        clubId: current.clubId,
        selectedMonth: month,
        activeMonth: current.activeMonth,
        months: current.months,
      });
    }
  }, [rememberSession]);

  const bumpSessionEpoch = useCallback(() => {
    dropQueries();
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
  }, [dropQueries]);

  const dropClubQueries = useCallback((userId: string, clubId: string | null) => {
    if (!clubId) return;
    queryClient.removeQueries({ queryKey: keys.clubData({ sessionEpoch: sessionEpochRef.current, userId, isDemo: false }, clubId) });
  }, [queryClient]);

  const selectClub = useCallback(async (clubId: string) => {
    const current = stateRef.current;
    if (current.isDemo || !current.userId || current.clubId === clubId) return;
    if (!current.clubs.some(club => club.id === clubId)) throw new Error('Você não participa deste clube.');
    const userId = current.userId;
    const generation = ++generationRef.current;
    const scope = { sessionEpoch: sessionEpochRef.current, userId, isDemo: false, dataClient: dataClientFor(clubId) };
    const cachedCycles = queryClient.getQueryData<CycleState>(keys.cycles(scope));
    const target = current.clubs.find(club => club.id === clubId);
    const before = { clubId: current.clubId, clubRole: current.clubRole, selectedMonth: current.selectedMonth, activeMonth: current.activeMonth, months: current.months };
    setState(previous => (cachedCycles && target
      ? { ...previous, clubId, clubRole: target.role, ...resolveCycleSelection(cachedCycles, null), switchingClubId: null }
      : { ...previous, switchingClubId: clubId }));
    const settle = () => {
      if (generation === generationRef.current) setState(previous => ({ ...previous, switchingClubId: null }));
    };
    const loaded = await loadClubSession(userId, clubId).catch((reason: unknown) => {
      if (generation === generationRef.current) {
        generationRef.current = generation - 1;
        setState(previous => ({ ...previous, ...before, switchingClubId: null }));
      }
      throw reason;
    });
    if (generation !== generationRef.current || stateRef.current.userId !== userId || stateRef.current.isDemo) return settle();
    if (loaded.clubId) await nativeStorage.setItem(activeClubStorageKey(userId), loaded.clubId).catch(() => undefined);
    if (generation !== generationRef.current || stateRef.current.userId !== userId) return settle();
    rememberSession(userId, loaded);
    setState(previous => ({ ...previous, ready: true, error: null, ...loaded, switchingClubId: null }));
  }, [dataClientFor, loadClubSession, queryClient, rememberSession]);

  const resetSessionBoundary = useCallback(() => {
    generationRef.current += 1;
    cancelRestoreRef.current();
    clearPendingVoteEffects();
    dropQueries();
    forgetStoredQueries();
    resetDemoSession(dataClientFor(demoClubSelection().clubId));
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
    stateRef.current = { ...initialState(), ready: true, selectedMonth: stateRef.current.selectedMonth };
    setState(stateRef.current);
  }, [dataClientFor, dropQueries, forgetStoredQueries]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Configure o Supabase para entrar com uma conta.');
    if (!email.trim() || !password) throw new Error('Informe seu email e sua senha.');
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(authMessage(error, 'Não foi possível entrar.'));
    if (data.session) {
      setState(current => ({ ...current, error: null }));
    }
  }, [supabase]);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    if (!supabase) throw new Error('Configure o Supabase para criar uma conta.');
    if (!name.trim() || !email.trim() || !password) throw new Error('Informe nome, email e senha.');
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: 'clubedojogo://auth/callback',
      },
    });
    if (error) throw new Error(authMessage(error, 'Não foi possível criar sua conta.'));
  }, [supabase]);

  const signOut = useCallback(async () => {
    if (stateRef.current.isDemo) {
      resetSessionBoundary();
      void recheckRef.current();
      return;
    }
    if (!authSource) {
      resetSessionBoundary();
      return;
    }
    generationRef.current += 1;
    forgetStoredQueries();
    const pushResult = await preparePushSignOut().catch(() => ({ unlinked: false, reason: 'offline' as const }));
    if (!pushResult.unlinked && pushResult.reason !== 'stale' && pushResult.reason !== 'unassured') {
      console.warn(`Push remoto não desassociado durante logout (${pushResult.reason}).`);
    }
    const leaving = authSource.signOut();
    resetSessionBoundary();
    clearPushSession();
    try {
      await leaving;
    } catch (error) {
      throw new Error(authMessage(error, AUTH_MESSAGES.signOutFailed));
    }
  }, [authSource, forgetStoredQueries, resetSessionBoundary]);

  const enterDemo = useCallback(async () => {
    const demo = demoClubSelection();
    const dataClient = dataClientFor(demo.clubId);
    const cycleState = await dataClient.readCycles(true);
    const profile = await dataClient.readProfile('demo-user', true);
    generationRef.current += 1;
    cancelRestoreRef.current();
    dropQueries();
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
    const selectedMonth = cycleState.activeMonth || cycleState.months[0] || monthKey();
    stateRef.current = {
      ready: true,
      sessionUnavailable: false,
      switchingClubId: null,
      userId: 'demo-user',
      mfaChallenge: null,
      profile,
      isDemo: true,
      isAdmin: true,
      error: null,
      selectedMonth,
      activeMonth: cycleState.activeMonth || selectedMonth,
      months: cycleState.months.length ? cycleState.months : [selectedMonth],
      ...demo,
      clubRole: 'admin',
    };
    setState(stateRef.current);
  }, [dataClientFor, dropQueries]);

  const refresh = useCallback(async (options?: { selectedMonth?: string }) => {
    if (stateRef.current.isDemo) {
      const dataClient = dataClientFor(demoClubSelection().clubId);
      const generation = generationRef.current;
      const [cycleState, account] = await Promise.all([
        dataClient.readCycles(true),
        dataClient.readSessionProfile('demo-user', true),
      ]);
      if (generation !== generationRef.current || stateRef.current.userId !== 'demo-user' || !stateRef.current.isDemo) return;
      const requestedMonth = options?.selectedMonth || stateRef.current.selectedMonth;
      const selectedMonth = cycleState.months.includes(requestedMonth)
        ? requestedMonth : cycleState.activeMonth || cycleState.months[0] || monthKey();
      setState(current => ({
        ...current,
        ready: true,
        profile: account.profile,
        isAdmin: account.isAdmin,
        selectedMonth,
        activeMonth: cycleState.activeMonth || selectedMonth,
        months: cycleState.months.length ? cycleState.months : [selectedMonth],
      }));
      return;
    }
    if (!authSource) {
      setState(current => ({ ...current, ready: true }));
      return;
    }
    const { session, error } = await authSource.read();
    if (error) throw new Error(authMessage(error, 'Não foi possível atualizar sua sessão.'));
    if (!session) {
      resetSessionBoundary();
      return;
    }
    if (stateRef.current.mfaChallenge) return;
    if (await session.mfaPending()) {
      generationRef.current += 1;
      bumpSessionEpoch();
      forgetStoredQueries();
      setState(current => ({ ...initialState(), ready: true, selectedMonth: current.selectedMonth, mfaChallenge: mfaChallengeOf(session) }));
      return;
    }
    const generation = generationRef.current;
    const refreshedUserId = session.userId;
    const currentClubId = stateRef.current.clubId;
    const loaded = await loadClubSession(
      refreshedUserId,
      currentClubId,
      options?.selectedMonth || stateRef.current.selectedMonth,
    );
    if (generation !== generationRef.current || stateRef.current.userId !== refreshedUserId || stateRef.current.isDemo) return;
    if (loaded.clubId !== currentClubId) dropClubQueries(refreshedUserId, currentClubId);
    rememberSession(refreshedUserId, loaded);
    setState(current => ({
      ...current,
      ready: true,
      userId: refreshedUserId,
      error: null,
      ...loaded,
    }));
  }, [authSource, bumpSessionEpoch, dataClientFor, dropClubQueries, forgetStoredQueries, loadClubSession, rememberSession, resetSessionBoundary]);

  const isSessionCurrent = useCallback((epoch: number) => sessionEpochRef.current === epoch, []);
  const recheckSession = useCallback(() => recheckRef.current(), []);
  const showSavedProfile = useCallback((profile: Profile) => {
    setState(current => (current.userId === profile.id ? { ...current, profile } : current));
  }, []);

  const value = useMemo<AppContextValue>(() => ({
    ...state,
    club: state.clubs.find(club => club.id === state.clubId) || null,
    sessionEpoch,
    isSessionCurrent,
    queryClient,
    dataClient,
    dataClientFor,
    isHistorical: state.selectedMonth !== state.activeMonth,
    setSelectedMonth,
    selectClub,
    signIn,
    signUp,
    signOut,
    enterDemo,
    refresh,
    recheckSession,
    showSavedProfile,
  }), [dataClient, dataClientFor, enterDemo, isSessionCurrent, queryClient, recheckSession, refresh, selectClub, sessionEpoch, setSelectedMonth, showSavedProfile, signIn, signOut, signUp, state]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </QueryClientProvider>
  );
}

export function AppValueProvider({ value, children }: { value: AppContextValue; children: React.ReactNode }): React.ReactElement {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): Omit<AppContextValue, 'sessionEpoch' | 'queryClient' | 'dataClient' | 'dataClientFor' | 'isHistorical'> & { isHistorical: boolean } {
  const value = React.useContext(AppContext);
  if (!value) throw new Error('useApp precisa estar dentro de AppProvider.');
  return value;
}

export function useAppInternal() {
  const value = React.useContext(AppContext);
  if (!value) throw new Error('Os hooks do aplicativo precisam estar dentro de AppProvider.');
  return value;
}
