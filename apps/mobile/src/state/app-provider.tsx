import { AppState } from 'react-native';
import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppStateStatus } from 'react-native';
import { onlineManager, focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Network from 'expo-network';
import type { Session } from '@supabase/supabase-js';
import {
  chooseActiveClub,
  createDataClient,
  readClubMemberships,
  readSessionAssurance,
  type ClubMembership,
  type ClubRole,
  type CycleState,
  type DataClient,
} from '@clube-do-jogo/data';
import type { Profile } from '@clube-do-jogo/domain';
import { monthKey } from '@clube-do-jogo/domain';
import {
  bindSupabaseAppState,
  createMobileApiTransport,
  getMobileClubSupabaseClient,
  getMobileSupabaseClient,
  getRankingFormula,
  nativeStorage,
  signOutCurrentDevice,
} from '@/platform';
import { createInitialSessionGate, shouldHydrateAuthSession, type AuthSessionSnapshot } from './auth-lifecycle';
import { clearPushSession, preparePushSignOut } from './push-session';
import { publishIdentity } from './identity-scope';
import { authMessage } from './auth-messages';
import { activeClubStorageKey, resolveCycleSelection, selectedMonthStorageKey } from './club-session';

/** A password-only session of an account with a verified factor: the code is due before anything loads. */
export interface MfaChallenge {
  userId: string;
  email: string | null;
}

interface SessionState {
  ready: boolean;
  /** Null until the session is assured: while the two-step code is due, `mfaChallenge` holds the account. */
  userId: string | null;
  mfaChallenge: MfaChallenge | null;
  profile: Profile | null;
  isDemo: boolean;
  /** Owner or admin of the active club. */
  isAdmin: boolean;
  error: string | null;
  selectedMonth: string;
  activeMonth: string;
  months: string[];
  /** The account's active memberships, most recently joined first. */
  clubs: ClubMembership[];
  /** The club every club screen (cycle, ranking, votes, discussion) shows; null without memberships. */
  clubId: string | null;
  clubRole: ClubRole | null;
}

interface AppContextValue extends SessionState {
  club: ClubMembership | null;
  isHistorical: boolean;
  sessionEpoch: number;
  isSessionCurrent(epoch: number): boolean;
  queryClient: QueryClient;
  dataClient: DataClient;
  setSelectedMonth(month: string): void;
  /** Switches the active club (remembered per account). Club caches are discarded like a new session. */
  selectClub(clubId: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  enterDemo(): Promise<void>;
  refresh(options?: { selectedMonth?: string }): Promise<void>;
  /** Re-reads the stored session (after the two-step code): an assured one loads the account. */
  recheckSession(): void;
}

const NO_CYCLES: CycleState = { cycles: [], months: [], activeMonth: '' };

const AppContext = React.createContext<AppContextValue | null>(null);

function authSnapshot(state: SessionState): AuthSessionSnapshot {
  return { ready: state.ready, userId: state.userId, isDemo: state.isDemo, mfaUserId: state.mfaChallenge?.userId ?? null };
}

function mfaChallengeOf(session: Session): MfaChallenge {
  return { userId: session.user.id, email: session.user.email ?? null };
}

function initialState(): SessionState {
  const month = monthKey();
  return {
    ready: false,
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
  };
}

export function AppProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        staleTime: 30_000,
        refetchOnReconnect: true,
      },
    },
  }));
  // One data client per club (and one without a club, also used by the demo). Each reads and
  // writes through a Supabase client pinned to its club.
  const dataClients = useRef(new Map<string, DataClient>());
  const dataClientFor = useCallback((clubId: string | null): DataClient => {
    const key = clubId || '';
    const cached = dataClients.current.get(key);
    if (cached) return cached;
    const created = createDataClient({
      supabase: getMobileClubSupabaseClient(clubId),
      api: createMobileApiTransport(getMobileSupabaseClient()),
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
  const recheckRef = useRef<() => void>(() => undefined);
  const supabase = getMobileSupabaseClient();
  stateRef.current = state;

  /**
   * Reads the account's clubs, settles the active one (requested, then remembered, then most
   * recently joined) and loads that club's role and cycles. Accounts without clubs still load.
   */
  const loadClubSession = useCallback(async (userId: string, requestedClubId: string | null, requestedMonth?: string) => {
    const [clubs, storedClubId] = await Promise.all([
      readClubMemberships(getMobileSupabaseClient(), userId),
      requestedClubId ? Promise.resolve(requestedClubId) : nativeStorage.getItem(activeClubStorageKey(userId)).catch(() => null),
    ]);
    const club = chooseActiveClub(clubs, storedClubId);
    const client = dataClientFor(club?.id || null);
    const [account, cycleState, storedMonth] = await Promise.all([
      client.readSessionProfile(userId, false),
      club ? client.readCycles(false) : Promise.resolve(NO_CYCLES),
      requestedMonth ? Promise.resolve(requestedMonth) : nativeStorage.getItem(selectedMonthStorageKey(club?.id || null)).catch(() => null),
    ]);
    return {
      profile: account.profile,
      isAdmin: account.isAdmin,
      clubRole: account.clubRole,
      clubs,
      clubId: club?.id || null,
      ...resolveCycleSelection(club ? cycleState : null, storedMonth),
    };
  }, [dataClientFor]);

  useEffect(() => {
    publishIdentity({ userId: state.userId, isDemo: state.isDemo, sessionEpoch });
  }, [state.userId, state.isDemo, sessionEpoch]);

  useEffect(() => {
    focusManager.setEventListener(handleFocus => {
      const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
        handleFocus(status === 'active');
      });
      handleFocus(AppState.currentState === 'active');
      return () => subscription.remove();
    });
    onlineManager.setEventListener(setOnline => {
      const update = (isConnected: boolean | null | undefined, isInternetReachable: boolean | null | undefined) => {
        setOnline(Boolean(isConnected) && isInternetReachable !== false);
      };
      void Network.getNetworkStateAsync()
        .then(network => update(network.isConnected, network.isInternetReachable))
        .catch(() => setOnline(true));
      const subscription = Network.addNetworkStateListener(network => update(network.isConnected, network.isInternetReachable));
      return () => subscription.remove();
    });
    return () => {
      focusManager.setEventListener(() => () => undefined);
      onlineManager.setEventListener(() => () => undefined);
    };
  }, []);

  useEffect(() => {
    if (!supabase) {
      setState(current => ({ ...current, ready: true }));
      return undefined;
    }
    const stopRefresh = bindSupabaseAppState(supabase);
    let mounted = true;
    let hydrateRequest = 0;
    const hydrate = async (session: Session | null) => {
      const request = ++hydrateRequest;
      // Read before anything loads: an account with a verified factor needs aal2 (session_assured()).
      const mfaPending = session ? (await readSessionAssurance(supabase, session)) === 'mfa-required' : false;
      if (!mounted || request !== hydrateRequest) return;
      if (!shouldHydrateAuthSession(session?.user.id || null, authSnapshot(stateRef.current), mfaPending)) return;
      const generation = ++generationRef.current;
      void queryClient.cancelQueries();
      queryClient.clear();
      const nextEpoch = sessionEpochRef.current + 1;
      sessionEpochRef.current = nextEpoch;
      setSessionEpoch(nextEpoch);
      if (!session) {
        if (mounted) setState(current => ({
          ...initialState(),
          ready: true,
          selectedMonth: current.selectedMonth,
        }));
        return;
      }
      if (mfaPending) {
        // Nothing of the account loads (clubs, push, rewards): userId stays null until the code.
        if (mounted) setState(current => ({
          ...initialState(),
          ready: true,
          selectedMonth: current.selectedMonth,
          mfaChallenge: mfaChallengeOf(session),
        }));
        return;
      }
      if (mounted) setState(current => ({
        ...current,
        ready: false,
        userId: session.user.id,
        mfaChallenge: null,
        profile: null,
        isDemo: false,
        isAdmin: false,
        error: null,
        clubs: [],
        clubId: null,
        clubRole: null,
      }));
      try {
        const loaded = await loadClubSession(session.user.id, null);
        if (!mounted || generation !== generationRef.current) return;
        setState({
          ready: true,
          userId: session.user.id,
          mfaChallenge: null,
          isDemo: false,
          error: null,
          ...loaded,
        });
      } catch (error) {
        if (!mounted || generation !== generationRef.current) return;
        setState(current => ({ ...current, ready: true, error: authMessage(error, 'Não foi possível carregar sua conta.') }));
      }
    };
    let pendingHydration: ReturnType<typeof setTimeout> | null = null;
    const initialSessionGate = createInitialSessionGate();
    const scheduleHydrate = (session: Session | null) => {
      if (pendingHydration !== null) clearTimeout(pendingHydration);
      pendingHydration = setTimeout(() => {
        pendingHydration = null;
        void hydrate(session);
      }, 0);
    };
    recheckRef.current = () => {
      void supabase.auth.getSession()
        .then(({ data, error }) => { if (!error) scheduleHydrate(data.session); })
        .catch(() => undefined);
    };
    const listener = supabase.auth.onAuthStateChange((_event, session) => {
      initialSessionGate.observeAuthEvent();
      scheduleHydrate(session);
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!initialSessionGate.shouldApplyInitialRead()) return;
      if (error) {
        if (mounted) setState(current => ({ ...current, ready: true, error: authMessage(error, 'Não foi possível restaurar sua sessão.') }));
        return;
      }
      scheduleHydrate(data.session);
    }).catch(error => {
      if (!initialSessionGate.shouldApplyInitialRead()) return;
      if (mounted) setState(current => ({ ...current, ready: true, error: authMessage(error, 'Não foi possível restaurar sua sessão.') }));
    });
    return () => {
      mounted = false;
      if (pendingHydration !== null) clearTimeout(pendingHydration);
      generationRef.current += 1;
      listener.data.subscription.unsubscribe();
      recheckRef.current = () => undefined;
      stopRefresh();
    };
  }, [loadClubSession, queryClient, supabase]);

  const setSelectedMonth = useCallback((month: string) => {
    if (!stateRef.current.months.includes(month)) return;
    setState(current => ({ ...current, selectedMonth: month, error: null }));
    void nativeStorage.setItem(selectedMonthStorageKey(stateRef.current.clubId), month);
  }, []);

  const bumpSessionEpoch = useCallback(() => {
    void queryClient.cancelQueries();
    queryClient.clear();
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
  }, [queryClient]);

  const selectClub = useCallback(async (clubId: string) => {
    const current = stateRef.current;
    if (current.isDemo || !current.userId || current.clubId === clubId) return;
    if (!current.clubs.some(club => club.id === clubId)) throw new Error('Você não participa deste clube.');
    const userId = current.userId;
    const generation = ++generationRef.current;
    const loaded = await loadClubSession(userId, clubId);
    if (generation !== generationRef.current || stateRef.current.userId !== userId || stateRef.current.isDemo) return;
    if (loaded.clubId) await nativeStorage.setItem(activeClubStorageKey(userId), loaded.clubId).catch(() => undefined);
    if (generation !== generationRef.current || stateRef.current.userId !== userId) return;
    bumpSessionEpoch();
    setState(previous => ({ ...previous, ready: true, error: null, ...loaded }));
  }, [bumpSessionEpoch, loadClubSession]);

  const resetSessionBoundary = useCallback(() => {
    generationRef.current += 1;
    void queryClient.cancelQueries();
    queryClient.clear();
    dataClientFor(null).resetDemo();
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
    setState(current => ({ ...initialState(), ready: true, selectedMonth: current.selectedMonth }));
  }, [dataClientFor, queryClient]);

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
      return;
    }
    if (!supabase) {
      resetSessionBoundary();
      return;
    }
    const pushResult = await preparePushSignOut().catch(() => ({ unlinked: false, reason: 'offline' as const }));
    // 'unassured': the session cannot unlink (MFA pending or revoked); the server refuses it too.
    if (!pushResult.unlinked && pushResult.reason !== 'stale' && pushResult.reason !== 'unassured') {
      console.warn(`Push remoto não desassociado durante logout (${pushResult.reason}).`);
    }
    try {
      await signOutCurrentDevice(supabase);
      resetSessionBoundary();
    } catch (error) {
      resetSessionBoundary();
      throw new Error(authMessage(error, 'Não foi possível sair da conta.'));
    } finally {
      clearPushSession();
    }
  }, [resetSessionBoundary, supabase]);

  const enterDemo = useCallback(async () => {
    const dataClient = dataClientFor(null);
    const cycleState = await dataClient.readCycles(true);
    const profile = await dataClient.readProfile('demo-user', true);
    generationRef.current += 1;
    void queryClient.cancelQueries();
    queryClient.clear();
    const nextEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = nextEpoch;
    setSessionEpoch(nextEpoch);
    const selectedMonth = cycleState.activeMonth || cycleState.months[0] || monthKey();
    setState({
      ready: true,
      userId: 'demo-user',
      mfaChallenge: null,
      profile,
      isDemo: true,
      isAdmin: true,
      error: null,
      selectedMonth,
      activeMonth: cycleState.activeMonth || selectedMonth,
      months: cycleState.months.length ? cycleState.months : [selectedMonth],
      clubs: [],
      clubId: null,
      clubRole: 'admin',
    });
  }, [dataClientFor, queryClient]);

  const refresh = useCallback(async (options?: { selectedMonth?: string }) => {
    if (stateRef.current.isDemo) {
      const dataClient = dataClientFor(null);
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
    if (!supabase) {
      setState(current => ({ ...current, ready: true }));
      return;
    }
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(authMessage(error, 'Não foi possível atualizar sua sessão.'));
    if (!data.session) {
      resetSessionBoundary();
      return;
    }
    if (stateRef.current.mfaChallenge) return;
    if ((await readSessionAssurance(supabase, data.session)) === 'mfa-required') {
      // A factor was verified elsewhere since this session started: the code is due here too.
      const session = data.session;
      generationRef.current += 1;
      bumpSessionEpoch();
      setState(current => ({ ...initialState(), ready: true, selectedMonth: current.selectedMonth, mfaChallenge: mfaChallengeOf(session) }));
      return;
    }
    const generation = generationRef.current;
    const refreshedUserId = data.session.user.id;
    const currentClubId = stateRef.current.clubId;
    // Memberships may have changed elsewhere (joined on the web, removed by a manager).
    const loaded = await loadClubSession(
      refreshedUserId,
      currentClubId,
      options?.selectedMonth || stateRef.current.selectedMonth,
    );
    if (generation !== generationRef.current || stateRef.current.userId !== refreshedUserId || stateRef.current.isDemo) return;
    if (loaded.clubId !== currentClubId) bumpSessionEpoch();
    setState(current => ({
      ...current,
      ready: true,
      userId: refreshedUserId,
      error: null,
      ...loaded,
    }));
  }, [bumpSessionEpoch, dataClientFor, loadClubSession, resetSessionBoundary, supabase]);

  const isSessionCurrent = useCallback((epoch: number) => sessionEpochRef.current === epoch, []);
  const recheckSession = useCallback(() => recheckRef.current(), []);

  const value = useMemo<AppContextValue>(() => ({
    ...state,
    club: state.clubs.find(club => club.id === state.clubId) || null,
    sessionEpoch,
    isSessionCurrent,
    queryClient,
    dataClient,
    isHistorical: state.selectedMonth !== state.activeMonth,
    setSelectedMonth,
    selectClub,
    signIn,
    signUp,
    signOut,
    enterDemo,
    refresh,
    recheckSession,
  }), [dataClient, enterDemo, isSessionCurrent, queryClient, recheckSession, refresh, selectClub, sessionEpoch, setSelectedMonth, signIn, signOut, signUp, state]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider value={value}>{children}</AppContext.Provider>
    </QueryClientProvider>
  );
}

export function useApp(): Omit<AppContextValue, 'sessionEpoch' | 'queryClient' | 'dataClient' | 'isHistorical'> & { isHistorical: boolean } {
  const value = React.useContext(AppContext);
  if (!value) throw new Error('useApp precisa estar dentro de AppProvider.');
  return value;
}

export function useAppInternal() {
  const value = React.useContext(AppContext);
  if (!value) throw new Error('Os hooks do aplicativo precisam estar dentro de AppProvider.');
  return value;
}
