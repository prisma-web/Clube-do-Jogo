"use client";

import { useEffect, useRef, useState } from "react";
import { Crop, ImagePlus, Trash2 } from "lucide-react";
import { useAppPick } from "@/components/app-provider";
import type { Club } from "@/components/club-context";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { cropImageFile, encodeImage } from "@/components/notes/note-image";
import { DEFAULT_AVATAR_CROP } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Notice, TextArea } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { DiscardGuard, Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { createCustomGame, updateCustomGame } from "@clube-do-jogo/data";
import {
  CUSTOM_GAME_COVER_ENCODINGS,
  CUSTOM_GAME_COVER_FRAME,
  CUSTOM_GAME_COVER_MAX,
  CUSTOM_GAME_COVER_TYPES,
  CUSTOM_GAME_LIMITS,
  customGameErrorMessage,
  customGameFields,
  customGameLabels,
  customGameYearInput,
} from "@clube-do-jogo/domain";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { createDataPort } from "@/lib/supabase/client";
import type { AvatarCrop, Game } from "@/lib/types";

const ACCEPTED: readonly string[] = CUSTOM_GAME_COVER_TYPES;
const THIS_YEAR = new Date().getFullYear();

export function CustomGameSheet({
  open,
  onOpenChange,
  club,
  initialTitle = "",
  game,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  club: Pick<Club, "id" | "name">;
  initialTitle?: string;
  game?: Game | null;
  onSaved: (game: Game) => void;
}) {
  const { isDemo } = useAppPick("isDemo");
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [platform, setPlatform] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState<string | null | undefined>(undefined);
  const [photo, setPhoto] = useState<{ url: string; file: File; crop: AvatarCrop } | null>(null);
  const [framing, setFraming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [encoding, setEncoding] = useState(false);
  const [error, setError] = useState("");
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setTitle(game?.title || initialTitle.trim());
      setYear(game?.release_year ? String(game.release_year) : "");
      setPlatform(game?.platforms?.[0] || "");
      setDescription(game?.description || "");
      setCover(game ? undefined : null);
      setPhoto(null);
      setFraming(false);
      setError("");
    }
  }
  const shownCover = cover === undefined ? game?.image_url || null : cover;

  const photoUrl = photo?.url;
  useEffect(() => {
    if (!photoUrl) return;
    return () => URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  function chooseCover(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      setError(customGameLabels.coverType);
      return;
    }
    setError("");
    setPhoto({ url: URL.createObjectURL(file), file, crop: DEFAULT_AVATAR_CROP });
    setFraming(true);
  }

  async function saveFraming(crop: AvatarCrop) {
    if (!photo) return;
    setEncoding(true);
    setError("");
    try {
      const encoded = await encodeImage(await cropImageFile(photo.file, crop, CUSTOM_GAME_COVER_FRAME), CUSTOM_GAME_COVER_MAX, CUSTOM_GAME_COVER_ENCODINGS);
      if (encoded.length > CUSTOM_GAME_COVER_MAX) throw new Error(customGameLabels.coverTooLarge);
      setCover(encoded);
      setPhoto({ ...photo, crop });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : customGameLabels.coverUnreadable);
    } finally {
      setEncoding(false);
      setFraming(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const checked = customGameFields({ title, year, platform, description });
    if (!checked.input) return setError(checked.problem);
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error(customGameLabels.demo);
      const fields = checked.input;
      const saved = game
        ? await updateCustomGame(createDataPort().database, game.id, { ...fields, cover })
        : await createCustomGame(createDataPort().database, club.id, { ...fields, cover: cover || null });
      toast.show({ message: game ? customGameLabels.updated : customGameLabels.added(saved.title) });
      onOpenChange(false);
      onSaved(saved);
    } catch (reason) {
      setError(customGameErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title={game ? customGameLabels.editTitle : customGameLabels.addTitle}
        description={game ? undefined : customGameLabels.addDescription}
      >
        <form onSubmit={save} className="space-y-4 pt-1">
          <DiscardGuard value={{ title, year, platform, description, cover }} />
          <TextField
            label={customGameLabels.name}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={CUSTOM_GAME_LIMITS.title}
            autoFocus={!initialTitle && !lastPointerWasTouch()}
            required
          />
          <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3">
            <TextField
              label={customGameLabels.year}
              inputMode="numeric"
              placeholder={String(THIS_YEAR)}
              value={year}
              onChange={(event) => setYear(customGameYearInput(event.target.value))}
            />
            <TextField
              label={customGameLabels.platform}
              placeholder={customGameLabels.platformPlaceholder}
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              maxLength={CUSTOM_GAME_LIMITS.platform}
            />
          </div>
          <div className="flex items-center gap-4 px-1">
            <Poster src={shownCover} title={title.trim() || "Jogo"} className="w-20" />
            <div className="flex min-w-0 flex-col items-start gap-2">
              <input
                ref={input}
                type="file"
                accept={ACCEPTED.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  chooseCover(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <Button size="sm" variant="gray" loading={encoding} onClick={() => input.current?.click()}>
                <ImagePlus aria-hidden className="size-4" />
                {shownCover ? customGameLabels.replaceCover : customGameLabels.chooseCover}
              </Button>
              {cover && photo && (
                <Button size="sm" variant="plain" onClick={() => setFraming(true)}>
                  <Crop aria-hidden className="size-4" />
                  {customGameLabels.adjustCover}
                </Button>
              )}
              {shownCover && (
                <Button size="sm" variant="plain" onClick={() => setCover(null)}>
                  <Trash2 aria-hidden className="size-4" />
                  {customGameLabels.removeCover}
                </Button>
              )}
              <p className="text-footnote text-label-3">{customGameLabels.coverHint}</p>
            </div>
          </div>
          <TextArea
            label={customGameLabels.description}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={CUSTOM_GAME_LIMITS.description}
            rows={3}
            className="min-h-20"
            hint={customGameLabels.descriptionHint}
          />
          {error && <Notice tone="error">{error}</Notice>}
          {!game && (
            <p className="list-note px-4 text-footnote text-label-2">
              {customGameLabels.addNote}
            </p>
          )}
          <Button type="submit" block loading={busy} disabled={encoding || !title.trim()}>
            {game ? customGameLabels.save : customGameLabels.add}
          </Button>
        </form>
      </Sheet>
      <ImageCropEditor
        imageUrl={photo?.url ?? null}
        name={title.trim() || "Capa"}
        crop={photo?.crop ?? DEFAULT_AVATAR_CROP}
        centered={DEFAULT_AVATAR_CROP}
        open={open && framing}
        saving={encoding}
        title={customGameLabels.adjustCover}
        saveLabel={customGameLabels.useCover}
        frameClassName="aspect-[3/4] max-w-[15rem] rounded-card"
        onOpenChange={(next) => {
          if (!next && !encoding) setFraming(false);
        }}
        onSave={(crop) => void saveFraming(crop)}
      />
    </>
  );
}
