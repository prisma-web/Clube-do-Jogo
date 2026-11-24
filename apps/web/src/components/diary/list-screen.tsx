"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Ellipsis, ListOrdered, ListX, Pencil, Plus, Share2, StickyNote, Trash2 } from "lucide-react";
import { LIST_ITEM_NOTE_MAX_LENGTH } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { profileLabel, profilePath } from "@/components/person-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { EmptyState } from "@/components/ui/empty-state";
import { TextArea } from "@/components/ui/form";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { BackLink } from "@/components/ui/page";
import { Poster } from "@/components/ui/poster";
import { QueryState } from "@/components/ui/query-state";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { countGames, diaryKeys, fetchListDetail, listPath, type ListDetail, type ListEntry } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { FollowButton } from "./follow-button";
import { GamePicker } from "./game-picker";
import { ListEditorSheet } from "./lists";
import { VisibilityTag, gameHref } from "./parts";
import { PersonalScope, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

const LISTS_HREF = "/diario?aba=listas";

function ListSkeleton() {
  return (
    <div className="space-y-5" aria-label="Carregando a lista">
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
      title="Nota do item"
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
          label="Por que este jogo está na lista?"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={LIST_ITEM_NOTE_MAX_LENGTH}
          placeholder="Uma nota curta (opcional)"
          hint={`${note.length} de ${LIST_ITEM_NOTE_MAX_LENGTH} caracteres`}
          autoFocus
        />
      </form>
    </Sheet>
  );
}

function Detail({ detail }: { detail: ListDetail }) {
  const { list, owner, items } = detail;
  const { userId } = useDiary();
  const actions = useDiaryActions();
  const router = useRouter();
  const { show } = useToast();
  const own = list.owner_id === userId;
  const [draft, setDraft] = useState<ListEntry[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [noteFor, setNoteFor] = useState<ListEntry | null>(null);
  const rows = draft || items;
  const taken = useMemo(() => new Set(items.map((item) => item.game.id)), [items]);

  const move = (index: number, step: -1 | 1) =>
    setDraft((current) => {
      const next = [...(current || items)];
      [next[index], next[index + step]] = [next[index + step], next[index]];
      return next;
    });

  async function share() {
    const url = `${window.location.origin}${listPath(list.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: list.title, url });
      else {
        await navigator.clipboard.writeText(url);
        show({ message: "Link da lista copiado" });
      }
    } catch (error) {
      // Closing the share sheet is not an error.
      if (!(error instanceof DOMException && error.name === "AbortError")) show({ message: "Não foi possível compartilhar agora.", tone: "error" });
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
                {/* Stays in place (disabled) while reordering, so the title does not reflow. */}
                <IconButton label="Opções da lista" disabled={Boolean(draft)}>
                  <Ellipsis />
                </IconButton>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setEditing(true)} icon={<Pencil />}>
                  Editar lista
                </MenuItem>
                {list.visibility === "public" && (
                  <MenuItem onSelect={() => void share()} icon={<Share2 />}>
                    Compartilhar
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem destructive onSelect={() => setDeleting(true)} icon={<Trash2 />}>
                  Excluir lista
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
              <span className="truncate">{own ? "Você" : owner.name}</span>
            </Link>
          )}
          <span className="tabular">{countGames(items.length)}</span>
          {list.ranked && (
            <span className="inline-flex items-center gap-1">
              <ListOrdered aria-hidden className="size-3.5" />
              Ranqueada
            </span>
          )}
          <VisibilityTag visibility={list.visibility} />
        </div>
        {list.description && <p className="mt-3 whitespace-pre-line text-callout text-label-2 [overflow-wrap:anywhere]">{list.description}</p>}
      </header>

      {/* One toolbar row of fixed height: entering or leaving "Reordenar" swaps the buttons, nothing moves. */}
      <div className="flex h-11 items-center gap-2">
        {draft ? (
          <>
            <p className="sr-only" role="status">
              Reordenando: use as setas de cada jogo para mudar a ordem e toque em Concluir.
            </p>
            <Button variant="gray" onClick={() => setDraft(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                void actions.setListOrder(list, draft, items);
                setDraft(null);
              }}
            >
              <Check aria-hidden />
              Concluir ordem
            </Button>
          </>
        ) : own ? (
          <>
            <Button variant="tinted" onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              Adicionar jogo
            </Button>
            {items.length > 1 && (
              <Button variant="gray" onClick={() => setDraft(items)}>
                <ArrowUpDown aria-hidden />
                Reordenar
              </Button>
            )}
          </>
        ) : (
          <>
            {owner && <FollowButton userId={owner.id} name={owner.name} />}
            {list.visibility === "public" && (
              <Button variant="gray" onClick={() => void share()}>
                <Share2 aria-hidden />
                Compartilhar
              </Button>
            )}
          </>
        )}
      </div>

      {rows.length > 0 ? (
        <ol className="card divide-y divide-separator overflow-hidden">
          {rows.map((entry, index) => (
            <li key={entry.game.id} className="flex min-h-[5.25rem] items-center gap-3 py-2.5 pl-4 pr-2">
              {list.ranked && (
                <span className="tabular w-6 shrink-0 text-center text-title3 font-semibold text-label-2" aria-label={`Posição ${index + 1}`}>
                  {index + 1}
                </span>
              )}
              <Link href={gameHref(entry.game.id)} className="flex min-w-0 flex-1 items-center gap-3">
                <Poster src={entry.game.image_url} title={entry.game.title} thumb className="w-12" />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span className="truncate text-body text-label">{entry.game.title}</span>
                    {entry.game.release_year ? <span className="tabular shrink-0 text-footnote text-label-2">{entry.game.release_year}</span> : null}
                  </span>
                  {entry.note && <span className="mt-0.5 line-clamp-2 text-subhead text-label-2 [overflow-wrap:anywhere]">{entry.note}</span>}
                </span>
              </Link>
              {draft ? (
                <span className="flex shrink-0">
                  <IconButton label={`Subir ${entry.game.title}`} variant="plain" disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp />
                  </IconButton>
                  <IconButton label={`Descer ${entry.game.title}`} variant="plain" disabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                    <ArrowDown />
                  </IconButton>
                </span>
              ) : own ? (
                <Menu>
                  <MenuTrigger asChild>
                    <IconButton label={`Opções de ${entry.game.title}`} variant="plain">
                      <Ellipsis />
                    </IconButton>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem onSelect={() => setNoteFor(entry)} icon={<StickyNote />}>
                      {entry.note ? "Editar nota" : "Adicionar nota"}
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem destructive onSelect={() => void actions.removeListItem(list, entry)} icon={<Trash2 />}>
                      Remover da lista
                    </MenuItem>
                  </MenuContent>
                </Menu>
              ) : (
                <span className="w-2" />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="card">
          <EmptyState
            compact
            title="Lista vazia"
            message={own ? "Adicione o primeiro jogo." : "Ainda não há jogos nesta lista."}
            className={cn(!own && "py-10")}
          />
        </div>
      )}

      <Sheet open={adding} onOpenChange={setAdding} title="Adicionar à lista" description={list.title}>
        {/* The sheet stays open to add several games; the row itself confirms ("Já está"), so no toast covers the results. */}
        <GamePicker taken={taken} onPick={(game) => void actions.addListItem(list, game, { quiet: true })} />
      </Sheet>
      <ListEditorSheet open={editing} onOpenChange={setEditing} list={list} />
      <NoteSheet entry={noteFor} onClose={() => setNoteFor(null)} onSave={(entry, note) => void actions.setListItemNote(list, entry, note)} />
      <Confirm
        open={deleting}
        onOpenChange={setDeleting}
        title="Excluir esta lista?"
        message={`“${list.title}” e as notas dos itens serão apagadas. Os jogos continuam no seu diário.`}
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          if (await actions.removeList(list)) router.replace(LISTS_HREF);
        }}
      />
    </div>
  );
}

function Screen({ listId }: { listId: string }) {
  const { supabase, isDemo } = useDiary();
  // Public lists are readable signed out too (docs/public-profiles.md).
  const query = useStaleQuery<ListDetail | null>(
    diaryKeys.list(listId),
    () => (isDemo ? Promise.resolve(null) : fetchListDetail(supabase, listId)),
    true,
    { isEmpty: (detail) => detail === null },
  );
  return (
    <div className="mx-auto w-full max-w-3xl">
      <BackLink fallbackHref={LISTS_HREF} label="Listas" />
      <div className="mt-1">
        {/* `null` is a confirmed "not found" (private, deleted or a bad link), never a loading state. */}
        {query.data === null ? (
          <EmptyState
            icon={<ListX />}
            title="Lista não encontrada"
            message="Ela pode ser privada, só para seguidores, ou ter sido excluída."
            action={
              <ButtonLink href={LISTS_HREF} variant="tinted">
                Ver suas listas
              </ButtonLink>
            }
          />
        ) : (
          <QueryState query={query} skeleton={<ListSkeleton />} errorTitle="Não foi possível abrir a lista">
            {(detail) => (detail ? <Detail detail={detail} /> : null)}
          </QueryState>
        )}
      </div>
    </div>
  );
}

/** A list of games with its items in order; the owner adds, annotates, reorders and removes. */
export function ListScreen({ listId }: { listId: string }) {
  return (
    <PersonalScope>
      <Screen key={listId} listId={listId} />
    </PersonalScope>
  );
}
