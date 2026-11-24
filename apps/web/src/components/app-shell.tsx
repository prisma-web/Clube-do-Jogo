"use client";

import { useEffect, useMemo, useState } from "react";
import NextLink from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Compass,
  Gamepad2,
  Plus,
  Telescope,
  Trophy,
  UserRound,
  UsersRound,
} from "lucide-react";
import { useApp } from "./app-provider";
import { AuthScreen } from "./auth-screen";
import { PublicChrome, isPublicBrowsePath } from "./public-chrome";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { fetchGameOfMonth, fetchRankingData } from "@/lib/data";
import { prefetchStaleQuery, queryKey } from "@/hooks/use-stale-query";
import { useLastClub } from "@/hooks/use-last-club";
import { useNotificationBadges } from "@/hooks/use-notification-badges";
import { useModalCloseFallback } from "@/hooks/use-close-request";
import { isLandingEntry } from "@/lib/scroll-restoration";
import { CosmicAmbienceController } from "./cosmic-ambience-controller";
import { CosmicBackdrop } from "./cosmic-backdrop";
import { CosmicInteractionSounds } from "./cosmic-interaction-sounds";
import { useClub, type Club } from "./club-provider";
import { ClubMark, ClubSwitcherSheet } from "./club-switcher";
import { QuickVotingDeck } from "./quick-voting-deck";
import { clubHomeHref, sectionOf } from "@/lib/sections";
import { SlidingIndicator } from "./ui/indicator";
import { Badge } from "./ui/badge";
import { TitleMenu } from "./ui/title-menu";
import { Skeleton } from "./ui/skeleton";
import { holdTriggerClass } from "./ui/hold-press";
import { HoldListLayer } from "./ui/hold-list";
import { HoldWheelLayer } from "./ui/hold-wheel";
import { useTabMenuSpecs, useTabMenus, useTabRetap } from "./tab-menus";

// The Registrar / Lista sheets a game's quick menu opens: loaded after the shell, they are only needed after a hold.
const GameSheetsLayer = dynamic(() => import("./game/game-wheel").then((module) => module.GameSheetsLayer), { ssr: false });

function sectionLinks(club: Club | null) {
  return [
    {
      id: "clube" as const,
      label: "Clube",
      icon: UsersRound,
      href: club ? clubHomeHref(club.slug) : "/clubes",
    },
    {
      id: "explorar" as const,
      label: "Explorar",
      icon: Compass,
      // Explorar is personal: it never depends on the club picked in the Clube tab.
      href: "/jogos",
    },
    { id: "diario" as const, label: "Diário", icon: BookOpen, href: "/diario" },
    { id: "atividade" as const, label: "Atividade", icon: Bell, href: "/atividade" },
    { id: "perfil" as const, label: "Perfil", icon: UserRound, href: "/perfil" },
  ];
}

// Mantém o modo de contemplação implementado, mas fora da interface até que
// decidamos reativá-lo em um build futuro.
const SHOW_COSMIC_BACKGROUND_VIEW =
  process.env.NEXT_PUBLIC_SHOW_COSMIC_BACKGROUND_VIEW === "true";

const atmosphereLights = [
  {
    left: "7%",
    top: "12%",
    size: "3px",
    duration: "12s",
    delay: "-4s",
  },
  {
    left: "15%",
    top: "38%",
    size: "5px",
    duration: "15s",
    delay: "-9s",
  },
  {
    left: "24%",
    top: "71%",
    size: "2px",
    duration: "11s",
    delay: "-2s",
  },
  {
    left: "32%",
    top: "21%",
    size: "3px",
    duration: "14s",
    delay: "-11s",
  },
  {
    left: "40%",
    top: "54%",
    size: "4px",
    duration: "16s",
    delay: "-5s",
  },
  {
    left: "48%",
    top: "84%",
    size: "2px",
    duration: "12s",
    delay: "-7s",
  },
  {
    left: "56%",
    top: "29%",
    size: "4px",
    duration: "13s",
    delay: "-1s",
  },
  {
    left: "63%",
    top: "64%",
    size: "3px",
    duration: "17s",
    delay: "-13s",
  },
  {
    left: "71%",
    top: "16%",
    size: "2px",
    duration: "10s",
    delay: "-6s",
  },
  {
    left: "79%",
    top: "47%",
    size: "5px",
    duration: "15s",
    delay: "-3s",
  },
  {
    left: "88%",
    top: "76%",
    size: "3px",
    duration: "13s",
    delay: "-10s",
  },
  {
    left: "94%",
    top: "27%",
    size: "2px",
    duration: "11s",
    delay: "-8s",
  },
] as const;

