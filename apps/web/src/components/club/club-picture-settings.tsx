"use client";

import { apiRoutes, setClubArt, setClubPicture, setClubPictureCrop, type ClubPictureResponse } from "@clube-do-jogo/data";
import { useEffect, useRef, useState } from "react";
import { CLUB_PICTURE_IMAGE, clubPictureLabels, mediaImageDataUrlLength, mediaImageLabels, sameAvatarCrop, type AvatarCrop } from "@clube-do-jogo/domain";
import { Check, Crop, ImagePlus, Images, Trash2 } from "lucide-react";
import { useClub, type Club } from "@/components/club-provider";
import { useAppPick } from "@/components/app-provider";
import { ImageCropEditor } from "@/components/image-crop-editor";
import { encodeImage } from "@/components/notes/note-image";
import { DEFAULT_AVATAR_CROP } from "@/components/ui/avatar";
import { ListRow, ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { automaticClubArt, CLUB_ART_COUNT, isClubArt } from "@/lib/club-art";
import { createDataPort } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { mediaUploadsEnabled, uploadPicture } from "@/lib/media-upload";
import { CLUB_ARTS, ClubArtwork, ClubCover, primeClubPicture, useClubPicture, type ClubPhoto } from "./club-art";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_PICTURE_LENGTH = mediaImageDataUrlLength(CLUB_PICTURE_IMAGE);

const CENTERED = DEFAULT_AVATAR_CROP;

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
  const { isDemo, showError } = useAppPick("isDemo", "showError");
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
    if (isDemo) throw new Error(clubPictureLabels.demo);
    const version = await setClubPicture(createDataPort().database, club.id, next);
    keepPicture(next ? { url: next, crop: null } : null, version);
    return next;
  }

  async function uploadFile(file: File) {
    if (mediaUploadsEnabled() && !isDemo) {
      const stored = await uploadPicture<ClubPictureResponse>(apiRoutes.clubPicture.path(club.id), file, CLUB_PICTURE_IMAGE);
      keepPicture({ url: stored.url, crop: null }, stored.updatedAt);
      return stored.url;
    }
    const encoded = await encodeImage(file, MAX_PICTURE_LENGTH, CLUB_PICTURE_IMAGE.encodings);
    if (encoded.length > MAX_PICTURE_LENGTH) throw new Error(mediaImageLabels.tooBigAfterEncoding);
    await storePicture(encoded);
    return encoded;
  }

  async function storeCrop(url: string, crop: AvatarCrop) {
    if (isDemo) throw new Error(clubPictureLabels.demo);
    keepPicture({ url, crop }, await setClubPictureCrop(createDataPort().database, club.id, crop));
  }

  function frame(next: Framing) {
    setChoosing(false);
    setFraming(next);
    setFramingOpen(true);
  }

  function pick(file: File | undefined) {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      showError(new Error(mediaImageLabels.wrongType));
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
        if (!sameAvatarCrop(crop, CENTERED)) await storeCrop(url, crop);
      } else {
        await storeCrop(url, crop);
      }
      setFramingOpen(false);
      toast.show({ message: clubPictureLabels.updated });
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
      toast.show({ message: clubPictureLabels.removed });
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
    try {
      await setClubArt(createDataPort().database, club.id, next);
    } catch (error) {
      setArt(previous);
      showError(error);
      return;
    }
    refresh();
  }

  return (
    <>
      <ListSection title={clubPictureLabels.section} footer={clubPictureLabels.sectionFooter}>
        <li className="p-3">
          <span className="relative block overflow-hidden rounded-[calc(var(--r-card)-0.75rem)]">
            <ClubCover club={club} art={chosenArt ?? automatic} picture={shownPicture} className="aspect-[9/4] w-full" />
            <ClubNameOverlay name={club.name} />
          </span>
        </li>
        {shownPicture && (
          <ListRow
            leading={<Crop className="size-5 text-accent-text" />}
            title={<span className="text-accent-text">{clubPictureLabels.adjust}</span>}
            onClick={busy ? undefined : () => frame({ url: shownPicture.url, crop: shownPicture.crop ?? CENTERED, file: null })}
          />
        )}
        <ListRow
          leading={<Images className="size-5 text-accent-text" />}
          title={<span className="text-accent-text">{clubPictureLabels.replace}</span>}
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

      <Sheet open={choosing} onOpenChange={setChoosing} title={clubPictureLabels.section}>
        <div className="space-y-6 pt-1">
          <ListSection>
            <ListRow
              leading={<ImagePlus className="size-5 text-accent-text" />}
              title={<span className="text-accent-text">{hasPicture ? clubPictureLabels.uploadAnother : clubPictureLabels.upload}</span>}
              subtitle={clubPictureLabels.types}
              onClick={busy ? undefined : () => input.current?.click()}
            />
            {hasPicture && (
              <ListRow
                leading={<Trash2 className="size-5" />}
                title={clubPictureLabels.remove}
                destructive
                onClick={busy ? undefined : () => void remove()}
              />
            )}
          </ListSection>
          <ListSection
            title={clubPictureLabels.arts}
            footer={
              hasPicture
                ? clubPictureLabels.photoFirst
                : clubPictureLabels.automaticArt(CLUB_ARTS[automatic].name)
            }
          >
            <li className="p-3">
              <div role="radiogroup" aria-label={clubPictureLabels.artGroup} className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 min-[600px]:grid-cols-4">
                {[null, ...Array.from({ length: CLUB_ART_COUNT }, (_, index) => index)].map((option) => {
                  const selected = option === chosenArt;
                  const name = option === null ? clubPictureLabels.automatic : CLUB_ARTS[option].name;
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
        name={clubPictureLabels.photoOf(club.name)}
        crop={framing?.crop ?? CENTERED}
        centered={CENTERED}
        open={framingOpen}
        saving={busy}
        title={clubPictureLabels.adjust}
        saveLabel={clubPictureLabels.save}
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
