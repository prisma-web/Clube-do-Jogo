"use client";

import { useId, useMemo, useState } from "react";
import { useNav } from "@/hooks/use-nav-target";
import { Ellipsis, LayoutGrid, Link2, ListOrdered, ListX, Rows3, Pencil, Plus, Share2, StickyNote, Trash2, X } from "lucide-react";
import { LIST_ITEM_NOTE_MAX_LENGTH, LIST_ORDER_HINTS, LIST_ORDER_LABELS, freeOrderLabels, listDeleteMessage, listLabels, listNoteCountLabel, sortListEntries, type ListOrder } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { profileLabel, usePersonWarmup } from "@/components/person-link";
import { useUrlDialog, useUrlText } from "@/hooks/use-url-state";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { BackLink } from "@/components/ui/page";
import { GameCollection, GameCollectionSkeleton, GameRowBody, type GameEntry } from "@/components/game/game-card";
import { GameDisplayMenu } from "@/components/game/game-display";
import { SortSheetButton } from "@/components/game/sort-sheet";
import { QueryState } from "@/components/ui/query-state";
import { CoverTint, EdgeCover } from "@/components/ui/cover-card";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Grip, SortableItem, SortableList } from "@/components/ui/sortable";
import { useToast } from "@/components/ui/toast";
import { useClientSession, useGameDescriptions, useLibraryOrderActions, useListActions, useListDetail, useListOrder } from "@clube-do-jogo/client";
import type { ListDetail, ListEntry } from "@clube-do-jogo/data";
import { countGames, libraryHref, listPath, profilePath } from "@clube-do-jogo/domain";
import { useDesktop } from "@/hooks/use-desktop";
import { useGameView } from "@/hooks/use-game-view";
import { copyText } from "@/lib/invites";
import { cn } from "@/lib/utils";
import { FollowButton } from "./follow-button";
import { GamePicker } from "./game-picker";
import { ListEditorSheet } from "./list-editor-sheet";
import { VisibilityTag } from "./parts";
import { PersonalScope } from "./scope";

const LISTS_HREF = libraryHref("listas");
const COMMUNITY_LISTS_HREF = "/jogos?em=listas";

