'use client';

import { useState } from 'react';
import { useNav } from '@/hooks/use-nav-target';
import { Check, NotebookPen, UserRound } from 'lucide-react';
import { useUrlDialog } from '@/hooks/use-url-state';
import { useAppPick } from './app-provider';
import { CatalogImage } from './catalog-image';
import { ImageViewer } from './image-viewer';
import { DEFAULT_AVATAR_SELECTION_CROP, imageAvatarLabels, imageAvatarUrl, notesHref, PHONE_SHOT_SIZES, sameAvatarUrl } from '@clube-do-jogo/domain';
import { AvatarCropEditor } from './avatar-crop-editor';
import { normalizeAvatarCrop } from './ui/avatar';
import { HorizontalScroller } from './ui/horizontal-scroller';
import { startNoteWith } from './notes/note-start';

export { ImageViewer as ImageGalleryDialog };

export function avatarUrlFor(url: string): string | null {
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? window.location.origin : null;
  return imageAvatarUrl(url, secure);
}

export function useGameGallery({ gameId, slug, title, images }: { gameId: string; slug?: string | null; title: string; images: string[] }) {
  const gallery = useUrlDialog('gallery', { source: 'game-media' });
  const nav = useNav();
  const { user, profile, updateProfile, notify } = useAppPick("user", "profile", "updateProfile", "notify");
  const writeAbout = (index: number) => {
    const imageUrl = images[index];
    if (!imageUrl) return;
    startNoteWith(gameId, { imageUrl, scene: index + 1 });
    nav.replace(notesHref({ id: gameId, slug }));
  };
  const [avatarTarget, setAvatarTarget] = useState<string | null>(null);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const requestedIndex = Number(gallery.getParam('image') || 0);
  const activeIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < images.length ? requestedIndex : 0;

  const show = (index: number) => {
    gallery.show({ image: index });
  };
  const isCurrentAvatar = (url: string) => sameAvatarUrl(profile?.avatar_url, avatarUrlFor(url));
  const cropFor = (url: string) => isCurrentAvatar(url) ? normalizeAvatarCrop(profile!.avatar_crop) : DEFAULT_AVATAR_SELECTION_CROP;
  const chooseAvatarTarget = (url: string) => {
    if (avatarUrlFor(url)) setAvatarTarget(url);
    else notify(imageAvatarLabels.unavailable);
  };
  const saveAvatar = async (crop: ReturnType<typeof normalizeAvatarCrop>) => {
    if (!avatarTarget || updatingAvatar) return;
    const avatarUrl = avatarUrlFor(avatarTarget);
    if (!avatarUrl) {
      setAvatarTarget(null);
      notify(imageAvatarLabels.unavailable);
      return;
    }
    setUpdatingAvatar(true);
    const saved = await updateProfile({ avatar_url: avatarUrl, avatar_crop: normalizeAvatarCrop(crop) });
    setUpdatingAvatar(false);
    if (saved) {
      setAvatarTarget(null);
      notify(imageAvatarLabels.galleryDone);
    }
  };

  const avatarButton = (url: string) => {
    if (!user) return null;
    const selected = isCurrentAvatar(url);
    return <button type="button" disabled={updatingAvatar} onClick={() => chooseAvatarTarget(url)} aria-label={selected ? imageAvatarLabels.adjust : imageAvatarLabels.use} title={selected ? imageAvatarLabels.adjustShort : imageAvatarLabels.useShort} className={`hit absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full transition-[transform,opacity] press:scale-90 disabled:opacity-70 ${selected ? 'bg-accent text-accent-fg' : 'game-avatar-pick glass text-label'}`}>
      {selected ? <Check className="size-4" /> : <UserRound className="size-4" />}
    </button>;
  };
  const dialogs = (
    <>
      <ImageViewer title={title} images={images} open={gallery.open} onOpenChange={open => { if (!open) gallery.close(); }} activeIndex={activeIndex} onActiveIndexChange={index => gallery.setParam('image', index)} action={user ? { label: 'Escrever sobre isto', icon: <NotebookPen />, onSelect: writeAbout } : undefined} />
      <AvatarCropEditor key={avatarTarget || 'empty'} imageUrl={avatarTarget} name={imageAvatarLabels.imageOf(title)} crop={avatarTarget ? cropFor(avatarTarget) : DEFAULT_AVATAR_SELECTION_CROP} open={Boolean(avatarTarget)} saving={updatingAvatar} onOpenChange={open => { if (!open && !updatingAvatar) setAvatarTarget(null); }} onSave={crop => { void saveAvatar(crop); }} />
    </>
  );
  return { show, avatarButton, dialogs };
}

const PHONE_GALLERY_SIZES = `${PHONE_SHOT_SIZES}, (min-width: 640px) 56vw, 84vw`;

export function GalleryImageButton({ index, title, url, sizes, onShow }: { index: number; title: string; url: string; sizes?: string; onShow: (index: number) => void }) {
  return (
    <button type="button" onClick={() => onShow(index)} aria-label={`Abrir imagem ${index + 1} da galeria`} className="absolute inset-0 cursor-zoom-in rounded-[inherit] focus-visible:outline-offset-[-3px]">
      <CatalogImage src={url} sizes={sizes ?? PHONE_GALLERY_SIZES} exactSizes={!sizes} alt={`Cena ${index + 1} de ${title}`} loading="lazy" decoding="async" className="size-full object-cover" />
    </button>
  );
}

export function GameGallery({ gameId, slug, title, images }: { gameId: string; slug?: string | null; title: string; images: string[] }) {
  const { show, avatarButton, dialogs } = useGameGallery({ gameId, slug, title, images });
  if (!images.length) return null;
  return (
    <>
      <HorizontalScroller
        label={`Galeria de imagens de ${title}`}
        previousLabel="Imagens anteriores"
        nextLabel="Próximas imagens"
        className="[--hs-arrow-inset:1.5rem] sm:[--hs-arrow-inset:2.5rem]"
        scrollerClassName="snap-x snap-mandatory gap-3 px-4 pb-2 motion-safe:scroll-smooth [scroll-padding-inline:1rem] sm:px-8 sm:[scroll-padding-inline:2rem]"
      >
        {images.map((url, index) => (
          <div key={`${url}-${index}`} className={`group relative max-w-3xl shrink-0 snap-start overflow-hidden rounded-card bg-fill-3 ${images.length === 1 ? 'aspect-video w-[calc(100%-2rem)] sm:w-[calc(100%-4rem)]' : 'aspect-[16/10] w-[84%] sm:w-[56%]'}`}>
            <GalleryImageButton index={index} title={title} url={url} onShow={show} />
            {avatarButton(url)}
          </div>
        ))}
      </HorizontalScroller>
      {dialogs}
    </>
  );
}
