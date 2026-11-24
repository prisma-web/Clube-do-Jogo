"use client";

import { useId, useState } from "react";
import { ListOrdered } from "lucide-react";
import {
  LIST_DESCRIPTION_MAX_LENGTH,
  LIST_TITLE_MAX_LENGTH,
  type DiaryVisibility,
  type GameList,
} from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { useStaleQuery } from "@/hooks/use-stale-query";
import { Button } from "@/components/ui/button";
import { Notice, TextArea } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Poster } from "@/components/ui/poster";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { countGames, diaryErrorMessage, diaryKeys, fetchDiaryVisibility, fetchLists, listPath, type DiaryGame, type ListSummary } from "@/lib/diary";
import { cn } from "@/lib/utils";
import { VisibilityField, VisibilityTag } from "./parts";
import { useAudienceKey, useProfileAudience } from "./profile-audience";
import { personal, useDiary } from "./scope";
import { useDiaryActions } from "./use-diary-actions";

/** A person's lists the reader may see. */
export function useLists(ownerId: string | null) {
  const { supabase, isDemo } = useDiary();
  const audience = useProfileAudience();
  const key = useAudienceKey();
  return useStaleQuery<ListSummary[]>(
    key(diaryKeys.lists(ownerId || "")),
    () => (isDemo ? Promise.resolve([]) : fetchLists(supabase, ownerId!, audience)),
    Boolean(ownerId),
    { isEmpty: (lists) => lists.length === 0 },
  );
}

/** Up to five covers overlapping like a hand of cards (Letterboxd's list strip). Always five slots wide. */
export function CoverStrip({ covers, className }: { covers: readonly DiaryGame[]; className?: string }) {
  return (
    <span aria-hidden className={cn("flex", className)}>
      {Array.from({ length: 5 }).map((_, index) => {
        const game = covers[index];
        return (
          <span
            key={game?.id || index}
            style={{ zIndex: 5 - index }}
            className={cn("relative block w-[22%] shrink-0 rounded-[8px] ring-2 ring-[var(--bg-2)]", index > 0 && "-ml-[2.5%]")}
          >
            {game ? (
              <Poster src={game.image_url} title={game.title} thumb className="w-full" />
            ) : (
              <span className="block aspect-[3/4] w-full rounded-[8px] bg-bg-3 shadow-[inset_0_0_0_0.5px_var(--separator)]" />
            )}
          </span>
        );
      })}
    </span>
  );
}

/** A list as a card: cover strip, title, and one line with the count, type and visibility. */
export function ListCard({ list, owner }: { list: ListSummary; owner?: string | null }) {
  return (
    <li className="min-w-0">
      <Link
        href={listPath(list.id)}
        className="card block p-3 transition-[box-shadow,transform] duration-150 hover:shadow-[var(--glass-shadow)] press:scale-[0.99]"
      >
        <CoverStrip covers={list.covers} />
        <span className="mt-3 block truncate text-headline text-label">{list.title}</span>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-footnote text-label-2">
          {owner && <span className="truncate">{owner}</span>}
          <span className="tabular">{countGames(list.item_count)}</span>
          {list.ranked && (
            <span className="inline-flex items-center gap-1">
              <ListOrdered aria-hidden className="size-3.5" />
              Ranqueada
            </span>
          )}
          <VisibilityTag visibility={list.visibility} />
        </span>
      </Link>
    </li>
  );
}

export function ListCardSkeleton() {
  return (
    <li aria-hidden className="card p-3">
      <span className="flex">
        {[0, 1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className={cn("aspect-[3/4] w-[22%] rounded-[8px]", index > 0 && "-ml-[2.5%]")} />
        ))}
      </span>
      <Skeleton className="mt-3 h-[1.375rem] w-3/5" />
      <Skeleton className="mt-1 h-4 w-2/5" />
    </li>
  );
}

/** Lists in one column on the phone and two from 640 px. */
export function ListGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3 sm:grid-cols-2">{children}</ul>;
}

function ListForm({
  formId,
  list,
  onBusy,
  onDone,
}: {
  formId: string;
  list?: GameList | null;
  onBusy: (busy: boolean) => void;
  onDone: (list: GameList) => void;
}) {
  const { supabase, userId, isDemo } = useDiary();
  const actions = useDiaryActions();
  const preferred = useStaleQuery<DiaryVisibility>(
    diaryKeys.visibility,
    () => (isDemo ? Promise.resolve("followers") : fetchDiaryVisibility(supabase, userId!)),
    Boolean(userId) && !list,
    { staleTime: 300_000, persist: true },
  );
  const [title, setTitle] = useState(list?.title || "");
  const [description, setDescription] = useState(list?.description || "");
  const [ranked, setRanked] = useState(list?.ranked ?? false);
  const [visibilityChoice, setVisibilityChoice] = useState<DiaryVisibility | null>(list?.visibility ?? null);
  const [error, setError] = useState("");
  const visibility = visibilityChoice ?? preferred.data ?? "followers";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const input = { title: title.trim(), description: description.trim() || null, ranked, visibility };
    if (!input.title) return setError("Dê um título à lista.");
    setError("");
    onBusy(true);
    try {
      if (list) {
        await actions.editList(list, input);
        onDone({ ...list, ...input });
      } else onDone(await actions.addList(input));
    } catch (failure) {
      setError(diaryErrorMessage(failure, "Não foi possível salvar a lista. Tente de novo."));
    } finally {
      onBusy(false);
    }
  }

  return (
    <form id={formId} onSubmit={submit} className="space-y-5">
      {error && (
        // The form scrolls: bring the message into view wherever the person was.
        <div ref={(node) => node?.scrollIntoView({ block: "nearest", behavior: "smooth" })}>
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <TextField
        label="Título"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={LIST_TITLE_MAX_LENGTH}
        placeholder="Ex.: Metroidvanias essenciais"
        autoFocus={!list}
        required
      />
      <TextArea
        label="Descrição"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        maxLength={LIST_DESCRIPTION_MAX_LENGTH}
        placeholder="Do que é esta lista? (opcional)"
        className="min-h-20"
      />
      <ListSection footer="Numa lista ranqueada os jogos são numerados e a ordem é a sua classificação.">
        <ListRow title="Lista ranqueada" trailing={<Switch checked={ranked} onCheckedChange={setRanked} label="Lista ranqueada" />} />
      </ListSection>
      <VisibilityField value={visibility} onChange={setVisibilityChoice} />
    </form>
  );
}

/** Creates a list, or edits `list`: title, description, ranked or not, and who can see it. */
export const ListEditorSheet = personal(function ListEditorSheet({
  open,
  onOpenChange,
  list,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list?: GameList | null;
  onSaved?: (list: GameList) => void;
}) {
  const formId = useId();
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      title={list ? "Editar lista" : "Nova lista"}
      trailing={
        <Button type="submit" form={formId} size="sm" loading={busy}>
          {list ? "Salvar" : "Criar"}
        </Button>
      }
    >
      <ListForm
        formId={formId}
        list={list}
        onBusy={setBusy}
        onDone={(saved) => {
          setBusy(false);
          onOpenChange(false);
          onSaved?.(saved);
        }}
      />
    </Sheet>
  );
});
