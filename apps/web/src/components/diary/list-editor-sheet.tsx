"use client";

import { useId, useState } from "react";
import { LIST_DESCRIPTION_MAX_LENGTH, LIST_TITLE_MAX_LENGTH, listLabels, type DiaryVisibility, type GameList } from "@clube-do-jogo/domain";
import { useDiaryVisibility, useListActions } from "@clube-do-jogo/client";
import { Button } from "@/components/ui/button";
import { Notice, TextArea } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Sheet, useDiscardGuard } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { diaryErrorMessage } from "@/lib/diary";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { revealElement } from "@/lib/scroll-restoration";
import { VisibilityField } from "./parts";
import { personal } from "./scope";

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
  const actions = useListActions();
  const preferred = useDiaryVisibility(!list);
  const [title, setTitle] = useState(list?.title || "");
  const [description, setDescription] = useState(list?.description || "");
  const [ranked, setRanked] = useState(list?.ranked ?? false);
  const [visibilityChoice, setVisibilityChoice] = useState<DiaryVisibility | null>(list?.visibility ?? null);
  const [error, setError] = useState("");
  useDiscardGuard({ title, description, ranked, visibilityChoice });
  const visibility = visibilityChoice ?? preferred.data ?? "public";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const input = { title: title.trim(), description: description.trim() || null, ranked, visibility };
    if (!input.title) return setError(listLabels.titleRequired);
    setError("");
    onBusy(true);
    try {
      if (list) {
        await actions.editList(list, input);
        onDone({ ...list, ...input });
      } else onDone(await actions.addList(input));
    } catch (failure) {
      setError(diaryErrorMessage(failure, listLabels.saveFailed));
    } finally {
      onBusy(false);
    }
  }

  return (
    <form id={formId} onSubmit={submit} className="space-y-5">
      {error && (
        <div ref={(node) => revealElement(node, "nearest")}>
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <TextField
        label={listLabels.titleField}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={LIST_TITLE_MAX_LENGTH}
        placeholder={listLabels.titlePlaceholder}
        autoFocus={!list && !lastPointerWasTouch()}
        required
      />
      <TextArea
        label={listLabels.descriptionField}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        maxLength={LIST_DESCRIPTION_MAX_LENGTH}
        placeholder={listLabels.descriptionPlaceholder}
        className="min-h-20"
      />
      <ListSection footer={listLabels.rankedHint}>
        <ListRow title={listLabels.ranked} trailing={<Switch checked={ranked} onCheckedChange={setRanked} label={listLabels.ranked} />} />
      </ListSection>
      <VisibilityField value={visibility} onChange={setVisibilityChoice} />
    </form>
  );
}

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
      title={list ? listLabels.editTitle : listLabels.newTitle}
      trailing={
        <Button type="submit" form={formId} size="sm" loading={busy}>
          {list ? listLabels.saveAction : listLabels.createAction}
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
