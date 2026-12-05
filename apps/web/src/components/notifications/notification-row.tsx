"use client";

import {
  AtSign,
  Bell,
  BellRing,
  CalendarClock,
  CalendarDays,
  CalendarX2,
  Clock,
  CornerUpLeft,
  Eye,
  Gamepad2,
  MapPin,
  MessageCircle,
  Trophy,
  UserPlus,
  Video,
} from "lucide-react";
import { notificationCard, type NotificationKind } from "@clube-do-jogo/domain/notifications";
import Link from "@/components/app-link";
import { DateTile } from "@/components/meetings/meeting-bits";
import { Avatar } from "@/components/ui/avatar";
import { Bubble } from "@/components/ui/bubble";
import { Poster } from "@/components/ui/poster";
import type { NotificationEntry } from "@/lib/notifications";
import { formatClock, formatRelative, formatWeekdayTime } from "@/lib/when";
import { cn } from "@/lib/utils";

const ICONS: Partial<Record<NotificationKind, typeof Bell>> = {
  meeting_proposed: CalendarDays,
  meeting_created: CalendarDays,
  meeting_scheduled: CalendarDays,
  meeting_changed: CalendarClock,
  meeting_cancelled: CalendarX2,
  meeting_rsvp_reminder: BellRing,
  meeting_reminder: BellRing,
  message_reply: CornerUpLeft,
  message_mention: AtSign,
  message_new: MessageCircle,
  cycle_started: Gamepad2,
  invite_accepted: UserPlus,
  follow_accepted: UserPlus,
  votes_revealed: Eye,
  ranking_leader: Trophy,
  vote_threshold: Trophy,
};

function gameCover(notification: NotificationEntry, startsAt: string | null) {
  const { cover, payload } = notification;
  return !startsAt && cover ? { src: cover, title: payload.game_title || "", gameId: payload.game_id ?? null } : null;
}

function Leading({ notification, startsAt }: { notification: NotificationEntry; startsAt: string | null }) {
  const { kind, actor, payload } = notification;
  if (startsAt) return <DateTile date={startsAt} className="size-11" />;
  const cover = gameCover(notification, startsAt);
  if (cover) return <Poster src={cover.src} title={cover.title} thumb className="w-11" />;
  if (actor && (kind.startsWith("message_") || kind === "invite_accepted" || kind === "follow_accepted"))
    return <Avatar src={actor.avatar_url} crop={actor.avatar_crop} name={payload.actor_name} className="size-11" />;
  const Icon = ICONS[kind] ?? Bell;
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
      <Icon aria-hidden className="size-[1.375rem]" />
    </span>
  );
}

function Fact({ icon: Icon, children }: { icon: typeof Clock; children: React.ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5">
      <Icon aria-hidden className="mt-[0.1875rem] size-3.5 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  );
}

export function NotificationRow({
  notification,
  href,
  today,
  club,
  onOpen,
}: {
  notification: NotificationEntry;
  href: string;
  today: boolean;
  club: boolean;
  onOpen: () => void;
}) {
  const card = notificationCard(notification);
  const unread = !notification.read_at;
  const clubName = club && notification.payload.club_name;
  const cover = gameCover(notification, card.startsAt);
  const linkedCover = cover?.gameId ? cover : null;
  return (
    <li className="relative flex items-center transition-colors duration-100 hover:bg-fill-4">
      {linkedCover && (
        <Poster src={linkedCover.src} title={linkedCover.title} gameId={linkedCover.gameId} linkProps={{ onClick: onOpen }} thumb className="z-[1] ml-3 w-11" />
      )}
      <Link
        href={href}
        onClick={onOpen}
        className="flex min-h-[4.25rem] w-full min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left transition-colors duration-100 after:absolute after:inset-0 active:bg-fill-3"
      >
        {!linkedCover && <Leading notification={notification} startsAt={card.startsAt} />}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn("min-w-0 flex-1 text-callout text-label [overflow-wrap:anywhere]", unread ? "font-semibold" : "font-medium")}>
              {unread && <span className="sr-only">Não lida: </span>}
              {card.title}
            </span>
            <time dateTime={notification.created_at} className="tabular shrink-0 text-caption text-label-2">
              {today ? formatRelative(notification.created_at) : formatClock(notification.created_at)}
            </time>
            {unread && <span className="size-2 shrink-0 self-center rounded-full bg-accent" aria-hidden />}
          </span>
          {card.subject && <span className="block text-subhead text-label-2 [overflow-wrap:anywhere]">{card.subject}</span>}
          {(card.startsAt || card.place) && (
            <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-subhead text-label-2">
              {card.startsAt && <Fact icon={Clock}>{formatWeekdayTime(card.startsAt)}</Fact>}
              {card.place && <Fact icon={notification.payload.location_name ? MapPin : Video}>{card.place}</Fact>}
            </span>
          )}
          {card.quote && (
            <Bubble className="mt-1.5 w-fit max-w-full">
              <span className="line-clamp-3 text-subhead text-label [overflow-wrap:anywhere]">{card.quote}</span>
            </Bubble>
          )}
          {clubName && <span className="mt-1 block truncate text-caption text-label-2">{clubName}</span>}
        </span>
      </Link>
    </li>
  );
}
