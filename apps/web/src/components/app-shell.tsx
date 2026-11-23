"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/app-link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Compass,
  Gamepad2,
  Library,
  Telescope,
  Trophy,
  UserRound,
} from "lucide-react";
import { useApp } from "./app-provider";
import { AuthScreen } from "./auth-screen";
import { MonthSelector } from "./month-selector";
import { UserMenu } from "./user-menu";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  fetchGameOfMonth,
  fetchProfileWithGames,
  fetchRankingData,
} from "@/lib/data";
import { prefetchStaleQuery } from "@/hooks/use-stale-query";
import { CosmicAmbienceController } from "./cosmic-ambience-controller";
import { CosmicBackdrop } from "./cosmic-backdrop";
import { CosmicInteractionSounds } from "./cosmic-interaction-sounds";
import { useClub } from "./club-provider";
import { ClubSwitcher } from "./club-switcher";
import { QuickVotingDeck } from "./quick-voting-deck";

const navigation: Array<{
  href: string;
  label: string;
  mobileLabel?: string;
  icon: typeof Gamepad2;
}> = [
  { href: "/jogo-do-mes", label: "Jogo do mês", icon: Gamepad2 },
  { href: "/ranking", label: "Ranking", icon: Trophy },
  {
    href: "/jogos",
    label: "Todos os jogos",
    mobileLabel: "Explorar",
    icon: Compass,
  },
  { href: "/seus-jogos", label: "Meus Jogos", icon: Library },
  { href: "/perfil", label: "Perfil", icon: UserRound },
];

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
    drift: "18px",
  },
  {
    left: "15%",
    top: "38%",
    size: "5px",
    duration: "15s",
    delay: "-9s",
    drift: "-14px",
  },
  {
    left: "24%",
    top: "71%",
    size: "2px",
    duration: "11s",
    delay: "-2s",
    drift: "22px",
  },
  {
    left: "32%",
    top: "21%",
    size: "3px",
    duration: "14s",
    delay: "-11s",
    drift: "-18px",
  },
  {
    left: "40%",
    top: "54%",
    size: "4px",
    duration: "16s",
    delay: "-5s",
    drift: "14px",
  },
  {
    left: "48%",
    top: "84%",
    size: "2px",
    duration: "12s",
    delay: "-7s",
    drift: "-20px",
  },
  {
    left: "56%",
    top: "29%",
    size: "4px",
    duration: "13s",
    delay: "-1s",
    drift: "17px",
  },
  {
    left: "63%",
    top: "64%",
    size: "3px",
    duration: "17s",
    delay: "-13s",
    drift: "-16px",
  },
  {
    left: "71%",
    top: "16%",
    size: "2px",
    duration: "10s",
    delay: "-6s",
    drift: "13px",
  },
  {
    left: "79%",
    top: "47%",
    size: "5px",
    duration: "15s",
    delay: "-3s",
    drift: "-22px",
  },
  {
    left: "88%",
    top: "76%",
    size: "3px",
    duration: "13s",
    delay: "-10s",
    drift: "16px",
  },
  {
    left: "94%",
    top: "27%",
    size: "2px",
    duration: "11s",
    delay: "-8s",
    drift: "-12px",
  },
] as const;

