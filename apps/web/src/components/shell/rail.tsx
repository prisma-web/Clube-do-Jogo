"use client";

import { useEffect } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Bell, House, Info, LibraryBig, PanelLeftClose, PanelLeftOpen, Plus, Search, type LucideIcon } from "lucide-react";
import { pendingVotesCall } from "@clube-do-jogo/domain";
import { useClubCards, useNotificationBadges, usePendingVotes } from "@clube-do-jogo/client";
import { useClub, type Club } from "@/components/club-context";
import { ClubMark } from "@/components/club/club-mark";
import { QuestMarker } from "@/components/quest-marker";
import { useTabRetap } from "@/components/tab-menus";
import { BrandMark } from "@/components/ui/auth-frame";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { holdTriggerClass } from "@/components/ui/hold-press";
import { Skeleton } from "@/components/ui/skeleton";
import { SideTooltip, TooltipGroup } from "@/components/ui/tooltip";
import { UserMenu } from "@/components/user-menu";
import { useNav } from "@/hooks/use-nav-target";
import { setRailWide, useRailWide } from "@/hooks/use-rail";
import { tabPrefetch } from "@/lib/link-prefetch";
import { clubHomeHref, sectionOf, type Section } from "@/lib/sections";
import { isSearchShortcut } from "@/lib/search-shortcut";
import { cn } from "@/lib/utils";

const itemClass =
  "relative grid w-[62px] justify-items-center gap-1 rounded-[14px] pb-[7px] pt-2 text-[11.5px] font-medium leading-tight transition-colors duration-100 hover:bg-fill-4 hover:text-label rail-wide:flex rail-wide:w-full rail-wide:items-center rail-wide:gap-3.5 rail-wide:px-3.5 rail-wide:py-2.5 rail-wide:text-subhead";

function RailLink({
  icon: Icon,
  label,
  active,
  badge,
  className,
  href,
  ...props
}: { icon: LucideIcon; label: string; href: string; active?: boolean; badge?: React.ReactNode } & Omit<React.ComponentProps<typeof NextLink>, "href">) {
  const pathname = usePathname();
  return (
    <NextLink
      href={href}
      prefetch={tabPrefetch(href, pathname)}
      scroll={false}
      draggable={false}
      aria-current={active ? "page" : undefined}
      data-nav-active={active || undefined}
      {...props}
      className={cn(holdTriggerClass, itemClass, active ? "bg-fill-3 text-label" : "text-label-2", className)}
    >
      <Icon aria-hidden className="size-[22px] rail-wide:size-5" />
      <span className="rail-wide:flex-1">{label}</span>
      {badge}
    </NextLink>
  );
}

function RailClub({ club, active, unread, detail }: { club: Club; active: boolean; unread: number; detail?: string | null }) {
  const wide = useRailWide();
  const retap = useTabRetap();
  const pathname = usePathname();
  const href = clubHomeHref(club.slug);
  return (
    <SideTooltip label={club.name} detail={detail} off={wide}>
      <NextLink
        href={href}
        prefetch={tabPrefetch(href, pathname)}
        scroll={false}
        draggable={false}
        onClick={(event) => retap(event, href)}
        aria-label={unread ? `${club.name}, ${unread} não lidas` : club.name}
        aria-current={active ? "page" : undefined}
        data-nav-active={active || undefined}
        data-news={unread > 0 || undefined}
        className="rail-club group relative flex w-full justify-center py-[3px] rail-wide:items-center rail-wide:justify-start rail-wide:gap-3 rail-wide:rounded-[14px] rail-wide:px-2.5 rail-wide:py-1.5 rail-wide:hover:bg-fill-4 rail-wide:data-[nav-active]:bg-fill-3"
      >
        <span className="relative shrink-0">
          <ClubMark
            club={club}
            className="size-[46px] rounded-[15px] text-subhead transition-[border-radius,transform] duration-200 group-hover:scale-[1.04] group-hover:rounded-[12px] rail-wide:size-[38px] rail-wide:rounded-[12px] rail-wide:text-footnote"
          />
          <Badge count={unread} className="absolute -bottom-1 -right-1.5 h-5 min-w-5 shadow-[0_0_0_3px_var(--rail-bg)] rail-wide:hidden" />
        </span>
        <span className="hidden min-w-0 flex-1 rail-wide:block">
          <span className="block truncate text-subhead font-semibold text-label">{club.name}</span>
          {detail && <span className="block truncate text-footnote text-label-2">{detail}</span>}
        </span>
        <Badge count={unread} className="hidden rail-wide:inline-flex" />
      </NextLink>
    </SideTooltip>
  );
}

