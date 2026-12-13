"use client";

import { LibraryAddButton } from "@/components/library/library-page";
import { useEffect, useMemo, useState } from "react";
import NextLink from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAppRouter } from "@/hooks/use-app-router";
import {
  ArrowLeft,
  Bell,
  House,
  LibraryBig,
  Plus,
  Search,
  Telescope,
  UsersRound,
} from "lucide-react";
import { useAppPick } from "./app-provider";
import { AuthScreen } from "./auth-screen";
import { PublicChrome, isPublicBrowsePath } from "./public-chrome";
import { AccountLink, UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { rankingQuery, useClientSession, useNotificationBadges } from "@clube-do-jogo/client";
import { useLastClub } from "@/hooks/use-last-club";
import { useModalCloseFallback } from "@/hooks/use-back-dismiss";
import { useClub, type Club } from "./club-provider";
import { ClubSettingsLink } from "./club/club-settings-link";
import { ClubMark, ClubSwitcherSheet } from "./club-switcher";
import { clubHomeHref, isClubHome, isMainScreen, sectionOf, showsPhoneTabBar } from "@/lib/sections";
import { SlidingIndicator } from "./ui/indicator";
import { BrandMark } from "./ui/auth-frame";
import { Badge } from "./ui/badge";
import { TitleMenu } from "./ui/title-menu";
import { Skeleton } from "./ui/skeleton";
import { holdTriggerClass } from "./ui/hold-press";
import { HoldListLayer } from "./ui/hold-list";
import { HoldWheelLayer } from "./ui/hold-wheel";
import { QuestMarker } from "./quest-marker";
import { useTabMenuSpecs, useTabMenus, useTabRetap } from "./tab-menus";
import { useTabPress } from "./use-tab-press";

const GameSheetsLayer = dynamic(() => import("./game/game-wheel").then((module) => module.GameSheetsLayer), { ssr: false });
const QuickVotingDeck = dynamic(() => import("./quick-voting-deck-entry").then((module) => module.QuickVotingDeck), { ssr: false });
const ThemeScene = dynamic(() => import("./theme-scene").then((module) => module.ThemeScene), { ssr: false });
const CosmicHearthScene = dynamic(() => import("./cosmic-hearth-scene").then((module) => module.CosmicHearthScene), { ssr: false });
const CosmicAmbienceController = dynamic(() => import("./cosmic-ambience-controller").then((module) => module.CosmicAmbienceController), { ssr: false });
const CosmicInteractionSounds = dynamic(() => import("./cosmic-interaction-sounds").then((module) => module.CosmicInteractionSounds), { ssr: false });

function sectionLinks(club: Club | null) {
  return [
    { id: "inicio" as const, label: "Início", icon: House, href: "/inicio" },
    { id: "clube" as const, label: "Clube", icon: UsersRound, href: club ? clubHomeHref(club.slug) : "/clubes" },
    { id: "buscar" as const, label: "Buscar", icon: Search, href: "/jogos" },
    { id: "biblioteca" as const, label: "Biblioteca", icon: LibraryBig, href: "/biblioteca" },
  ];
}

function NotificationsLink({ count, known }: { count: number; known: boolean }) {
  return (
    <NextLink
      href="/atividade"
      aria-label={count ? `Notificações, ${count} não lidas` : "Notificações"}
      title="Notificações"
      className="relative grid size-11 shrink-0 place-items-center rounded-button text-label-2 transition-colors hover:bg-fill-4 hover:text-label"
    >
      <Bell aria-hidden className="size-[22px]" />
      <QuestMarker count={known ? count : null} className="absolute right-0.5 top-0.5" />
    </NextLink>
  );
}

const SHOW_COSMIC_BACKGROUND_VIEW =
  process.env.NEXT_PUBLIC_SHOW_COSMIC_BACKGROUND_VIEW === "true";

const BARE_ROUTES = ["/", "/entrar", "/recuperar-senha", "/verificar"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { clubId, club, clubs, loading: clubsLoading, accountId } = useClub();
  const pathname = usePathname();
  const router = useAppRouter();
  const {
    user,
    authLoading,
    sessionKnown,
    selectedMonth: chosenMonth,
    isHistorical: chosenIsHistorical,
    activeCycle,
    cycles,
    theme,
  } = useAppPick("user", "authLoading", "sessionKnown", "selectedMonth", "isHistorical", "activeCycle", "cycles", "theme");
  const clientSession = useClientSession();
  const queryClient = useQueryClient();
  const selectedMonth = activeCycle?.month ?? chosenMonth;
  const isHistorical = activeCycle ? false : chosenIsHistorical;
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const lastClub = useLastClub(club, clubs);
  const badges = useNotificationBadges();
  const section = sectionOf(pathname);
  const mainScreen = isMainScreen(pathname);
  const phoneTabBar = showsPhoneTabBar(pathname);
  const [shownSection, setShownSection] = useState(section);
  const [iconPop, setIconPop] = useState(0);
  if (section !== shownSection) {
    setShownSection(section);
    setIconPop((count) => count + 1);
  }
  const links = useMemo(() => sectionLinks(lastClub), [lastClub]);
  const menuSpecs = useTabMenuSpecs({ clubs, current: club || lastClub, unread: badges.total });
  const tabMenus = useTabMenus(menuSpecs, "ArrowUp");
  const sideMenus = useTabMenus(menuSpecs, "menu");
  const retap = useTabRetap();
  const tabPress = useTabPress({
    current: section,
    prefetch: (id) => {
      const href = links.find((item) => item.id === id)?.href;
      if (href) router.prefetch(href);
    },
  });
  const litSection = tabPress.lit ?? section;
  useModalCloseFallback();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.phoneTabbar = String(phoneTabBar);
    return () => {
      delete root.dataset.phoneTabbar;
    };
  }, [phoneTabBar]);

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


  const hasCycles = cycles.length > 0;
  useEffect(() => {
    if (!user || !clubId || authLoading) return;
    let cancelled = false;
    const warmApp = () => {
      if (cancelled) return;
      sectionLinks(club).forEach((item) => router.prefetch(item.href));
      if (!hasCycles || !clientSession.ready) return;
      void queryClient.prefetchQuery({ ...rankingQuery(clientSession, selectedMonth, isHistorical), staleTime: 60_000 });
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
    clientSession,
    hasCycles,
    isHistorical,
    queryClient,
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
  if (sessionKnown && !user && isPublicBrowsePath(pathname)) return <PublicChrome>{children}</PublicChrome>;
  if (!sessionKnown || !user) return <AuthScreen loading={!sessionKnown} />;

  if (backgroundOnly && theme === "cosmic-campfire") {
    return (
      <div className="theme-shell cosmic-background-only relative isolate min-h-svh overflow-hidden">
        <CosmicHearthScene />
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

  const sideLink = (item: (typeof links)[number]) => {
    const active = section === item.id;
    const Icon = item.icon;
    return (
      <NextLink
        key={item.id}
        href={item.href}
        scroll={false}
        {...sideMenus[item.id]}
        onClick={(event) => retap(event, item.href)}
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
      </NextLink>
    );
  };

  return (
    <div className="theme-shell relative isolate min-h-svh text-label" data-section={section} data-phone-tabbar={phoneTabBar}>
      {theme === "cosmic-campfire" && (
        <>
          <CosmicHearthScene />
          <CosmicAmbienceController />
          <CosmicInteractionSounds />
        </>
      )}
      {section === "clube" && <QuickVotingDeck />}
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <div className="theme-ambient pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      {(theme === "luminous-grove" || theme === "cosmic-campfire") && <ThemeScene />}

      <aside className="shell-sidebar glass fixed bottom-3 left-3 top-3 z-50 hidden w-[var(--sidebar-w)] flex-col overflow-hidden rounded-[calc(var(--r-control)+12px)] min-[900px]:flex">
        <div className="flex h-16 shrink-0 items-center gap-1 pl-5 pr-3">
          <NextLink href="/inicio" scroll={false} className="flex min-w-0 flex-1 items-center gap-2.5">
            <BrandMark className="size-8" />
            <strong className="font-display truncate text-headline">Clube do Jogo</strong>
          </NextLink>
          <NotificationsLink count={badges.total} known={badges.known} />
        </div>
        <nav aria-label="Navegação principal" className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <div className="relative">
            <SlidingIndicator
              watch={pathname}
              find={(root) => root.querySelector<HTMLElement>("[data-nav-active='true']")}
              className="shell-nav-indicator rounded-control bg-accent-soft"
            />
            {sideLink(links[0])}
            <div className="relative flex items-center justify-between px-2 pb-1 pt-3">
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
                  <NextLink
                    key={item.id}
                    href={clubHomeHref(item.slug)}
                    scroll={false}
                    onClick={(event) => retap(event, clubHomeHref(item.slug))}
                    aria-current={current ? "page" : undefined}
                    data-nav-active={current}
                    className={cn(
                      "relative flex h-11 items-center gap-3 rounded-control px-2 text-subhead transition-colors hover:bg-fill-4",
                      current ? "font-semibold text-label" : "text-label-2",
                    )}
                  >
                    <ClubMark club={item} className="size-7 text-caption2" />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <Badge count={badges.byClub[item.id]} label={`${badges.byClub[item.id] || 0} não lidas`} />
                  </NextLink>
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
            {links.slice(2).map(sideLink)}
          </div>
        </nav>
        <div className="shrink-0 p-2 hairline-t">
          <UserMenu />
        </div>
      </aside>

      {mainScreen && (
        <header className="shell-topbar sticky top-0 z-40 pt-[env(safe-area-inset-top)] min-[900px]:hidden">
          <div className="flex h-14 items-center gap-1 pl-4 pr-3">
            <div className="min-w-0 flex-1">
              {section === "clube" && pathname !== "/clubes" && (club || lastClub) ? (
                <TitleMenu
                  title={(club || lastClub)!.name}
                  aria-expanded={switcherOpen}
                  onClick={() => setSwitcherOpen(true)}
                  badge={<Badge dot={Object.keys(badges.byClub).some((id) => id !== (club || lastClub)?.id && badges.byClub[id] > 0)} label="Outros clubes com novidades" />}
                />
              ) : (
                <span className="font-display block truncate text-title3 text-label">
                  {pathname === "/clubes" ? "Clubes" : links.find((item) => item.id === section)?.label}
                </span>
              )}
            </div>
            {club && isClubHome(pathname) && <ClubSettingsLink slug={club.slug} />}
            {pathname === "/biblioteca" && <LibraryAddButton />}
            <NotificationsLink count={badges.total} known={badges.known} />
            <AccountLink />
          </div>
        </header>
      )}

      <main
        className={cn(
          "shell-main relative z-10 mx-auto w-full max-w-5xl px-4 pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+2rem)] sm:px-8 min-[900px]:ml-[calc(var(--sidebar-w)+0.75rem)] min-[900px]:w-[calc(100%-var(--sidebar-w)-0.75rem)] min-[900px]:max-w-none min-[900px]:px-10 min-[900px]:pb-12 min-[900px]:pt-8 min-[1400px]:px-14",
          mainScreen
            ? "pt-3"
            : "pt-[calc(env(safe-area-inset-top)+0.75rem)] [--page-header-safe:env(safe-area-inset-top)]",
        )}
      >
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

      {phoneTabBar && (
        <>
          <div className="shell-tabbar-fade pointer-events-none fixed inset-x-0 bottom-0 z-40 h-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+2.5rem)] min-[900px]:hidden" aria-hidden />
          <nav
            aria-label="Navegação principal"
            className="shell-tabbar glass fixed inset-x-3 bottom-[var(--tabbar-gap)] z-50 mx-auto h-[var(--tabbar-h)] max-w-[20rem] rounded-button p-1 min-[900px]:hidden"
          >
            <div className="relative grid h-full grid-cols-4">
              <SlidingIndicator
                instant
                watch={litSection}
                find={(root) => root.querySelector<HTMLElement>("[data-lit='true']")}
                className="shell-tab-indicator rounded-[max(0px,calc(var(--r-button)-4px))] bg-fill-3"
              />
              {links.map((item) => {
                const active = section === item.id;
                const lit = litSection === item.id;
                const Icon = item.icon;
                const menu = tabMenus[item.id];
                const pointer = tabPress.pointer(item.id);
                return (
                  <NextLink
                    key={item.id}
                    href={item.href}
                    scroll={false}
                    {...menu}
                    data-lit={lit}
                    onPointerDown={(event) => {
                      menu.onPointerDown(event);
                      pointer.onPointerDown(event);
                    }}
                    onPointerUp={(event) => {
                      menu.onPointerUp(event);
                      pointer.onPointerUp();
                    }}
                    onPointerCancel={(event) => {
                      menu.onPointerCancel(event);
                      pointer.onPointerCancel();
                    }}
                    onPointerLeave={pointer.onPointerLeave}
                    onClick={(event) => {
                      if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) tabPress.commit(item.id);
                      retap(event, item.href);
                    }}
                    draggable={false}
                    aria-keyshortcuts="ArrowUp"
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      holdTriggerClass,
                      "relative z-10 flex min-w-0 flex-col items-center justify-center gap-px rounded-[max(0px,calc(var(--r-button)-4px))] text-[10px] font-medium leading-3",
                      lit ? "text-accent-text" : "text-label-2",
                    )}
                  >
                    <span className="relative">
                      <span
                        key={active ? iconPop : 0}
                        className={cn("block", active && iconPop > 0 && "ui-tab-pop")}
                      >
                        <Icon className="size-[21px]" strokeWidth={lit ? 2.3 : 1.9} />
                      </span>
                    </span>
                    <span className="max-w-full truncate">{item.label}</span>
                  </NextLink>
                );
              })}
            </div>
          </nav>
        </>
      )}

      <ClubSwitcherSheet open={switcherOpen} onOpenChange={setSwitcherOpen} badges={badges.byClub} />
      <HoldWheelLayer />
      <HoldListLayer />
      <GameSheetsLayer />
    </div>
  );
}