function isNavigationActive(pathname: string, href: string) {
  return href === "/perfil"
    ? pathname === "/perfil"
    : pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { clubId, club } = useClub();
  const personalNavigation: typeof navigation = [
    { href: "/meus-jogos", label: "Meus Jogos", icon: Library },
    { href: "/jogos", label: "Explorar", icon: Compass },
    { href: "/clubes", label: "Clubes", icon: Gamepad2 },
    { href: "/perfil", label: "Perfil", icon: UserRound },
    { href: "/conta", label: "Conta", icon: UserRound },
  ];
  const scopedNavigation = club
    ? navigation.map((item) => ({
        ...item,
        label: item.href === "/jogo-do-mes" ? "Jogo do ciclo" : item.label,
        href:
          item.href === "/seus-jogos"
            ? "/meus-jogos"
            : ["/jogo-do-mes", "/ranking", "/jogos"].includes(item.href)
              ? `/c/${club.slug}${item.href}`
              : item.href,
      }))
    : personalNavigation;
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    isDemo,
    selectedMonth,
    isHistorical,
    clubRevision,
    cycles,
    theme,
  } = useApp();
  const [navVisible, setNavVisible] = useState(true);
  const [backgroundOnly, setBackgroundOnly] = useState(false);
  const lastScroll = useRef(0);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      window.history.replaceState(
        { ...window.history.state, __clubeHasAppBack: true },
        "",
        window.location.href,
      );
      previousPath.current = pathname;
    }
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => {
      const current = Math.max(window.scrollY, 0);
      const delta = current - lastScroll.current;
      const atPageEnd =
        current + window.innerHeight >=
        document.documentElement.scrollHeight - 24;
      if (current <= 12 || atPageEnd) setNavVisible(true);
      else if (delta > 7) setNavVisible(false);
      else if (delta < -7) setNavVisible(true);
      lastScroll.current = current;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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

  useEffect(() => {
    if (!user || !clubId) return;
    let cancelled = false;
    const warmApp = () => {
      if (cancelled) return;
      [...navigation.map((item) => item.href), "/configuracoes"].forEach(
        (route) =>
          router.prefetch(
            ["/jogo-do-mes", "/ranking", "/jogos", "/configuracoes"].includes(
              route,
            ) && club
              ? `/c/${club.slug}${route}`
              : route,
          ),
      );
      const supabase = createClient(clubId);
      void prefetchStaleQuery(
        `${user.id}:${clubId}:profile-games:${user.id}`,
        () => fetchProfileWithGames(supabase, user.id, isDemo),
        120_000,
      ).catch(() => undefined);
      void prefetchStaleQuery(
        `${user.id}:${clubId}:ranking:${selectedMonth}:${isHistorical}:${user.id}:${clubRevision}`,
        () =>
          fetchRankingData(
            supabase,
            selectedMonth,
            user.id,
            isDemo,
            isHistorical,
          ),
        60_000,
      ).catch(() => undefined);
      void prefetchStaleQuery(
        `${user.id}:${clubId}:game-of-month:${selectedMonth}:${clubRevision}`,
        () =>
          isDemo
            ? Promise.resolve(
                cycles.find((item) => item.month === selectedMonth)?.game ||
                  null,
              )
            : fetchGameOfMonth(supabase, selectedMonth, false),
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
    clubRevision,
    cycles,
    isDemo,
    isHistorical,
    router,
    selectedMonth,
    user,
    clubId,
    club,
  ]);

  if (
    pathname === "/" ||
    pathname === "/entrar" ||
    pathname.startsWith("/auth/") ||
    pathname === "/recuperar-senha" ||
    pathname.startsWith("/convite/") ||
    pathname.startsWith("/legal/")
  )
    return <>{children}</>;
  if (authLoading || !user) return <AuthScreen loading={authLoading} />;

  const detailRoute =
    pathname.startsWith("/jogos/") || pathname.startsWith("/perfil/");

  if (backgroundOnly && theme === "cosmic-campfire") {
    return (
      <div className="theme-shell cosmic-background-only relative isolate min-h-dvh overflow-hidden text-zinc-100">
        <CosmicBackdrop />
        <CosmicAmbienceController />
        <CosmicInteractionSounds />
        <button
          type="button"
          onClick={() => setBackgroundOnly(false)}
          aria-label="Voltar para o aplicativo"
          title="Voltar para o aplicativo"
          className="cosmic-background-return fixed right-4 top-[max(1rem,env(safe-area-inset-top))] z-50 grid size-10 place-items-center border"
        >
          <ArrowLeft className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="theme-shell relative isolate min-h-dvh text-zinc-100">
      <CosmicBackdrop />
      <CosmicAmbienceController />
      <CosmicInteractionSounds />
      <QuickVotingDeck />
      <div
        className="theme-pattern pointer-events-none fixed inset-0 z-0"
        aria-hidden="true"
      />
      <div
        className="theme-ambient pointer-events-none fixed inset-x-0 top-0 z-0 h-80 min-[960px]:bottom-0 min-[960px]:left-56 min-[960px]:h-auto"
        aria-hidden="true"
      />
      <div
        className="theme-effects pointer-events-none fixed inset-0 z-20 overflow-hidden"
        aria-hidden="true"
      >
        <span className="cosmic-orbit-glyph" />
        {atmosphereLights.map((light, index) => (
          <i
            key={index}
            className="theme-light absolute rounded-full"
            style={
              {
                left: light.left,
                top: light.top,
                width: light.size,
                height: light.size,
                animationDuration: light.duration,
                animationDelay: light.delay,
                "--light-drift": light.drift,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <aside className="theme-nav theme-sidebar fixed inset-y-0 left-0 z-50 hidden w-56 flex-col border-r border-white/[0.08] min-[960px]:flex">
        <Link
          href={club ? `/c/${club.slug}/jogo-do-mes` : "/meus-jogos"}
          className="flex h-20 items-center gap-3 border-b border-white/[0.08] px-8"
          scroll={false}
        >
          <span className="theme-logo grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-lg shadow-violet-950/50">
            <Gamepad2 className="size-5" />
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-sm font-black tracking-tight">
              Clube do Jogo
            </strong>
            <span className="mt-0.5 block text-[10px] font-semibold text-zinc-500">
              Jogando juntos
            </span>
          </span>
        </Link>
        <div className="cosmic-signal-strip" aria-hidden="true">
          <span /> canal local · sinal estável
        </div>
        <ClubSwitcher />

        {club && (
          <div className="border-b border-white/[0.08] px-4 py-4">
            <div className="mb-2 px-1 text-[9px] font-black uppercase tracking-[0.16em] text-zinc-600">
              Ciclo do clube
            </div>
            {club && <MonthSelector />}
          </div>
        )}

        <nav
          aria-label="Navegação principal"
          className="flex flex-1 flex-col gap-1.5 p-3"
        >
          {scopedNavigation.map((item) => {
            const active = isNavigationActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex h-12 min-w-0 items-center gap-3 rounded-xl px-3 text-xs font-bold text-zinc-500 transition hover:bg-white/5 hover:text-zinc-200",
                  active && "bg-violet-500/15 text-violet-300",
                )}
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-lg transition group-active:scale-90",
                    active && "bg-violet-500/15",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-[18px]",
                      active && "fill-violet-400/15",
                    )}
                  />
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.08] p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          <UserMenu desktop />
        </div>
      </aside>

      <header className="theme-header sticky top-0 z-50 border-b border-white/[0.06] pt-[env(safe-area-inset-top)] backdrop-blur-xl min-[960px]:hidden">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link
            href={club ? `/c/${club.slug}/jogo-do-mes` : "/meus-jogos"}
            className="flex min-w-0 items-center gap-2.5"
            aria-label={club ? `Abrir ${club.name}` : "Abrir sua biblioteca"}
            scroll={false}
          >
            <span className="theme-logo grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-lg shadow-violet-950/50">
              <Gamepad2 className="size-5" />
            </span>
            <span className="hidden truncate text-sm font-black tracking-tight min-[360px]:block">
              {club?.name || "Sua biblioteca"}
            </span>
          </Link>
          <div className="cosmic-mobile-signal" aria-hidden="true">
            <span /> sinal
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/clubes" className="p-2 text-xs">
              Clubes
            </Link>
            {!detailRoute && club && <MonthSelector />}
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-8 sm:pt-7 min-[960px]:ml-56 min-[960px]:w-[calc(100%-14rem)] min-[960px]:max-w-none min-[960px]:pb-12 min-[960px]:pt-8">
        {children}
      </main>
      {SHOW_COSMIC_BACKGROUND_VIEW && theme === "cosmic-campfire" && (
        <button
          type="button"
          onClick={() => setBackgroundOnly(true)}
          aria-label="Apreciar plano de fundo"
          title="Apreciar plano de fundo"
          className="cosmic-background-view fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid size-10 place-items-center border min-[960px]:bottom-5"
        >
          <Telescope className="size-4" />
        </button>
      )}
      <nav
        aria-label="Navegação principal"
        className={cn(
          "theme-nav fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-2xl border-t border-white/[0.08] pb-[max(.35rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-2xl transition-transform duration-150 ease-[cubic-bezier(.22,1,.36,1)] min-[960px]:hidden",
          navVisible
            ? "translate-y-0"
            : "translate-y-[calc(100%+env(safe-area-inset-bottom))]",
        )}
      >
        <div className="grid grid-cols-5">
          {scopedNavigation.map((item) => {
            const active = isNavigationActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                scroll={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex min-w-0 flex-col items-center gap-1 px-1 py-1.5 text-[10px] font-semibold text-zinc-500 transition",
                  active && "text-violet-400",
                )}
              >
                <span
                  className={cn(
                    "grid h-7 w-12 place-items-center rounded-full transition group-active:scale-90",
                    active && "bg-violet-500/15",
                  )}
                >
                  <Icon
                    className={cn("size-5", active && "fill-violet-400/15")}
                  />
                </span>
                <span className="max-w-full truncate whitespace-nowrap">
                  {item.mobileLabel || item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