function useClubDetails() {
  const cards = useClubCards().data;
  const pending = usePendingVotes().data;
  return (club: Club) => {
    const votes = pending?.find((item) => item.clubId === club.id)?.pending;
    return votes ? pendingVotesCall(votes) : (cards?.find((card) => card.club_id === club.id)?.cycle?.game?.title ?? null);
  };
}

function MemberClubs() {
  const { club, clubs, loading } = useClub();
  const pathname = usePathname();
  const badges = useNotificationBadges();
  const detail = useClubDetails();
  const inClub = sectionOf(pathname) === "clube";
  return (
    <>
      <span aria-hidden className="my-1.5 h-0.5 w-[34px] shrink-0 rounded-full bg-fill-2 rail-wide:mx-3 rail-wide:my-2.5 rail-wide:h-px rail-wide:w-auto rail-wide:self-stretch" />
      {loading && clubs.length === 0
        ? [0, 1].map((index) => <Skeleton key={index} className="my-[3px] size-[46px] shrink-0 rounded-[15px] rail-wide:ml-2.5 rail-wide:self-start" />)
        : clubs.map((item) => (
            <RailClub key={item.id} club={item} active={inClub && item.id === club?.id} unread={badges.byClub[item.id] || 0} detail={detail(item)} />
          ))}
      <RailAdd active={pathname === "/clubes"} />
    </>
  );
}

function RailAdd({ active }: { active: boolean }) {
  const wide = useRailWide();
  const pathname = usePathname();
  return (
    <SideTooltip label="Criar ou entrar em um clube" off={wide}>
      <NextLink
        href="/clubes"
        prefetch={tabPrefetch("/clubes", pathname)}
        scroll={false}
        aria-label="Criar ou entrar em um clube"
        aria-current={active ? "page" : undefined}
        className="group flex w-full justify-center py-[3px] rail-wide:items-center rail-wide:justify-start rail-wide:gap-3 rail-wide:rounded-[14px] rail-wide:px-2.5 rail-wide:py-1.5 rail-wide:hover:bg-fill-4"
      >
        <span
          className={cn(
            "tone-positive grid size-[46px] shrink-0 place-items-center rounded-[15px] transition-[border-radius,background-color,color] duration-200 group-hover:rounded-[12px] group-hover:bg-[var(--tone)] group-hover:text-bg rail-wide:size-[38px] rail-wide:rounded-[12px]",
            active ? "bg-[var(--tone)] text-bg" : "tone-text bg-fill-4",
          )}
        >
          <Plus aria-hidden className="size-[22px]" />
        </span>
        <span className="hidden text-subhead font-semibold text-label rail-wide:block">Novo clube</span>
      </NextLink>
    </SideTooltip>
  );
}

