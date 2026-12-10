import { Clock3 } from "lucide-react";
import { PersonAvatar, PersonLink, type PersonRef } from "@/components/person-link";
import { Bubble } from "@/components/ui/bubble";
import type { ThreadMessage } from "@clube-do-jogo/domain";
import { formatClock } from "@/lib/when";
import { cn } from "@/lib/utils";

export function MessageRow({
  mine,
  first,
  author,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"li">, "ref"> & { mine: boolean; first: boolean; author: PersonRef }) {
  return (
    <li
      className={cn("flex min-w-0 items-start gap-2", mine && "flex-row-reverse", first ? "mt-3 first:mt-0" : "mt-0.5", className)}
      {...props}
    >
      {!mine && (
        <span className="w-8 shrink-0">
          {first && <PersonAvatar person={author} decorative className="relative z-10" avatarClassName="size-8 text-[11px]" />}
        </span>
      )}
      {children}
    </li>
  );
}

export function MessageFrame({
  mine,
  first,
  inCard = false,
  author,
  badge,
  time,
  timeLabel = formatClock(time),
  edited = false,
  pending = false,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & {
  mine: boolean;
  first: boolean;
  inCard?: boolean;
  author: PersonRef;
  badge?: React.ReactNode;
  time: string;
  timeLabel?: string;
  edited?: boolean;
  pending?: boolean;
}) {
  return (
    <Bubble
      tone={mine ? "mine" : inCard ? "quote" : "theirs"}
      className={cn("text-body text-label", first && (mine ? "rounded-tr-[4px]" : "rounded-tl-[4px]"), className)}
      {...props}
    >
      {first && !mine && (
        <span className="flex min-w-0 items-center gap-1.5 text-footnote leading-5">
          <PersonLink person={author} className="relative z-10 truncate font-semibold text-accent-text" />
          {badge}
        </span>
      )}
      <span className="flow-root">
        {children}
        <span className="tabular relative top-0.5 float-right ml-2.5 mt-1.5 flex items-center gap-1 text-caption2 leading-4 text-label-2">
          {edited && <span>editada</span>}
          {pending ? <Clock3 role="img" aria-label="Enviando" className="size-3" /> : <time dateTime={time}>{timeLabel}</time>}
        </span>
      </span>
    </Bubble>
  );
}

export function MessageQuote({
  parent,
  myId,
  inCard = false,
  mine = false,
  onJump,
}: {
  parent: NonNullable<ThreadMessage["parent"]>;
  myId?: string | null;
  inCard?: boolean;
  mine?: boolean;
  onJump?: (id: string) => void;
}) {
  const className = cn(
    "mb-1.5 mt-0.5 block min-w-0 whitespace-normal rounded-[min(var(--r-card),0.625rem)] px-2.5 py-1.5 text-left",
    inCard && !mine ? "bg-fill-2" : "bg-fill-3",
  );
  const content = (
    <>
      <span className="block truncate text-footnote font-medium text-accent-text">
        {parent.user_id === myId ? "Você" : parent.name}
      </span>
      <span className={cn(inCard ? "line-clamp-1" : "line-clamp-2", "text-footnote text-label [overflow-wrap:anywhere]")}>
        {parent.deleted ? "Mensagem apagada" : parent.preview}
      </span>
    </>
  );
  if (!onJump) return <span className={className}>{content}</span>;
  return (
    <a
      href={`#message-${parent.id}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onJump(parent.id);
      }}
      className={className}
    >
      {content}
    </a>
  );
}