const BARE_ROUTES = ["/", "/entrar", "/recuperar-senha", "/verificar"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { clubId, club, clubs, loading: clubsLoading, accountId } = useClub();
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    sessionKnown,
    isDemo,
    selectedMonth: chosenMonth,
    isHistorical: chosenIsHistorical,
    activeCycle,
    cycles,
    theme,
  } = useApp();
  // The club screens show the open cycle (no month selector): warm the same cache entries.
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const lastClub = useLastClub(club, clubs);
  const badges = useNotificationBadges(accountId);
  const section = sectionOf(pathname);
  const links = useMemo(() => sectionLinks(lastClub), [lastClub]);
  // Each section's shortcuts: held on a phone tab, right-clicked (or the menu key) on a sidebar item.
  const menuSpecs = useTabMenuSpecs({ clubs, current: club || lastClub, userId: user?.id ?? null, unread: badges.total });
  const tabMenus = useTabMenus(menuSpecs, "ArrowUp");
  const sideMenus = useTabMenus(menuSpecs, "menu");
  const retap = useTabRetap();
  useModalCloseFallback();

  // Entries reached inside the app can go back in it; the entry the app was opened on (a shared
  // link, a fresh tab) cannot, so its "‹ Voltar" falls back to the parent route instead of leaving.
  useEffect(() => {
    if (isLandingEntry() || window.history.state?.__clubeHasAppBack) return;
    window.history.replaceState({ ...window.history.state, __clubeHasAppBack: true }, "");
  }, [pathname]);

  useEffect(() => {
    if (!backgroundOnly) return;
    document
      .querySelector<HTMLButtonElement>("button[aria-label='Fechar novidades']")
      ?.click();
    document.documentElement.dataset.cosmicBackgroundOnly = "true";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBackgroundOnly(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      delete document.documentElement.dataset.cosmicBackgroundOnly;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [backgroundOnly]);


  // Warm the club page and its voting page, the two club screens a member opens most. The personal library is not prefetched:
  // it can be large and many members never open it from a club screen.
  const hasCycles = cycles.length > 0;
  useEffect(() => {
    if (!user || !clubId || authLoading) return;
    let cancelled = false;
    const warmApp = () => {
      if (cancelled) return;
      [
        ...sectionLinks(club).map((item) => item.href),
        ...(club ? [`/c/${club.slug}/ranking`] : []),
      ].forEach((route) => router.prefetch(route));
      if (!hasCycles) return;
      const supabase = createClient(clubId);
      void prefetchStaleQuery(
        queryKey(
          user.id,
          clubId,
          `ranking:${selectedMonth}:${isHistorical}:${user.id}`,
        ),
        () =>
          fetchRankingData(
            supabase,
            selectedMonth,
            user.id,
            isDemo,
            isHistorical,
            clubId,
          ),
        60_000,
      ).catch(() => undefined);
      void prefetchStaleQuery(
        queryKey(user.id, clubId, `game-of-month:${selectedMonth}`),
        () => fetchGameOfMonth(supabase, selectedMonth, isDemo),
        60_000,
      ).catch(() => undefined);
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: IdleRequestCallback,
        options?: IdleRequestOptions,
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const usesIdleCallback = Boolean(idleWindow.requestIdleCallback);
    const idleId = usesIdleCallback
      ? idleWindow.requestIdleCallback!(warmApp, { timeout: 1_500 })
      : window.setTimeout(warmApp, 500);
    return () => {
      cancelled = true;
      if (usesIdleCallback) idleWindow.cancelIdleCallback?.(idleId);
      else window.clearTimeout(idleId);
    };
  }, [
    authLoading,
    hasCycles,
    isDemo,
    isHistorical,
    router,
    selectedMonth,
    user,
    clubId,
    club,
  ]);


  if (
    BARE_ROUTES.includes(pathname) ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/convite/") ||
    pathname.startsWith("/legal/")
  )
    return <>{children}</>;
  // Só a abertura do app (sessão ainda desconhecida) ou a falta de sessão trocam o shell pela tela de entrada.
  // Enquanto o estado de um clube carrega (ex.: ir de Perfil para a aba Clube), o shell continua montado e só o
  // conteúdo espera: trocar tudo pela tela de abertura fazia a tela inteira piscar a cada troca de aba.
  // Profiles, lists and the catalog are readable without an account (docs/public-profiles.md).
  if (sessionKnown && !user && isPublicBrowsePath(pathname)) return <PublicChrome>{children}</PublicChrome>;
  if (!sessionKnown || !user) return <AuthScreen loading={!sessionKnown} />;

  if (backgroundOnly && theme === "cosmic-campfire") {
    return (
      <div className="theme-shell cosmic-background-only relative isolate min-h-svh overflow-hidden">
        <CosmicBackdrop />
        <CosmicAmbienceController />
        <CosmicInteractionSounds />
        <button
          type="button"
          onClick={() => setBackgroundOnly(false)}
          aria-label="Voltar para o aplicativo"
          title="Voltar para o aplicativo"
          className="cosmic-background-return fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-50 grid size-11 place-items-center border"
        >
          <ArrowLeft className="size-4" />
        </button>
      </div>
    );
  }

  const clubSub = pathname.match(/^\/c\/[^/]+\/([^/]+)/)?.[1];

  return (
    <div className="theme-shell relative isolate min-h-svh text-label">
      <CosmicBackdrop />
      <CosmicAmbienceController />
      <CosmicInteractionSounds />
      <QuickVotingDeck />
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <div className="theme-ambient pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <div className="theme-effects pointer-events-none fixed inset-0 z-20 overflow-hidden" aria-hidden="true">
        <span className="cosmic-orbit-glyph" />
        {atmosphereLights.map((light, index) => (
          <i
            key={index}
            className="theme-light absolute rounded-full"
            style={{
              left: light.left,
              top: light.top,
              width: light.size,
              height: light.size,
              animationDuration: light.duration,
              animationDelay: light.delay,
            }}
          />
        ))}
      </div>

      {/* Desktop: sidebar flutuante de vidro. */}
      <aside className="shell-sidebar glass fixed bottom-3 left-3 top-3 z-50 hidden w-[var(--sidebar-w)] flex-col overflow-hidden rounded-[calc(var(--r-control)+12px)] min-[900px]:flex">
        <NextLink
          href={lastClub ? clubHomeHref(lastClub.slug) : "/clubes"}
          scroll={false}
          className="flex h-16 shrink-0 items-center gap-2.5 px-5"
        >
          <span className="theme-logo grid size-8 shrink-0 place-items-center rounded-[calc(var(--r-control)-2px)] bg-accent text-accent-fg">
            <Gamepad2 className="size-[18px]" />
          </span>
          <strong className="font-display truncate text-headline">Clube do Jogo</strong>
        </NextLink>
        <nav aria-label="Navegação principal" className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <div className="flex items-center justify-between px-2 pb-1 pt-2">
            <span className="text-footnote font-semibold text-label-2">Clubes</span>
            <NextLink
              href="/clubes"
              aria-label="Criar ou entrar em um clube"
              title="Criar ou entrar em um clube"
              className="hit grid size-7 place-items-center rounded-full text-label-2 transition-colors hover:bg-fill-3 hover:text-label"
            >
              <Plus className="size-4" />
            </NextLink>
          </div>
          <div className="relative">
            <SlidingIndicator
              watch={pathname}
              find={(root) => root.querySelector<HTMLElement>("[data-nav-active='true']")}
              className="rounded-control bg-accent-soft"
            />
            {clubsLoading && clubs.length === 0 ? (
              <div className="space-y-1 py-0.5" aria-label="Carregando clubes">
                {[0, 1].map((index) => (
                  <div key={index} className="flex h-11 items-center gap-3 px-2">
                    <Skeleton className="size-7 rounded-[30%]" />
                    <Skeleton className="h-3.5 flex-1" />
                  </div>
                ))}
              </div>
            ) : (
              clubs.map((item) => {
                const current = item.id === club?.id && section === "clube";
                return (
                  <div key={item.id}>
                    <NextLink
                      href={clubHomeHref(item.slug)}
                      scroll={false}
                      onClick={(event) => retap(event, clubHomeHref(item.slug), current)}
                      aria-current={current && !clubSub ? "page" : undefined}
                      data-nav-active={current && !clubSub}
                      className={cn(
                        "relative flex h-11 items-center gap-3 rounded-control px-2 text-subhead transition-colors hover:bg-fill-4",
                        current ? "font-semibold text-label" : "text-label-2",
                      )}
                    >
                      <ClubMark club={item} className="size-7 text-caption2" />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <Badge count={badges.byClub[item.id]} label={`${badges.byClub[item.id] || 0} não lidas`} />
                    </NextLink>
                    {current && (
                      <div className="mb-1 ml-[1.375rem] border-l border-separator pl-3">
                        <NextLink
                          href={`/c/${item.slug}/ranking`}
                          scroll={false}
                          onClick={(event) => retap(event, `/c/${item.slug}/ranking`, false)}
                          aria-current={clubSub === "ranking" ? "page" : undefined}
                          data-nav-active={clubSub === "ranking"}
                          className={cn(
                            "relative flex h-10 items-center gap-2.5 rounded-control px-2 text-subhead transition-colors hover:bg-fill-4",
                            clubSub === "ranking" ? "font-semibold text-label" : "text-label-2",
                          )}
                        >
                          <Trophy className="size-4" /> Votação
                        </NextLink>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {!clubsLoading && clubs.length === 0 && (
              <NextLink
                href="/clubes"
                data-nav-active={pathname === "/clubes"}
                className="relative flex h-11 items-center gap-3 rounded-control px-2 text-subhead text-label-2 hover:bg-fill-4"
              >
                <UsersRound className="size-5" /> Encontrar um clube
              </NextLink>
            )}
            <div className="my-3 h-px bg-separator" />
            {links.slice(1).map((item) => {
              const active = section === item.id;
              const Icon = item.icon;
              return (
                <NextLink
                  key={item.id}
                  href={item.href}
                  scroll={false}
                  {...sideMenus[item.id]}
                  onClick={(event) => retap(event, item.href, active)}
                  draggable={false}
                  aria-keyshortcuts="Shift+F10"
                  aria-current={active ? "page" : undefined}
                  data-nav-active={active}
                  className={cn(
                    holdTriggerClass,
                    "relative flex h-11 items-center gap-3 rounded-control px-2.5 text-subhead transition-colors hover:bg-fill-4",
                    active ? "font-semibold text-accent-text" : "text-label-2",
                  )}
                >
                  <Icon className="size-5" />
                  <span className="flex-1">{item.label}</span>
                  {item.id === "atividade" && (
                    <Badge count={badges.total} label={`${badges.total} notificações não lidas`} />
                  )}
                </NextLink>
              );
            })}
          </div>
        </nav>
        <div className="shrink-0 p-2 hairline-t">
          <UserMenu desktop />
        </div>
      </aside>

      {/* Celular: barra superior. Na aba Clube o título é um title menu que abre os clubes. */}
      <header className="shell-topbar sticky top-0 z-40 pt-[env(safe-area-inset-top)] min-[900px]:hidden">
        <div className="flex h-14 items-center gap-2 px-4">
          <div className="min-w-0 flex-1">
            {section === "clube" && (club || lastClub) ? (
              <TitleMenu
                title={(club || lastClub)!.name}
                aria-expanded={switcherOpen}
                onClick={() => setSwitcherOpen(true)}
                badge={<Badge dot={Object.keys(badges.byClub).some((id) => id !== (club || lastClub)?.id && badges.byClub[id] > 0)} label="Outros clubes com novidades" />}
              />
            ) : (
              <span className="font-display block truncate text-title3 text-label">
                {links.find((item) => item.id === section)?.label ?? "Clube do Jogo"}
              </span>
            )}
          </div>
          <UserMenu />
        </div>
      </header>

      <main className="shell-main relative z-10 mx-auto w-full max-w-5xl px-4 pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+2rem)] pt-3 sm:px-8 min-[900px]:ml-[calc(var(--sidebar-w)+0.75rem)] min-[900px]:w-[calc(100%-var(--sidebar-w)-0.75rem)] min-[900px]:max-w-none min-[900px]:px-10 min-[900px]:pb-12 min-[900px]:pt-8 min-[1400px]:px-14">
        {authLoading ? <div aria-busy="true" className="min-h-[70svh]" /> : children}
      </main>

      {SHOW_COSMIC_BACKGROUND_VIEW && theme === "cosmic-campfire" && (
        <button
          type="button"
          onClick={() => setBackgroundOnly(true)}
          aria-label="Apreciar plano de fundo"
          title="Apreciar plano de fundo"
          className="cosmic-background-view fixed bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+1.5rem)] right-4 z-40 grid size-11 place-items-center border min-[900px]:bottom-5"
        >
          <Telescope className="size-4" />
        </button>
      )}

      {/* Celular: tab bar flutuante de vidro. Só o indicador se move na troca de aba. */}
      <div className="shell-tabbar-fade pointer-events-none fixed inset-x-0 bottom-0 z-40 h-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+2.5rem)] min-[900px]:hidden" aria-hidden />
      <nav
        aria-label="Navegação principal"
        className="shell-tabbar glass fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 mx-auto h-[var(--tabbar-h)] max-w-md rounded-button p-1 min-[900px]:hidden"
      >
        <div className="relative grid h-full grid-cols-5">
          <SlidingIndicator
            watch={section}
            find={(root) => root.querySelector<HTMLElement>("[aria-current='page']")}
            className="rounded-[max(0px,calc(var(--r-button)-4px))] bg-fill-3"
          />
          {links.map((item) => {
            const active = section === item.id;
            const Icon = item.icon;
            // Hold: the section's shortcuts as a list (components/tab-menus.tsx).
            const menu = tabMenus[item.id];
            return (
              <NextLink
                key={item.id}
                href={item.href}
                scroll={false}
                {...menu}
                onClick={(event) => retap(event, item.href, active)}
                draggable={false}
                aria-keyshortcuts="ArrowUp"
                aria-current={active ? "page" : undefined}
                className={cn(
                  holdTriggerClass,
                  "relative z-10 flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[max(0px,calc(var(--r-button)-4px))] text-[10px] font-medium leading-3 transition-colors",
                  active ? "text-accent-text" : "text-label-2",
                )}
              >
                <span className="relative">
                  <Icon className="size-[22px]" strokeWidth={active ? 2.3 : 1.9} />
                  {item.id === "atividade" && (
                    <Badge
                      count={badges.total}
                      label={`${badges.total} notificações não lidas`}
                      className="absolute -right-2.5 -top-1.5"
                    />
                  )}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </NextLink>
            );
          })}
        </div>
      </nav>

      <ClubSwitcherSheet open={switcherOpen} onOpenChange={setSwitcherOpen} badges={badges.byClub} />
      <HoldWheelLayer />
      <HoldListLayer />
      <GameSheetsLayer />
    </div>
  );
}