function ListSkeleton() {
  const desktop = useDesktop();
  if (desktop)
    return (
      <div className="space-y-5" aria-label={listLabels.loading}>
        <Skeleton className="page-bleed h-[24rem] rounded-none [mask-image:linear-gradient(#000_60%,transparent)]" />
        <div className="page-wide space-y-5">
          <Skeleton className="h-10 w-64 rounded-button" />
          <GameCollectionSkeleton count={12} />
        </div>
      </div>
    );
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
const FAN = 4;
const LIST_ORDERS = Object.keys(LIST_ORDER_LABELS) as ListOrder[];

function ListSortRow({ own, ownerName, title, order, onChange }: { own: boolean; ownerName: string; title: string; order: ListOrder; onChange: (order: ListOrder) => void }) {
  const changed = !own && order !== "free";
  return (
    <div className="space-y-2">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <SortSheetButton
          value={order}
          options={LIST_ORDERS}
          labels={own ? LIST_ORDER_LABELS : { ...LIST_ORDER_LABELS, free: freeOrderLabels.creatorOrder(ownerName) }}
          hints={own ? LIST_ORDER_HINTS : { recent: LIST_ORDER_HINTS.recent }}
          title={freeOrderLabels.sortTitle(title)}
          footnote={own ? freeOrderLabels.saved(title) : freeOrderLabels.temporary(ownerName)}
          variant={changed ? "filled" : "gray"}
          onChange={onChange}
        />
        {changed && (
          <Button variant="plain" size="sm" className="underline" onClick={() => onChange("free")}>
            {freeOrderLabels.creatorOrder(ownerName)}
          </Button>
        )}
      </div>
      {changed && <p className="text-footnote text-label-2">{freeOrderLabels.temporary(ownerName)}</p>}
    </div>
  );
}

function ListHero({ covers, children }: { covers: readonly ListEntry["game"][]; children: React.ReactNode }) {
  const scene = covers.length > 0;
  return (
    <header className={cn("list-hero page-bleed relative", scene && "text-[rgb(255_255_255)]")}>
      <CoverTint src={covers[0]?.image_url} sizes="172px" />
      <div className={cn("list-hero-inner relative flex items-center justify-between gap-12 pb-20 pt-14", scene ? "scene-text min-h-[24rem]" : "pb-2")}>
        <div className="min-w-0 max-w-3xl">{children}</div>
        {scene && (
          <div aria-hidden className="list-fan pointer-events-none shrink-0">
            {covers.map((game) => (
              <EdgeCover key={game.id} game={game} eager sizes="172px" />
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

function ListViewToggle() {
  const [view, setView] = useGameView();
  return (
    <Segmented
      label={listLabels.viewAs}
      value={view}
      onChange={setView}
      options={[
        { value: "grid", label: <><LayoutGrid aria-hidden className="size-4" />{listLabels.viewCovers}</> },
        { value: "list", label: <><Rows3 aria-hidden className="size-4" />{listLabels.viewSynopsis}</> },
      ]}
    />
  );
}

function Detail({ detail }: { detail: ListDetail }) {
  const { list, owner, items } = detail;
  const { userId } = useClientSession();
  const actions = useListActions();
  const nav = useNav();
  const { show } = useToast();
  const own = list.owner_id === userId;
  const savedOrder = useListOrder(list.id, own);
  const { setListSort } = useLibraryOrderActions();
  const [viewerOrder, setViewerOrder] = useState<ListOrder>("free");
  const order = own ? savedOrder : viewerOrder;
  const setOrder = (next: ListOrder) => (own ? void setListSort(list.id, next) : setViewerOrder(next));
  const desktop = useDesktop();
  const warm = usePersonWarmup();
  const [orderParam, setOrderParam] = useUrlText("ordem");
  const ordering = orderParam === REORDERING;
  const setOrdering = (next: boolean) => setOrderParam(next ? REORDERING : "");
  const startOrdering = () => {
    if (order !== "free") setOrder("free");
    setOrderParam(REORDERING);
  };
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
  const [view] = useGameView();
  const gameIds = useMemo(() => items.map((item) => item.game.id), [items]);
  const descriptions = useGameDescriptions(gameIds, desktop && view === "list" && !editMode).data;
  const rankOf = new Map(rows.map((entry, index) => [entry.game.id, index + 1]));
  const shown = editMode ? rows : sortListEntries(rows, order);
  const entries = shown.map<GameEntry>((entry) => ({
    game: descriptions?.[entry.game.id] ? { ...entry.game, description: descriptions[entry.game.id] } : entry.game,
    note: entry.note,
    rank: list.ranked ? rankOf.get(entry.game.id) : undefined,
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
    const url = `${window.location.origin}${listPath(list)}`;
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

  async function copyLink() {
    const copied = await copyText(`${window.location.origin}${listPath(list)}`);
    show(copied ? { message: listLabels.linkCopied } : { message: listLabels.shareFailed, tone: "error" });
  }

  const covers = rows.slice(0, FAN).map((entry) => entry.game);
  const onScene = desktop && covers.length > 0;
  const glass = onScene ? "scene-glass" : undefined;
  const soft = onScene ? "text-[rgb(255_255_255/0.86)]" : "text-label-2";
  const copyButton = list.visibility === "public" && (
    <Button variant="gray" className={glass} onClick={() => void copyLink()}>
      <Link2 aria-hidden />
      {listLabels.copyLink}
    </Button>
  );
  const menu = own && (
    <Menu>
      <MenuTrigger asChild>
        <IconButton label={listLabels.options} disabled={editMode} className={glass}>
          <Ellipsis />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={() => setEditing(true)} icon={<Pencil />}>
          {listLabels.editTitle}
        </MenuItem>
        {!desktop && list.visibility === "public" && (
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
  );
  const byline = (
    <>
      {owner && (
        <Link
          href={profilePath(owner, userId)}
          onPointerDown={() => warm(owner)}
          aria-label={own ? undefined : profileLabel(owner.name)}
          className={cn("inline-flex min-w-0 items-center gap-2 text-subhead", onScene ? "font-semibold hover:underline" : "text-label")}
        >
          <Avatar src={owner.avatar_url} crop={owner.avatar_crop} name={owner.name} className="size-6 text-[9px] min-[900px]:size-7 min-[900px]:text-[10px]" />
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
      {(!desktop || own || list.visibility !== "public") && <VisibilityTag visibility={list.visibility} className={desktop ? "text-[length:inherit] text-inherit" : undefined} />}
    </>
  );
  const reorderDone = (
    <>
      <p className="sr-only" role="status">
        {listLabels.reorderHint}
      </p>
      <Button onClick={() => setOrdering(false)}>{listLabels.reorderDone}</Button>
    </>
  );

  return (
    <div className="space-y-5">
      {desktop ? (
        <ListHero covers={covers}>
          <h1 className="font-display text-[2.75rem] font-bold leading-[1.04] tracking-[-0.03em] [overflow-wrap:anywhere] [text-wrap:balance] min-[1200px]:text-[3.5rem]">{list.title}</h1>
          {list.description && (
            <p className={cn("mt-3.5 max-w-2xl whitespace-pre-line text-[1.125rem] leading-snug [overflow-wrap:anywhere]", soft)}>{list.description}</p>
          )}
          <div className={cn("mt-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-subhead", soft)}>{byline}</div>
          <div className="mt-6 flex min-h-11 flex-wrap items-center gap-2.5">
            {own ? (
              !editMode && (
                <>
                  <Button onClick={() => adding.show()}>
                    <Plus aria-hidden />
                    {listLabels.addGame}
                  </Button>
                  {items.length > 0 && (
                    <Button variant="gray" className={glass} onClick={startOrdering}>
                      {listLabels.reorder}
                    </Button>
                  )}
                </>
              )
            ) : (
              owner && <FollowButton userId={owner.id} name={owner.name} />
            )}
            {copyButton}
            {menu}
          </div>
        </ListHero>
      ) : (
        <header className="min-w-0">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <h1 className="font-display min-w-0 text-title1 text-label [overflow-wrap:anywhere] sm:text-large-title">{list.title}</h1>
            {menu}
          </div>
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-footnote text-label-2">{byline}</div>
          {list.description && <p className="mt-3 whitespace-pre-line text-callout text-label-2 [overflow-wrap:anywhere]">{list.description}</p>}
        </header>
      )}

      {desktop ? (
        items.length > 0 && <div className="page-wide flex min-h-11 items-center">{editMode ? reorderDone : <ListViewToggle />}</div>
      ) : (
        <div className="flex min-h-11 items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {editMode ? (
              reorderDone
            ) : own ? (
              <>
                <Button variant="tinted" onClick={() => adding.show()}>
                  <Plus aria-hidden />
                  {listLabels.addGame}
                </Button>
                {items.length > 0 && (
                  <Button variant="gray" onClick={startOrdering}>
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
          </div>
          {!editMode && items.length > 0 && <GameDisplayMenu />}
        </div>
      )}

      {!editMode && items.length > 1 && (
        <div className="page-wide">
          <ListSortRow own={own} ownerName={owner?.name ?? freeOrderLabels.creatorFallback} title={list.title} order={order} onChange={setOrder} />
        </div>
      )}

      <div className="page-wide">
      {rows.length > 0 ? (
        editMode ? (
          <SortableList
            nearOnly
            items={rows.map((entry) => entry.game.id)}
            nameOf={(id) => byId.get(id)?.game.title ?? ""}
            onCommit={commitOrder}
            className="card divide-y divide-separator min-[900px]:max-w-3xl"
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
          <GameCollection ordered synopsis entries={entries} />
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
      </div>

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
          if (await actions.removeList(list)) nav.replace(LISTS_HREF);
        }}
      />
    </div>
  );
}

function Screen({ listId }: { listId: string }) {
  const { userId } = useClientSession();
  const query = useListDetail(listId);
  return (
    <div className="mx-auto w-full max-w-3xl min-[900px]:max-w-none">
      <div className="min-[900px]:hidden">
        <BackLink fallbackHref={userId && query.data?.list.owner_id === userId ? LISTS_HREF : COMMUNITY_LISTS_HREF} label="Listas" />
      </div>
      <div className="mt-1 min-[900px]:mt-0">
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