function RailToggle() {
  const wide = useRailWide();
  const label = wide ? "Mostrar só os ícones" : "Mostrar os nomes";
  const Icon = wide ? PanelLeftClose : PanelLeftOpen;
  return (
    <SideTooltip label={label} off={wide}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={wide}
        onClick={() => setRailWide(!wide)}
        className="flex h-10 w-[62px] items-center justify-center rounded-[14px] text-label-3 transition-colors hover:bg-fill-4 hover:text-label rail-wide:w-full rail-wide:justify-start rail-wide:gap-3.5 rail-wide:px-3.5 rail-wide:text-subhead rail-wide:font-medium rail-wide:text-label-2"
      >
        <Icon aria-hidden className="size-5" />
        <span className="hidden rail-wide:inline">{label}</span>
      </button>
    </SideTooltip>
  );
}

function Notifications({ active }: { active: boolean }) {
  const badges = useNotificationBadges();
  const count = badges.known ? badges.total : null;
  return (
    <RailLink
      href="/atividade"
      icon={Bell}
      label="Avisos"
      active={active}
      aria-label={count ? `Avisos, ${count} não lidos` : "Avisos"}
      badge={<QuestMarker count={count} className="absolute right-2 top-1 rail-wide:static" />}
    />
  );
}

function useSearchShortcut() {
  const nav = useNav();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      nav.push("/jogos?buscar=1");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [nav]);
}

type RailMenus = Partial<Record<Section, object>>;

export function Rail({ member, signInHref, menus }: { member: boolean; signInHref?: string; menus?: RailMenus }) {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const retap = useTabRetap();
  useSearchShortcut();
  const main = [
    { id: "inicio" as const, label: "Início", icon: House, href: "/inicio" },
    { id: "buscar" as const, label: "Buscar", icon: Search, href: "/jogos" },
    ...(member ? [{ id: "biblioteca" as const, label: "Biblioteca", icon: LibraryBig, href: "/biblioteca" }] : []),
  ];
  return (
    <TooltipGroup delayDuration={150} skipDelayDuration={300}>
      <aside className="shell-sidebar fixed inset-y-0 left-0 z-50 hidden w-[var(--sidebar-w)] flex-col items-center gap-1.5 border-r border-separator bg-[var(--rail-bg)] py-3.5 min-[900px]:flex rail-wide:items-stretch rail-wide:gap-1 rail-wide:px-2.5">
        <NextLink
          href="/inicio"
          prefetch={false}
          scroll={false}
          onClick={(event) => retap(event, "/inicio")}
          aria-label="Clube do Jogo"
          className="mb-2 flex shrink-0 items-center gap-3 rail-wide:pl-2"
        >
          <BrandMark className="size-10 transition-transform duration-200 hover:-rotate-[8deg] hover:scale-[1.06]" />
          <strong className="font-display hidden truncate text-headline text-label rail-wide:block">Clube do Jogo</strong>
        </NextLink>
        <nav aria-label="Navegação principal" className="no-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-y-auto overflow-x-hidden rail-wide:-mx-2.5 rail-wide:w-auto rail-wide:items-stretch rail-wide:gap-1 rail-wide:px-2.5">
          {main.map((item) => (
            <RailLink
              key={item.id}
              href={item.href}
              icon={item.icon}
              label={item.label}
              active={section === item.id}
              {...menus?.[item.id]}
              aria-keyshortcuts={item.id === "buscar" ? "/" : menus ? "Shift+F10" : undefined}
              onClick={(event) => retap(event, item.href)}
            />
          ))}
          {member && <MemberClubs />}
        </nav>
        <div className="flex w-full shrink-0 flex-col items-center gap-1 pt-1.5 rail-wide:items-stretch">
          {member ? (
            <>
              <RailToggle />
              <Notifications active={pathname === "/atividade"} />
              <UserMenu rail />
            </>
          ) : (
            <>
              <RailLink href="/sobre" icon={Info} label="Sobre" active={pathname === "/sobre"} />
              <ButtonLink href={signInHref ?? "/entrar"} size="sm" className="mt-1.5 h-[34px] w-[62px] px-0 text-footnote">
                Entrar
              </ButtonLink>
            </>
          )}
        </div>
      </aside>
    </TooltipGroup>
  );
}
