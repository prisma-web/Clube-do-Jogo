"use client";

import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { useEffect, useRef, useState } from "react";
import type { AvatarCrop } from "@clube-do-jogo/domain";
import { Check, Crop, ImagePlus, Images, Trash2 } from "lucide-react";
import { useClub, type Club } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { encodeImage } from "@/components/notes/note-image";
import { DEFAULT_AVATAR_CROP } from "@/components/ui/avatar";
import { ListRow, ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { automaticClubArt, CLUB_ART_COUNT, isClubArt } from "@/lib/club-art";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { CLUB_PICTURE_IMAGE } from "@clube-do-jogo/domain";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";
import { CLUB_ARTS, ClubArtwork, ClubCover, primeClubPicture, useClubPicture, type ClubPhoto } from "./club-art";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_PICTURE_LENGTH = 580_000;
const ENCODINGS: Array<[number, number]> = [
  [1280, 0.8],
  [1280, 0.7],
  [1024, 0.7],
  [800, 0.65],
  [640, 0.6],
];

function pictureError(error: { message?: string; hint?: string } | null) {
  const text = `${error?.message || ""}`;
  if (/club_pictures_image_valid/.test(text)) return "A imagem ficou grande demais. Escolha outra imagem.";
  if (/rate_limited/.test(text)) return error?.hint || "Muitas alterações em pouco tempo. Aguarde um minuto.";
  if (/club_admin_required/.test(text)) return "Só administradores trocam a imagem do clube.";
  return "Não foi possível salvar a imagem do clube.";
}

const CENTERED = DEFAULT_AVATAR_CROP;
const isCentered = (crop: AvatarCrop) => crop.x === CENTERED.x && crop.y === CENTERED.y && crop.zoom === CENTERED.zoom;

type Framing = { url: string; crop: AvatarCrop; file: File | null };

function ClubNameOverlay({ name }: { name: string }) {
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.7),transparent_60%)]" />
      <span className="font-display pointer-events-none absolute inset-x-4 bottom-3 truncate text-title2 text-white">{name}</span>
    </>
  );
}

