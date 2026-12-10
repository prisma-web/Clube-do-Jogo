'use client';

import { useState } from 'react';
import { useAppRouter } from '@/hooks/use-app-router';
import { Check, NotebookPen, UserRound } from 'lucide-react';
import { useUrlDialog } from '@/hooks/use-url-state';
import { useApp } from './app-provider';
import { ImageViewer } from './image-viewer';
import { DEFAULT_AVATAR_SELECTION_CROP } from '@clube-do-jogo/domain';
import { AvatarCropEditor } from './avatar-crop-editor';
import { normalizeAvatarCrop } from './ui/avatar';
import { HorizontalScroller } from './ui/horizontal-scroller';
import { startNoteWith } from './notes/note-start';

export { ImageViewer as ImageGalleryDialog };

export const AVATAR_UNAVAILABLE_MESSAGE = 'Não é possível usar esta imagem como avatar aqui.';

export function avatarUrlFor(url: string): string | null {
  let absolute = url.trim();
  if (absolute.startsWith('/') && !absolute.startsWith('//')) {
    if (typeof window === 'undefined' || window.location.protocol !== 'https:') return null;
    absolute = new URL(absolute, window.location.origin).toString();
  }
  return /^(https:)?\/\/\S+$/.test(absolute) && absolute.length <= 2048 ? absolute : null;
}

export function GameGallery({ gameId, title, images }: { gameId: string; title: string; images: string[] }) {
  const gallery = useUrlDialog('gallery', { source: 'game-media' });
  const router = useAppRouter();
  const { user, profile, updateProfile, notify } = useApp();
  const writeAbout = (index: number) => {
    const imageUrl = images[index];
    if (!imageUrl) return;
    startNoteWith(gameId, { imageUrl, scene: index + 1 });
    router.replace(`/jogos/${gameId}/anotacoes`);
  };
  const [avatarTarget, setAvatarTarget] = useState<string | null>(null);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);
  const requestedIndex = Number(gallery.getParam('image') || 0);
  const activeIndex = Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < images.length ? requestedIndex : 0;

  const show = (index: number) => {
    gallery.show({ image: index });
  };
  if (!images.length) return null;

  const isCurrentAvatar = (url: string) => Boolean(profile?.avatar_url) && profile?.avatar_url === avatarUrlFor(url);
  const cropFor = (url: string) => isCurrentAvatar(url) ? normalizeAvatarCrop(profile!.avatar_crop) : DEFAULT_AVATAR_SELECTION_CROP;
  const chooseAvatarTarget = (url: string) => {
    if (avatarUrlFor(url)) setAvatarTarget(url);
    else notify(AVATAR_UNAVAILABLE_MESSAGE);
  };
  const saveAvatar = async (crop: ReturnType<typeof normalizeAvatarCrop>) => {
    if (!avatarTarget || updatingAvatar) return;
    const avatarUrl = avatarUrlFor(avatarTarget);
    if (!avatarUrl) {
      setAvatarTarget(null);
      notify(AVATAR_UNAVAILABLE_MESSAGE);
      return;
    }
    setUpdatingAvatar(true);
    const saved = await updateProfile({ avatar_url: avatarUrl, avatar_crop: normalizeAvatarCrop(crop) });
    setUpdatingAvatar(false);
    if (saved) {
      setAvatarTarget(null);
      notify('Imagem da galeria definida como avatar.');
    }
  };

  return (
    <>
      <HorizontalScroller
        label={`Galeria de imagens de ${title}`}
        previousLabel="Imagens anteriores"
        nextLabel="Próximas imagens"
        className="[--hs-arrow-inset:1.5rem] sm:[--hs-arrow-inset:2.5rem]"
        scrollerClassName="snap-x snap-mandatory gap-3 px-4 pb-2 motion-safe:scroll-smooth [scroll-padding-inline:1rem] sm:px-8 sm:[scroll-padding-inline:2rem] min-[900px]:px-10 min-[900px]:[scroll-padding-inline:2.5rem] min-[1400px]:px-14"
      >
        {images.map((url, index) => {
          const selected = isCurrentAvatar(url);
          return <div key={`${url}-${index}`} className={`group relative max-w-3xl shrink-0 snap-start overflow-hidden rounded-card bg-fill-3 ${images.length === 1 ? 'aspect-video w-[calc(100%-2rem)] sm:w-[calc(100%-4rem)]' : 'aspect-[16/10] w-[84%] sm:w-[56%]'}`}>
            <button type="button" onClick={() => show(index)} aria-label={`Abrir imagem ${index + 1} da galeria`} className="absolute inset-0 cursor-zoom-in rounded-[inherit] focus-visible:outline-offset-[-3px]">
            <img src={url} alt={`Cena ${index + 1} de ${title}`} loading="lazy" decoding="async" className="size-full object-cover" />
            </button>
            {user && <button type="button" disabled={updatingAvatar} onClick={() => chooseAvatarTarget(url)} aria-label={selected ? 'Ajustar enquadramento do avatar atual' : 'Usar imagem como avatar'} title={selected ? 'Ajustar enquadramento' : 'Usar como avatar'} className={`hit absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full transition-transform press:scale-90 disabled:opacity-70 ${selected ? 'bg-accent text-accent-fg' : 'glass text-label'}`}>
              {selected ? <Check className="size-4" /> : <UserRound className="size-4" />}
            </button>}
          </div>;
        })}
      </HorizontalScroller>

      <ImageViewer title={title} images={images} open={gallery.open} onOpenChange={open => { if (!open) gallery.close(); }} activeIndex={activeIndex} onActiveIndexChange={index => gallery.setParam('image', index)} action={user ? { label: 'Escrever sobre isto', icon: <NotebookPen />, onSelect: writeAbout } : undefined} />
      <AvatarCropEditor key={avatarTarget || 'empty'} imageUrl={avatarTarget} name={`Imagem de ${title}`} crop={avatarTarget ? cropFor(avatarTarget) : DEFAULT_AVATAR_SELECTION_CROP} open={Boolean(avatarTarget)} saving={updatingAvatar} onOpenChange={open => { if (!open && !updatingAvatar) setAvatarTarget(null); }} onSave={crop => { void saveAvatar(crop); }} />
    </>
  );
}
