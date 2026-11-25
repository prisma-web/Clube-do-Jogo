"use client";

import { rpcArgsWithNulls } from "@clube-do-jogo/data";
import { useRef, useState } from "react";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useClub, type Club } from "@/components/club-provider";
import { useApp } from "@/components/app-provider";
import { encodeImage } from "@/components/notes/note-image";
import { ListRow, ListSection } from "@/components/ui/list";
import { useToast } from "@/components/ui/toast";
import { automaticClubArt, CLUB_ART_COUNT, isClubArt } from "@/lib/club-art";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { CLUB_PICTURE_IMAGE } from "@/lib/media-image";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";
import { CLUB_ARTS, ClubArtwork, ClubCover, primeClubPicture, useClubPicture } from "./club-art";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
// set_club_picture refuses data URLs above 600 000 characters (club_pictures_image_valid); keep a margin.
const MAX_PICTURE_LENGTH = 580_000;
// A banner is at most ~1280 px wide on a large screen.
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

/**
 * The club's picture in its settings (admins): a preview of the banner, "Enviar foto" / "Remover
 * foto" and "Escolher arte" (the placeholder used without a photo, automatic by default).
 */
export function ClubPictureSettings({ club }: { club: Club }) {
  const { refresh } = useClub();
  const { isDemo, showError } = useApp();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const saved = useClubPicture(club);
  // What was just chosen here, until the club list brings it back (undefined = follow the club).
  const [picture, setPicture] = useState<string | null | undefined>(undefined);
  const [art, setArt] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const shownPicture = picture === undefined ? saved : picture;
  const hasPicture = picture === undefined ? Boolean(club.pictureVersion) : Boolean(picture);
  const chosenArt = art === undefined ? (isClubArt(club.art) ? club.art : null) : art;
  const automatic = automaticClubArt(club.id);

  async function savePicture(next: string | null) {
    if (isDemo) throw new Error("Disponível após configurar autenticação local.");
    const { data, error } = await createClient().rpc("set_club_picture", rpcArgsWithNulls<"set_club_picture">({ target_club: club.id, picture: next }));
    if (error) throw new Error(pictureError(error));
    if (next && typeof data === "string") primeClubPicture(club.id, data, next);
    setPicture(next);
    refresh();
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      showError(new Error("Use uma imagem PNG, JPEG ou WebP."));
      return;
    }
    setBusy(true);
    try {
      if (mediaUploadsEnabled() && !isDemo) {
        // A file in the media bucket (the route checks, stores and records it).
        const saved = await uploadPicture<{ url: string; updatedAt: string }>(
          `/api/clubs/${club.id}/picture`,
          file,
          CLUB_PICTURE_IMAGE,
        );
        primeClubPicture(club.id, saved.updatedAt, saved.url);
        setPicture(saved.url);
        refresh();
        toast.show({ message: "Foto do clube atualizada" });
        return;
      }
      const encoded = await encodeImage(file, MAX_PICTURE_LENGTH, ENCODINGS);
      if (encoded.length > MAX_PICTURE_LENGTH) throw new Error("A imagem ficou grande demais. Escolha outra imagem.");
      await savePicture(encoded);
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
      await savePicture(null);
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
      <ListSection
        title="Imagem do clube"
        footer="Aparece na lista de clubes e no seletor de clubes. Sem foto, o clube usa a arte escolhida abaixo."
      >
        <li className="p-3">
          <span className="relative block overflow-hidden rounded-[calc(var(--r-card)-0.75rem)]">
            <ClubCover club={club} art={chosenArt ?? automatic} picture={shownPicture} className="h-36 w-full" />
            <span aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.7),transparent_60%)]" />
            <span className="font-display absolute inset-x-4 bottom-3 truncate text-title2 text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.5)]">
              {club.name}
            </span>
          </span>
        </li>
        <ListRow
          leading={<ImagePlus className="size-5 text-accent-text" />}
          title={<span className="text-accent-text">{busy ? "Salvando…" : hasPicture ? "Trocar foto" : "Enviar foto"}</span>}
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
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          void upload(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      <ListSection
        title="Escolher arte"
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
                    "group relative overflow-hidden rounded-[calc(var(--r-card)-0.75rem)] text-left outline-offset-2 transition-shadow",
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
    </>
  );
}