export function ClubPictureSettings({ club }: { club: Club }) {
  const { refresh } = useClub();
  const { isDemo, showError } = useApp();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const saved = useClubPicture(club);
  const [picture, setPicture] = useState<ClubPhoto | null | undefined>(undefined);
  const [art, setArt] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [framing, setFraming] = useState<Framing | null>(null);
  const [framingOpen, setFramingOpen] = useState(false);
  const shownPicture = picture === undefined ? saved : picture;
  const hasPicture = picture === undefined ? Boolean(club.pictureVersion) : Boolean(picture);
  const chosenArt = art === undefined ? (isClubArt(club.art) ? club.art : null) : art;
  const automatic = automaticClubArt(club.id);

  const localUrl = framing?.file ? framing.url : null;
  useEffect(() => {
    if (!localUrl) return;
    return () => URL.revokeObjectURL(localUrl);
  }, [localUrl]);

  function keepPicture(next: ClubPhoto | null, version: string | null) {
    if (next && version) primeClubPicture(club.id, version, next);
    setPicture(next);
    refresh();
  }

  async function storePicture(next: string | null) {
    if (isDemo) throw new Error("Disponível após configurar autenticação local.");
    const { data, error } = await createClient().rpc("set_club_picture", rpcArgsWithNulls<"set_club_picture">({ target_club: club.id, picture: next }));
    if (error) throw new Error(pictureError(error));
    keepPicture(next ? { url: next, crop: null } : null, data);
    return next;
  }

  async function uploadFile(file: File) {
    if (mediaUploadsEnabled() && !isDemo) {
      const stored = await uploadPicture<{ url: string; updatedAt: string }>(`/api/clubs/${club.id}/picture`, file, CLUB_PICTURE_IMAGE);
      keepPicture({ url: stored.url, crop: null }, stored.updatedAt);
      return stored.url;
    }
    const encoded = await encodeImage(file, MAX_PICTURE_LENGTH, ENCODINGS);
    if (encoded.length > MAX_PICTURE_LENGTH) throw new Error("A imagem ficou grande demais. Escolha outra imagem.");
    await storePicture(encoded);
    return encoded;
  }

  async function storeCrop(url: string, crop: AvatarCrop) {
    if (isDemo) throw new Error("Disponível após configurar autenticação local.");
    const { x, y, zoom } = crop;
    const { data, error } = await createClient().rpc("set_club_picture_crop", { target_club: club.id, picture_crop: { x, y, zoom } });
    if (error) throw new Error(pictureError(error));
    keepPicture({ url, crop }, data);
  }

  function frame(next: Framing) {
    setChoosing(false);
    setFraming(next);
    setFramingOpen(true);
  }

  function pick(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      showError(new Error("Use uma imagem PNG, JPEG ou WebP."));
      return;
    }
    frame({ url: URL.createObjectURL(file), crop: CENTERED, file });
  }

  async function saveFraming(crop: AvatarCrop) {
    if (!framing) return;
    setBusy(true);
    let { url, file } = framing;
    try {
      if (file) {
        url = await uploadFile(file);
        file = null;
        setFraming({ url, crop, file });
        if (!isCentered(crop)) await storeCrop(url, crop);
      } else {
        await storeCrop(url, crop);
      }
      setFramingOpen(false);
      toast.show({ message: "Foto do clube atualizada" });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await storePicture(null);
      setChoosing(false);
      toast.show({ message: "Foto removida. O clube volta a usar a arte." });
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function chooseArt(next: number | null) {
    if (next === chosenArt || isDemo) return;
    const previous = chosenArt;
    setArt(next);
    const { error } = await createClient().from("club_settings").update({ art: next }).eq("club_id", club.id);
    if (error) {
      setArt(previous);
      showError(new Error("Não foi possível trocar a arte do clube."));
      return;
    }
    refresh();
  }

  return (
    <>
      <ListSection title="Imagem do clube" footer="Aparece na lista de clubes e no seletor de clubes.">
        <li className="p-3">
          <span className="relative block overflow-hidden rounded-[calc(var(--r-card)-0.75rem)]">
            <ClubCover club={club} art={chosenArt ?? automatic} picture={shownPicture} className="aspect-[9/4] w-full" />
            <ClubNameOverlay name={club.name} />
          </span>
        </li>
        {shownPicture && (
          <ListRow
            leading={<Crop className="size-5 text-accent-text" />}
            title={<span className="text-accent-text">Ajustar foto</span>}
            onClick={busy ? undefined : () => frame({ url: shownPicture.url, crop: shownPicture.crop ?? CENTERED, file: null })}
          />
        )}
        <ListRow
          leading={<Images className="size-5 text-accent-text" />}
          title={<span className="text-accent-text">Trocar imagem</span>}
          onClick={busy ? undefined : () => setChoosing(true)}
        />
      </ListSection>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      <Sheet open={choosing} onOpenChange={setChoosing} title="Imagem do clube">
        <div className="space-y-6 pt-1">
          <ListSection>
            <ListRow
              leading={<ImagePlus className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">{hasPicture ? "Enviar outra foto" : "Enviar foto"}</span>}
              subtitle="PNG, JPEG ou WebP"
              onClick={busy ? undefined : () => input.current?.click()}
            />
            {hasPicture && (
              <ListRow
                leading={<Trash2 className="size-5" />}
                title="Remover foto"
                destructive
                onClick={busy ? undefined : () => void remove()}
              />
            )}
          </ListSection>
          <ListSection
            title="Artes"
            footer={
              hasPicture
                ? "A foto tem prioridade: a arte aparece se ela for removida."
                : `Automática usa a arte sorteada para este clube (${CLUB_ARTS[automatic].name}), a mesma para todos.`
            }
          >
            <li className="p-3">
              <div role="radiogroup" aria-label="Arte do clube" className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 min-[600px]:grid-cols-4">
                {[null, ...Array.from({ length: CLUB_ART_COUNT }, (_, index) => index)].map((option) => {
                  const selected = option === chosenArt;
                  const name = option === null ? "Automática" : CLUB_ARTS[option].name;
                  return (
                    <button
                      key={option ?? "auto"}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => void chooseArt(option)}
                      className={cn(
                        "group relative overflow-hidden rounded-[calc(var(--r-card)-0.75rem)] text-left -outline-offset-2 transition-shadow",
                        selected ? "shadow-[0_0_0_2.5px_var(--accent)]" : "shadow-[0_0_0_0.5px_var(--separator)]",
                      )}
                    >
                      <span className="block aspect-[16/9]">
                        <ClubArtwork art={option ?? automatic} />
                      </span>
                      <span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.65),transparent_55%)]" />
                      <span className="absolute inset-x-2 bottom-1.5 flex items-center justify-between gap-1 text-caption2 font-semibold normal-case tracking-normal text-white">
                        <span className="truncate">{name}</span>
                        {selected && <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </li>
          </ListSection>
        </div>
      </Sheet>

      <ImageCropEditor
        imageUrl={framing?.url ?? null}
        name={`Foto de ${club.name}`}
        crop={framing?.crop ?? CENTERED}
        centered={CENTERED}
        open={framingOpen}
        saving={busy}
        title="Ajustar foto"
        saveLabel="Usar foto"
        frameClassName="aspect-[9/4] rounded-card"
        overlay={<ClubNameOverlay name={club.name} />}
        onOpenChange={(open) => {
          if (!open && !busy) setFramingOpen(false);
        }}
        onSave={(crop) => void saveFraming(crop)}
      />
    </>
  );
}
