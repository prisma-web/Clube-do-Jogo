"use client";

import { useEffect, useRef, useState } from "react";
import { Crop, ImagePlus, Trash2 } from "lucide-react";
import { useApp } from "@/components/app-provider";
import type { Club } from "@/components/club-context";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { cropImageFile, encodeImage } from "@/components/notes/note-image";
import { DEFAULT_AVATAR_CROP } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Notice, TextArea } from "@/components/ui/form";
import { Poster } from "@/components/ui/poster";
import { Select } from "@/components/ui/select";
import { DiscardGuard, Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  CUSTOM_GAME_COVER_ENCODINGS,
  CUSTOM_GAME_COVER_MAX,
  CUSTOM_GAME_LIMITS,
  createCustomGame,
  customGameErrorMessage,
  updateCustomGame,
} from "@/lib/custom-games";
import { lastPointerWasTouch } from "@/lib/keyboard";
import { createClient } from "@/lib/supabase/client";
import type { AvatarCrop, Game } from "@/lib/types";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const COVER_FRAME = { width: 300, height: 400 };
const THIS_YEAR = new Date().getFullYear();

export function CustomGameSheet({
  open,
  onOpenChange,
  clubs,
  initialTitle = "",
  game,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clubs: readonly Pick<Club, "id" | "name">[];
  initialTitle?: string;
  game?: Game | null;
  onSaved: (game: Game) => void;
}) {
  const { isDemo } = useApp();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [clubId, setClubId] = useState("");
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
      setClubId(game?.custom_club_id || clubs[0]?.id || "");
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
      setError("Use uma imagem PNG, JPEG ou WebP.");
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
      const encoded = await encodeImage(await cropImageFile(photo.file, crop, COVER_FRAME), CUSTOM_GAME_COVER_MAX, CUSTOM_GAME_COVER_ENCODINGS);
      if (encoded.length > CUSTOM_GAME_COVER_MAX) throw new Error("A imagem ficou grande demais. Escolha outra imagem.");
      setCover(encoded);
      setPhoto({ ...photo, crop });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível ler a imagem.");
    } finally {
      setEncoding(false);
      setFraming(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const parsedYear = year.trim() ? Number(year) : null;
    if (!cleanTitle) return setError("Dê um nome ao jogo.");
    if (parsedYear !== null && (!Number.isInteger(parsedYear) || parsedYear < 1950 || parsedYear > 2100))
      return setError("Use um ano entre 1950 e 2100.");
    if (!game && !clubId) return setError("Escolha o clube.");
    setBusy(true);
    setError("");
    try {
      if (isDemo) throw new Error("Disponível após configurar autenticação local.");
      const fields = {
        title: cleanTitle,
        year: parsedYear,
        platform: platform.trim() || null,
        description: description.trim() || null,
      };
      const saved = game
        ? await updateCustomGame(createClient(), game.id, { ...fields, cover })
        : await createCustomGame(createClient(), clubId, { ...fields, cover: cover || null });
      toast.show({ message: game ? "Jogo atualizado" : `${saved.title} adicionado ao clube` });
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
        title={game ? "Editar jogo personalizado" : "Adicionar jogo personalizado"}
        description={game ? undefined : "Para um jogo que o catálogo ainda não tem."}
      >
        <form onSubmit={save} className="space-y-4 pt-1">
          <DiscardGuard value={{ clubId, title, year, platform, description, cover }} />
          {!game && clubs.length > 1 && (
            <Select
              label="Clube"
              value={clubId}
              onValueChange={setClubId}
              options={clubs.map((club) => ({ value: club.id, label: club.name }))}
            />
          )}
          <TextField
            label="Nome do jogo"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={CUSTOM_GAME_LIMITS.title}
            autoFocus={!initialTitle && !lastPointerWasTouch()}
            required
          />
          <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-3">
            <TextField
              label="Ano"
              inputMode="numeric"
              placeholder={String(THIS_YEAR)}
              value={year}
              onChange={(event) => setYear(event.target.value.replace(/\D/g, "").slice(0, 4))}
            />
            <TextField
              label="Plataforma"
              placeholder="Ex.: PC, Switch"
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
                {shownCover ? "Trocar capa" : "Escolher capa"}
              </Button>
              {cover && photo && (
                <Button size="sm" variant="plain" onClick={() => setFraming(true)}>
                  <Crop aria-hidden className="size-4" />
                  Ajustar capa
                </Button>
              )}
              {shownCover && (
                <Button size="sm" variant="plain" onClick={() => setCover(null)}>
                  <Trash2 aria-hidden className="size-4" />
                  Remover capa
                </Button>
              )}
              <p className="text-footnote text-label-3">Opcional. PNG, JPEG ou WebP.</p>
            </div>
          </div>
          <TextArea
            label="Descrição curta"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={CUSTOM_GAME_LIMITS.description}
            rows={3}
            className="min-h-20"
            hint="Opcional. Ajuda o catálogo a encontrar o jogo certo."
          />
          {error && <Notice tone="error">{error}</Notice>}
          {!game && (
            <p className="list-note px-4 text-footnote text-label-2">
              Só membros do clube veem este jogo. Ele também vira um pedido para o catálogo: quando o jogo entrar
              lá, a ficha oficial substitui esta em votos, ciclos e diários.
            </p>
          )}
          <Button type="submit" block loading={busy} disabled={encoding || !title.trim()}>
            {game ? "Salvar" : "Adicionar ao clube"}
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
        title="Ajustar capa"
        saveLabel="Usar capa"
        frameClassName="aspect-[3/4] max-w-[15rem] rounded-card"
        onOpenChange={(next) => {
          if (!next && !encoding) setFraming(false);
        }}
        onSave={(crop) => void saveFraming(crop)}
      />
    </>
  );
}
