"use client";

import { memo } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Copy, CornerUpLeft, Ellipsis, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { parseMentions } from "@clube-do-jogo/domain/mentions";
import { maskSpoiler, spoilerTagLabel, spoilerVeilLabel, type ClubBadgesByMember, type SpoilerVisibility } from "@clube-do-jogo/domain";
import { BadgeMedal } from "@/components/club-badges";
import { PersonLink } from "@/components/person-link";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { MenuContent, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { isPendingMessage, type ThreadMessage } from "@/lib/conversation";
import { cn } from "@/lib/utils";
import { MessageFrame, MessageRow } from "./message-row";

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
  canWrite,
  canDelete,
  menuOpen,
  highlighted,
  spoiler,
  badges,
  actions,
}: {
  message: ThreadMessage;
  myId: string;
  first: boolean;
  canWrite: boolean;
  canDelete: boolean;
  menuOpen: boolean;
  highlighted: boolean;
  spoiler: SpoilerVisibility;
  badges: ClubBadgesByMember | undefined;
  actions: BubbleActions;
}) {
  const mine = message.user_id === myId;
  const pending = isPendingMessage(message);
  const deleted = Boolean(message.deleted_at);
  const interactive = !pending && !deleted;
  useBackDismiss(menuOpen && interactive, () => actions.onMenuChange(null));

  return (
    <MessageRow
      id={`message-${message.id}`}
      data-message-id={message.id}
      mine={mine}
      first={first}
      author={message.author}
    >
      <div className={cn("flex min-w-0 max-w-[min(80%,34rem)] flex-col", mine ? "items-end" : "items-start")}>
        <div className={cn("group/bubble flex min-w-0 max-w-full items-center gap-1", mine && "flex-row-reverse")}>
          <MessageFrame
            mine={mine}
            first={first}
            author={message.author}
            badge={<BadgeMedal badges={badges} userId={message.user_id} />}
            time={message.created_at}
            edited={Boolean(message.edited_at) && !deleted}
            pending={pending}
            onClick={() => {
              if (interactive && window.matchMedia("(pointer: coarse)").matches) actions.onMenuChange(message.id);
            }}
            className={cn("transition-shadow duration-300", highlighted && "shadow-[inset_0_0_0_2px_var(--accent)]")}
          >
            {message.parent && !deleted && (
              <a
                href={`#message-${message.parent.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  actions.onJump(message.parent!.id);
                }}
                className="mb-1.5 mt-0.5 block min-w-0 whitespace-normal rounded-[min(var(--r-card),0.625rem)] bg-fill-3 px-2.5 py-1.5 text-left"
              >
                <span className="block truncate text-footnote font-medium text-accent-text">
                  {message.parent.user_id === myId ? "Você" : message.parent.name}
                </span>
                <span className="line-clamp-2 text-footnote text-label [overflow-wrap:anywhere]">
                  {message.parent.deleted ? "Mensagem apagada" : message.parent.preview}
                </span>
              </a>
            )}
            {deleted ? (
              <span className="text-callout italic text-label-2">Mensagem apagada</span>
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
              <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {spoiler === "revealed" && (
                  <span className="mb-0.5 block text-caption font-semibold text-label-2">{spoilerTagLabel(message.spoiler_hint ?? null)}</span>
                )}
                <Body message={message} myId={myId} />
              </span>
            )}
          </MessageFrame>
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
        {message.reactions.length > 0 && (
          <div className={cn("relative z-10 -mt-1.5 mb-1 flex flex-wrap gap-1 px-2", mine && "justify-end")}>
            {message.reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                disabled={!canWrite || pending}
                aria-pressed={reaction.mine}
                aria-label={`${reaction.emoji} ${reaction.count} ${reaction.count === 1 ? "reação" : "reações"}${reaction.mine ? ", você reagiu" : ""}`}
                onClick={() => actions.onReact(message, reaction.emoji)}
                className={cn(
                  "hit tabular inline-flex h-7 items-center gap-1 rounded-button px-2 text-caption shadow-[0_0_0_2px_var(--bg)] transition-transform press:scale-[0.94]",
                  reaction.mine
                    ? "bg-[color-mix(in_srgb,var(--accent)_40%,var(--bg-2))] font-semibold text-label"
                    : "bg-[color-mix(in_srgb,var(--label)_13%,var(--bg-2))] text-label-2",
                )}
              >
                <span className="text-[0.85rem] leading-none">{reaction.emoji}</span>
                {reaction.count}
              </button>
            ))}
          </div>
        )}
      </div>
    </MessageRow>
  );
});
