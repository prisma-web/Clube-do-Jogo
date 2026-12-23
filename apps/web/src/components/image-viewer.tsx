'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import Lightbox, { type ControllerRef } from 'yet-another-react-lightbox';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { CatalogImage } from '@/components/catalog-image';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';

type Props = {
  title: string;
  images: string[];
  thumbnails?: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  captions?: ReadonlyArray<string | null | undefined>;
  onCaption?: (index: number) => void;
  action?: { label: string; icon: React.ReactNode; onSelect: (index: number) => void };
  onClosed?: () => void;
};

const LABELS = {
  Close: 'Fechar galeria',
  Previous: 'Imagem anterior',
  Next: 'Próxima imagem',
  'Zoom in': 'Ampliar',
  'Zoom out': 'Reduzir',
  Carousel: 'carrossel',
  Slide: 'imagem',
  'Photo gallery': 'Imagens',
  '{index} of {total}': '{index} de {total}',
};

export function ImageViewer({ title, images, thumbnails = images, open, onOpenChange, activeIndex, onActiveIndexChange, captions, onCaption, action, onClosed }: Props) {
  const [shown, setShown] = useState(open);
  const [wasOpen, setWasOpen] = useState(open);
  const [index, setIndex] = useState(activeIndex);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setShown(true);
      setIndex(activeIndex);
      setOpener(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    }
  }
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const controller = useRef<ControllerRef>(null);
  const leaving = useRef(false);
  const latest = useRef({ open, onOpenChange, onClosed });
  useEffect(() => {
    latest.current = { open, onOpenChange, onClosed };
  });

  const requestClose = useCallback(() => {
    if (controller.current) controller.current.close();
    else setShown(false);
  }, []);
  useEffect(() => {
    if (open) leaving.current = false;
    else if (shown && !leaving.current) requestClose();
  }, [open, shown, requestClose]);
  useBackDismiss(open && shown, requestClose);

  const [seenIndex, setSeenIndex] = useState(activeIndex);
  if (activeIndex !== seenIndex) {
    setSeenIndex(activeIndex);
    setIndex(activeIndex);
  }
  const current = Math.max(0, Math.min(images.length - 1, index));

  if (!shown || !images.length) return null;
  const caption = captions?.[current] || null;
  const description = images.length > 1
    ? 'Deslize para os lados ou use as setas para trocar de imagem. Toque duas vezes, faça pinça ou use a roda do mouse para ampliar. Arraste para baixo ou toque fora da imagem para fechar.'
    : 'Toque duas vezes, faça pinça ou use a roda do mouse para ampliar. Arraste para baixo ou toque fora da imagem para fechar.';

  return (
    <Dialog.Root open onOpenChange={next => { if (!next) requestClose(); }}>
      <Dialog.Portal>
        <Dialog.Content
          data-image-viewer=""
          aria-describedby="image-viewer-description"
          onOpenAutoFocus={event => event.preventDefault()}
          onEscapeKeyDown={event => event.preventDefault()}
          onCloseAutoFocus={event => {
            event.preventDefault();
            if (document.activeElement === document.body && opener?.isConnected) opener.focus();
          }}
          className="fixed inset-0 z-[210] select-none text-white outline-none"
        >
          <Dialog.Title className="sr-only">Galeria de {title}</Dialog.Title>
          <Dialog.Description id="image-viewer-description" className="sr-only">{description}</Dialog.Description>
          <div ref={setRoot} />
          {root && (
            <Lightbox
              open
              index={current}
              slides={images.map((src, i) => ({ src, alt: `Imagem ${i + 1} de ${images.length}: ${title}` }))}
              plugins={[Zoom]}
              labels={LABELS}
              portal={{ root, container: { role: undefined, 'aria-modal': undefined, 'aria-label': undefined } }}
              noScroll={{ disabled: true }}
              animation={prefersReducedMotion() ? { fade: 0, swipe: 0, navigation: 0, zoom: 0 } : undefined}
              carousel={{ finite: true, preload: 2, padding: window.matchMedia('(min-width: 640px)').matches ? 72 : 0, spacing: 24, imageFit: 'contain' }}
              controller={{ ref: controller, closeOnPullDown: true, closeOnBackdropClick: true }}
              zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true, doubleClickMaxStops: 1, zoomInMultiplier: 2.5 }}
              className="media-viewer"
              on={{
                view: ({ index: next }) => {
                  setIndex(next);
                  if (next !== seenIndex) onActiveIndexChange(next);
                },
                exiting: () => {
                  if (leaving.current) return;
                  leaving.current = true;
                  if (latest.current.open) latest.current.onOpenChange(false);
                },
              }}
              close={() => {
                setShown(false);
                latest.current.onClosed?.();
              }}
              render={{
                iconClose: () => <X className="size-5" />,
                iconPrev: () => <ChevronLeft className="size-6" />,
                iconNext: () => <ChevronRight className="size-6" />,
                iconZoomIn: () => <ZoomIn className="size-5" />,
                iconZoomOut: () => <ZoomOut className="size-5" />,
                controls: () => (
                  <>
                    {images.length > 1 && (
                      <p aria-live="polite" aria-atomic className="media-control pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] rounded-full px-3 py-1.5 text-footnote font-medium tabular-nums">
                        {`${current + 1} / ${images.length}`}
                      </p>
                    )}
                    {(caption || action || images.length > 1) && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                        {(caption || action) && (
                          <div className="flex max-w-full items-center gap-2">
                            {caption && (onCaption ? (
                              <button type="button" onClick={() => onCaption(current)} className="media-control pointer-events-auto min-h-11 min-w-0 truncate rounded-full px-4 text-footnote font-medium transition-transform press:scale-95">
                                {caption}
                              </button>
                            ) : (
                              <p className="media-control min-w-0 truncate rounded-full px-4 py-2.5 text-footnote font-medium">{caption}</p>
                            ))}
                            {action && (
                              <button type="button" onClick={() => action.onSelect(current)} className="media-control pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-footnote font-semibold transition-transform press:scale-95 [&_svg]:size-4">
                                {action.icon}
                                {action.label}
                              </button>
                            )}
                          </div>
                        )}
                        {images.length > 1 && (
                          <div className="hidden max-w-full sm:flex">
                            <div className="no-scrollbar pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto rounded-[12px] p-1">
                              {thumbnails.map((url, i) => (
                                <button
                                  key={`${url}-${i}`}
                                  type="button"
                                  onClick={() => setIndex(i)}
                                  aria-label={`Ver imagem ${i + 1}`}
                                  aria-current={i === current || undefined}
                                  className={cn('h-12 w-16 shrink-0 overflow-hidden rounded-[8px] transition-opacity', i === current ? 'media-thumb-active' : 'opacity-50 hover:opacity-100')}
                                >
                                  <CatalogImage src={url} sizes="64px" alt="" loading="lazy" className="size-full object-cover" />
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ),
              }}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
