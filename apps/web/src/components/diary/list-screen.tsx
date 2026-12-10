"use client";

import { useId, useMemo, useState } from "react";
import { useAppRouter } from "@/hooks/use-app-router";
import { Ellipsis, ListOrdered, ListX, Pencil, Plus, Share2, StickyNote, Trash2, X } from "lucide-react";
import { LIST_ITEM_NOTE_MAX_LENGTH, listDeleteMessage, listLabels, listNoteCountLabel } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { profileLabel, profilePath } from "@/components/person-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { useUrlDialog, useUrlText } from "@/hooks/use-url-state";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { BackLink } from "@/components/ui/page";
import { GameCollection, GameRowBody, type GameEntry } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { QueryState } from "@/components/ui/query-state";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Grip, SortableItem, SortableList } from "@/components/ui/sortable";
import { useToast } from "@/components/ui/toast";
import { fetchListDetail, type ListDetail, type ListEntry, queryKeys } from "@clube-do-jogo/data";
import { countGames, libraryHref, listPath } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";
import { FollowButton } from "./follow-button";
import { GamePicker } from "./game-picker";
import { ListEditorSheet } from "./lists";
import { VisibilityTag } from "./parts";
import { PersonalScope, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

const LISTS_HREF = libraryHref("listas");
const COMMUNITY_LISTS_HREF = "/jogos?em=listas";

function ListSkeleton() {
  return (
    <div className="space-y-5" aria-label={listLabels.loading}>
      <div className="space-y-2.5">
        <Skeleton className="h-8 w-3/5" />
        <Skeleton className="h-5 w-2/5" />
        <Skeleton className="h-5 w-4/5" />
      </div>
      <Skeleton className="h-11 w-56 rounded-button" />
      <div className="card divide-y divide-separator overflow-hidden">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="flex min-h-[5.25rem] items-center gap-3 px-4 py-2.5">
            <Skeleton className="aspect-[3/4] w-12 rounded-[8px]" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3.5 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function NoteSheet({
  entry,
  onClose,
  onSave,
}: {
  entry: ListEntry | null;
  onClose: () => void;
  onSave: (entry: ListEntry, note: string | null) => void;
}) {
  const formId = useId();
  const [last, setLast] = useState(entry);
  const [note, setNote] = useState(entry?.note || "");
  if (entry && entry !== last) {
    setLast(entry);
    setNote(entry.note || "");
  }
  const shown = entry || last;
  return (
    <Sheet
      open={Boolean(entry)}
      onOpenChange={(open) => !open && onClose()}
      title={listLabels.noteTitle}
      description={shown?.game.title}
      trailing={
        <Button type="submit" form={formId} size="sm">
          Salvar
        </Button>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          if (shown) onSave(shown, note.trim() || null);
          onClose();
        }}
      >
        <TextArea
          label={listLabels.noteField}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={LIST_ITEM_NOTE_MAX_LENGTH}
          placeholder={listLabels.notePlaceholder}
          hint={listNoteCountLabel(note.length, LIST_ITEM_NOTE_MAX_LENGTH)}
          autoFocus
        />
      </form>
    </Sheet>
  );
}

const REORDERING = "editar";

function Detail({ detail }: { detail: ListDetail }) {
  const { list, owner, items } = detail;
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const router = useAppRouter();
  const { show } = useToast();
  const own = list.owner_id === userId;
  const [orderParam, setOrderParam] = useUrlText("ordem");
  const ordering = orderParam === REORDERING;
  const setOrdering = (next: boolean) => setOrderParam(next ? REORDERING : "");
  const [pending, setPending] = useState<string[] | null>(null);
  const [seen, setSeen] = useState(items);
  if (seen !== items) {
    setSeen(items);
    setPending(null);
  }
  const adding = useUrlDialog("adicionar-a-lista");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [noteFor, setNoteFor] = useState<ListEntry | null>(null);
  const byId = new Map(items.map((item) => [item.game.id, item]));
  const rows = pending ? pending.flatMap((id) => byId.get(id) ?? []) : items;
  const taken = useMemo(() => new Set(items.map((item) => item.game.id)), [items]);
  const editMode = own && ordering;
  const entries = rows.map<GameEntry>((entry, index) => ({
    game: entry.game,
    note: entry.note,
    rank: list.ranked ? index + 1 : undefined,
    actions: own
      ? [
          { key: "note", label: entry.note ? listLabels.editNote : listLabels.addNote, short: listLabels.noteShort, icon: <StickyNote aria-hidden />, onPick: () => setNoteFor(entry) },
          { key: "remove-item", label: listLabels.removeItem, short: listLabels.removeItemShort, icon: <Trash2 aria-hidden />, onPick: () => void actions.removeListItem(list, entry) },
        ]
      : undefined,
  }));
  const commitOrder = (order: string[]) => {
    setPending(order);
    void actions.setListOrder(
      list,
      order.flatMap((id) => byId.get(id) ?? []),
      items,
    );
  };

  async function share() {
    const url = `${window.location.origin}${listPath(list.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: list.title, url });
      else {
        await navigator.clipboard.writeText(url);
        show({ message: listLabels.linkCopied });
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) show({ message: listLabels.shareFailed, tone: "error" });
    }
  }

  return (
    <div className="space-y-5">
      <header className="min-w-0">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <h1 className="font-display min-w-0 text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">{list.title}</h1>
          {own && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton label={listLabels.options} disabled={editMode}>
                  <Ellipsis />
                </IconButton>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setEditing(true)} icon={<Pencil />}>
                  {listLabels.editTitle}
                </MenuItem>
                {list.visibility === "public" && (
                  <MenuItem onSelect={() => void share()} icon={<Share2 />}>
                    {listLabels.share}
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem destructive onSelect={() => setDeleting(true)} icon={<Trash2 />}>
                  {listLabels.delete}
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
        </div>
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-footnote text-label-2">
          {owner && (
            <Link
              href={profilePath(owner.id, userId)}
              aria-label={own ? undefined : profileLabel(owner.name)}
              className="inline-flex min-w-0 items-center gap-2 text-subhead text-label"
            >
              <Avatar src={owner.avatar_url} crop={owner.avatar_crop} name={owner.name} className="size-6 text-[9px]" />
              <span className="truncate">{own ? listLabels.you : owner.name}</span>
            </Link>
          )}
          <span className="tabular">{countGames(items.length)}</span>
          {list.ranked && (
            <span className="inline-flex items-center gap-1">
              <ListOrdered aria-hidden className="size-3.5" />
              {listLabels.rankedTag}
            </span>
          )}
          <VisibilityTag visibility={list.visibility} />
        </div>
        {list.description && <p className="mt-3 whitespace-pre-line text-callout text-label-2 [overflow-wrap:anywhere]">{list.description}</p>}
      </header>

      <div className="flex min-h-11 items-center gap-2">
        {editMode ? (
          <>
            <p className="sr-only" role="status">
              {listLabels.reorderHint}
            </p>
            <Button onClick={() => setOrdering(false)}>{listLabels.reorderDone}</Button>
          </>
        ) : own ? (
          <>
            <Button variant="tinted" onClick={() => adding.show()}>
              <Plus aria-hidden />
              {listLabels.addGame}
            </Button>
            {items.length > 0 && (
              <Button variant="gray" onClick={() => setOrdering(true)}>
                {listLabels.reorder}
              </Button>
            )}
          </>
        ) : (
          <>
            {owner && <FollowButton userId={owner.id} name={owner.name} />}
            {list.visibility === "public" && (
              <Button variant="gray" onClick={() => void share()}>
                <Share2 aria-hidden />
                {listLabels.share}
              </Button>
            )}
          </>
        )}
        {!editMode && items.length > 0 && <GameDisplayMenu className="ml-auto" />}
      </div>

      {rows.length > 0 ? (
        editMode ? (
          <SortableList
            items={rows.map((entry) => entry.game.id)}
            nameOf={(id) => byId.get(id)?.game.title ?? ""}
            onCommit={commitOrder}
            className="card divide-y divide-separator"
          >
            {(id, index) => {
              const entry = byId.get(id);
              if (!entry) return null;
              return (
                <SortableItem key={id} id={id} className="flex min-h-[67px] items-center gap-3 py-[6px] pl-4 pr-1">
                  {(handle) => (
                    <>
                      <GameRowBody game={entry.game} note={entry.note} rank={list.ranked ? index + 1 : undefined} coverLink />
                      <span className="flex shrink-0 items-center">
                        <IconButton label={`Remover ${entry.game.title} da lista`} variant="plain" onClick={() => void actions.removeListItem(list, entry)}>
                          <X />
                        </IconButton>
                        <Grip label={`Mover ${entry.game.title}`} handle={handle} />
                      </span>
                    </>
                  )}
                </SortableItem>
              );
            }}
          </SortableList>
        ) : (
          <GameCollection ordered entries={entries} />
        )
      ) : (
        <div className="card">
          <EmptyState
            compact
            title={listLabels.empty}
            message={own ? listLabels.emptyOwn : listLabels.emptyOther}
            className={cn(!own && "py-10")}
          />
        </div>
      )}

      <Sheet
        open={own && adding.open}
        onOpenChange={(open) => (open ? adding.show() : adding.close())}
        title={listLabels.addSheet}
        description={list.title}
      >
        <GamePicker
          restorable
          taken={taken}
          onPick={(game) => actions.addListItem(list, game, { quiet: true })}
          onRemove={(game) => {
            const entry = byId.get(game.id);
            return entry && actions.removeListItem(list, entry, { quiet: !entry.note });
          }}
        />
      </Sheet>
      <ListEditorSheet open={editing} onOpenChange={setEditing} list={list} />
      <NoteSheet entry={noteFor} onClose={() => setNoteFor(null)} onSave={(entry, note) => void actions.setListItemNote(list, entry, note)} />
      <Confirm
        open={deleting}
        onOpenChange={setDeleting}
        title={listLabels.deleteTitle}
        message={listDeleteMessage(list.title)}
        confirmLabel={listLabels.deleteConfirm}
        destructive
        onConfirm={async () => {
          if (await actions.removeList(list)) router.replace(LISTS_HREF);
        }}
      />
    </div>
  );
}

function Screen({ listId }: { listId: string }) {
  const { supabase, userId, isDemo } = useDiary();
  const query = useStaleQuery<ListDetail | null>(
    queryKeys.diary.list(listId),
    () => (isDemo ? Promise.resolve(null) : fetchListDetail(supabase, listId)),
    true,
    { isEmpty: (detail) => detail === null },
  );
  return (
    <div className="mx-auto w-full max-w-3xl">
      <BackLink fallbackHref={userId && query.data?.list.owner_id === userId ? LISTS_HREF : COMMUNITY_LISTS_HREF} label="Listas" />
      <div className="mt-1">
        {query.data === null ? (
          <EmptyState
            icon={<ListX />}
            title={listLabels.notFound}
            message={listLabels.notFoundMessage}
            action={
              <ButtonLink href={COMMUNITY_LISTS_HREF} variant="tinted">
                {listLabels.seeLists}
              </ButtonLink>
            }
          />
        ) : (
          <QueryState query={query} skeleton={<ListSkeleton />} errorTitle={listLabels.loadFailed}>
            {(detail) => (detail ? <Detail detail={detail} /> : null)}
          </QueryState>
        )}
      </div>
    </div>
  );
}

export function ListScreen({ listId }: { listId: string }) {
  return (
    <PersonalScope>
      <Screen key={listId} listId={listId} />
    </PersonalScope>
  );
}
