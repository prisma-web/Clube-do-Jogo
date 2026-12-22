"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { Bell, PanelLeftClose, PanelLeftOpen, Plus } from "lucide-react";
import { pendingVotesCall } from "@clube-do-jogo/domain";
import { useClubCards, useNotificationBadges, usePendingVotes } from "@clube-do-jogo/client";
import { useClub, type Club } from "@/components/club-context";
import { ClubMark } from "@/components/club/club-mark";
import { QuestMarker } from "@/components/quest-marker";
import { useTabRetap } from "@/components/tab-menus";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SideTooltip, TooltipGroup } from "@/components/ui/tooltip";
import { UserMenu } from "@/components/user-menu";
import { setRailWide, useRailWide } from "@/hooks/use-rail";
import { clubHomeHref, sectionOf } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { RailLink } from "./rail-link";

const TOOLTIP_TIMING = { delayDuration: 150, skipDelayDuration: 300 } as const;

function RailClub({ club, active, unread, detail }: { club: Club; active: boolean; unread: number; detail?: string | null }) {
  const wide = useRailWide();
  const retap = useTabRetap();
  const href = clubHomeHref(club.slug);
  return (
    <SideTooltip label={club.name} detail={detail} off={wide}>
      <NextLink
        href={href}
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

export function RailClubs() {
  const { club, clubs, loading } = useClub();
  const pathname = usePathname();
  const badges = useNotificationBadges();
  const detail = useClubDetails();
  const inClub = sectionOf(pathname) === "clube";
  return (
    <TooltipGroup {...TOOLTIP_TIMING}>
      <span aria-hidden className="my-1.5 h-0.5 w-[34px] shrink-0 rounded-full bg-fill-2 rail-wide:mx-3 rail-wide:my-2.5 rail-wide:h-px rail-wide:w-auto rail-wide:self-stretch" />
      {loading && clubs.length === 0
        ? [0, 1].map((index) => <Skeleton key={index} className="my-[3px] size-[46px] shrink-0 rounded-[15px] rail-wide:ml-2.5 rail-wide:self-start" />)
        : clubs.map((item) => (
            <RailClub key={item.id} club={item} active={inClub && item.id === club?.id} unread={badges.byClub[item.id] || 0} detail={detail(item)} />
          ))}
      <RailAdd active={pathname === "/clubes"} />
    </TooltipGroup>
  );
}

function RailAdd({ active }: { active: boolean }) {
  const wide = useRailWide();
  return (
    <SideTooltip label="Criar ou entrar em um clube" off={wide}>
      <NextLink
        href="/clubes"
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

export function RailAccount() {
  const pathname = usePathname();
  return (
    <TooltipGroup {...TOOLTIP_TIMING}>
      <RailToggle />
      <Notifications active={pathname === "/atividade"} />
      <UserMenu rail />
    </TooltipGroup>
  );
}
