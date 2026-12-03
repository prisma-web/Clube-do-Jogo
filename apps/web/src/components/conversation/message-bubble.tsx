"use client";

import { memo } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Copy, CornerUpLeft, Ellipsis, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { parseMentions } from "@clube-do-jogo/domain/mentions";
import { maskSpoiler, spoilerTagLabel, spoilerVeilLabel, type ClubBadgesByMember, type SpoilerVisibility } from "@clube-do-jogo/domain";
import { BadgeMedal } from "@/components/club-badges";
import { PersonAvatar, PersonLink } from "@/components/person-link";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { MenuContent, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { isPendingMessage, type ThreadMessage } from "@/lib/conversation";
import { formatMessageTime } from "@/lib/when";
import { cn } from "@/lib/utils";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"] as const;

export interface BubbleActions {
  onMenuChange: (id: string | null) => void;
  onReply: (message: ThreadMessage) => void;
  onEdit: (message: ThreadMessage) => void;
  onDelete: (message: ThreadMessage) => void;
  onReact: (message: ThreadMessage, emoji: string) => void;
  onMoreReactions: (message: ThreadMessage) => void;
  onCopy: (message: ThreadMessage) => void;
  onJump: (id: string) => void;
  onReveal: (id: string) => void;
}

function Body({ message, myId }: { message: ThreadMessage; myId: string }) {
  return (
    <>
      {parseMentions(message.body, message.mentioned_user_ids).map((segment, index) =>
        segment.type === "mention" && segment.active ? (
          <PersonLink
            key={index}
            person={{ id: segment.id, name: segment.name }}
            className={cn(
              "rounded-[6px] px-1 py-px font-medium text-accent-text",
              segment.id === myId ? "bg-[color-mix(in_srgb,var(--accent)_34%,transparent)]" : "bg-accent-soft",
            )}
          >
            {segment.text}
          </PersonLink>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

export const MessageBubble = memo(function MessageBubble({
  message,
  myId,
  first,
  last,
  canWrite,
  canDelete,
  menuOpen,
  highlighted,
  now,
  spoiler,
  badges,
  actions,
}: {
  message: ThreadMessage;
  myId: string;
  first: boolean;
  last: boolean;
  canWrite: boolean;
  canDelete: boolean;
  menuOpen: boolean;
  highlighted: boolean;
  now: number;
  spoiler: SpoilerVisibility;
  badges: ClubBadgesByMember | undefined;
  actions: BubbleActions;
}) {
  const mine = message.user_id === myId;
  const pending = isPendingMessage(message);
  const deleted = Boolean(message.deleted_at);
  const interactive = !pending && !deleted;
  const time = formatMessageTime(message.created_at, new Date(now));
  useBackDismiss(menuOpen && interactive, () => actions.onMenuChange(null));

  return (
    <li
      id={`message-${message.id}`}
      data-message-id={message.id}
      className={cn("flex flex-col", mine ? "items-end" : "items-start", first ? "mt-3 first:mt-0" : "mt-0.5")}
    >
      {first && !mine && (
        <p className="mb-1 flex max-w-full items-baseline gap-1.5 pl-[3.25rem] pr-3 text-caption text-label-2">
          <PersonLink person={message.author} className="truncate font-medium text-label" />
          <span className="self-center"><BadgeMedal badges={badges} userId={message.user_id} /></span>
          <time dateTime={message.created_at} className="shrink-0 tabular">
            {time}
          </time>
        </p>
      )}
      <div className={cn("flex w-full min-w-0 items-end gap-2", mine && "flex-row-reverse")}>
        {!mine && (
          <span className="w-8 shrink-0">
            {last && (
              <PersonAvatar person={message.author} decorative avatarClassName="size-8 text-[11px]" />
            )}
          </span>
        )}
        <div
          className={cn(
            "group/bubble flex min-w-0 max-w-[min(88%,34rem)] items-center gap-1",
            mine && "flex-row-reverse",
          )}
        >
          <div
            onClick={() => {
              if (interactive && window.matchMedia("(pointer: coarse)").matches) actions.onMenuChange(message.id);
            }}
            className={cn(
              "min-w-0 rounded-card px-3.5 py-2 text-body text-label transition-shadow duration-300",
              mine ? "bg-[color-mix(in_srgb,var(--accent)_26%,var(--bg-2))]" : "bg-bg-2 shadow-[var(--card-shadow)]",
              pending && "opacity-60",
              highlighted && "shadow-[0_0_0_2px_var(--accent)]",
            )}
          >
            {message.parent && !deleted && (
              <a
                href={`#message-${message.parent.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  actions.onJump(message.parent!.id);
                }}
                className="relative mb-1.5 block w-full min-w-0 overflow-hidden whitespace-normal rounded-[6px] bg-fill-4 py-1 pl-3 pr-2 text-left"
              >
                <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-accent" />
                <span className="block truncate text-footnote font-medium text-accent-text">
                  {message.parent.user_id === myId ? "Você" : message.parent.name}
                </span>
                <span className="line-clamp-2 text-footnote text-label [overflow-wrap:anywhere]">
                  {message.parent.deleted ? "Mensagem apagada" : message.parent.preview}
                </span>
              </a>
            )}
            {deleted ? (
              <p className="text-callout italic text-label-2">Mensagem apagada</p>
            ) : spoiler === "hidden" ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  actions.onReveal(message.id);
                }}
                className="block w-full text-left"
                data-testid="spoiler-veil"
              >
                <span className="block text-footnote font-semibold text-accent-text">{spoilerVeilLabel(message.spoiler_hint ?? null)}</span>
                <span aria-hidden className="mt-0.5 block select-none whitespace-pre-wrap blur-[5px] [overflow-wrap:anywhere]">
                  {maskSpoiler(message.body)}
                </span>
              </button>
            ) : (
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {spoiler === "revealed" && (
                  <span className="mb-0.5 block text-caption font-semibold text-label-2">{spoilerTagLabel(message.spoiler_hint ?? null)}</span>
                )}
                <Body message={message} myId={myId} />
                {message.edited_at && <span className="ml-1.5 text-caption text-label-2">editada</span>}
              </p>
            )}
          </div>
          {interactive && (
            <DropdownMenu.Root open={menuOpen} onOpenChange={(open) => actions.onMenuChange(open ? message.id : null)}>
              <DropdownMenu.Trigger
                aria-label={`Ações da mensagem de ${mine ? "você" : message.author.name}`}
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full text-label-2 outline-none transition-opacity duration-100 hover:bg-fill-3 hover:text-label focus-visible:bg-fill-3 focus-visible:opacity-100",
                  "opacity-0 group-hover/bubble:opacity-100 data-[state=open]:opacity-100 coarse:pointer-events-none coarse:invisible coarse:w-0",
                )}
              >
                <Ellipsis aria-hidden className="size-4" />
              </DropdownMenu.Trigger>
              <MenuContent align={mine ? "end" : "start"} className="min-w-60">
                {canWrite && (
                  <>
                    <div
                      role="group"
                      aria-label="Reagir"
                      className="flex items-center justify-between gap-0.5 px-0.5 pb-1"
                    >
                      {QUICK_REACTIONS.map((emoji) => {
                        const reacted = message.reactions.some((reaction) => reaction.emoji === emoji && reaction.mine);
                        return (
                          <DropdownMenu.Item
                            key={emoji}
                            aria-label={`${reacted ? "Remover reação" : "Reagir com"} ${emoji}`}
                            onSelect={() => actions.onReact(message, emoji)}
                            className={cn(
                              "grid size-10 cursor-pointer select-none place-items-center rounded-full text-[1.35rem] leading-none outline-none data-[highlighted]:bg-fill-3",
                              reacted && "bg-accent-soft",
                            )}
                          >
                            {emoji}
                          </DropdownMenu.Item>
                        );
                      })}
                      <DropdownMenu.Item
                        aria-label="Mais reações"
                        onSelect={() => actions.onMoreReactions(message)}
                        className="grid size-10 cursor-pointer place-items-center rounded-full text-label-2 outline-none data-[highlighted]:bg-fill-3"
                      >
                        <SmilePlus aria-hidden className="size-5" />
                      </DropdownMenu.Item>
                    </div>
                    <MenuSeparator />
                    <MenuItem icon={<CornerUpLeft />} onSelect={() => actions.onReply(message)}>
                      Responder
                    </MenuItem>
                  </>
                )}
                <MenuItem icon={<Copy />} onSelect={() => actions.onCopy(message)}>
                  Copiar texto
                </MenuItem>
                {canWrite && mine && (
                  <MenuItem icon={<Pencil />} onSelect={() => actions.onEdit(message)}>
                    Editar
                  </MenuItem>
                )}
                {canWrite && canDelete && (
                  <MenuItem destructive icon={<Trash2 />} onSelect={() => actions.onDelete(message)}>
                    Apagar
                  </MenuItem>
                )}
              </MenuContent>
            </DropdownMenu.Root>
          )}
        </div>
      </div>
      {message.reactions.length > 0 && (
        <div className={cn("mt-1 flex flex-wrap gap-1", mine ? "justify-end" : "pl-10")}>
          {message.reactions.map((reaction) => (
            <button
              key={reaction.emoji}
              type="button"
              disabled={!canWrite || pending}
              aria-pressed={reaction.mine}
              aria-label={`${reaction.emoji} ${reaction.count} ${reaction.count === 1 ? "reação" : "reações"}${reaction.mine ? ", você reagiu" : ""}`}
              onClick={() => actions.onReact(message, reaction.emoji)}
              className={cn(
                "hit inline-flex h-7 items-center gap-1 rounded-button px-2 text-footnote tabular transition-colors press:scale-[0.94]",
                reaction.mine
                  ? "bg-accent-soft font-semibold text-accent-text shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_55%,transparent)]"
                  : "bg-fill-3 text-label-2 hover:bg-fill-2",
              )}
            >
              <span className="text-[0.95rem] leading-none">{reaction.emoji}</span>
              {reaction.count}
            </button>
          ))}
        </div>
      )}
      {last && mine && (
        <p className="mt-1 px-1 text-caption tabular text-label-2">
          {pending ? "Enviando…" : <time dateTime={message.created_at}>{time}</time>}
        </p>
      )}
    </li>
  );
});
