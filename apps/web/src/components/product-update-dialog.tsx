'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import * as Dialog from '@radix-ui/react-dialog';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, X } from 'lucide-react';
import {
  MINOR_CHANGES_TITLE,
  moreProductUpdatesLabel,
  productUpdateStorageKey,
  productUpdateSlides,
  productUpdateTitle,
  shouldShowProductUpdate,
  type ProductUpdateDigest,
  type ProductUpdateImage,
} from '@/lib/product-updates';
import { markProductUpdateSeen } from '@/lib/product-update-release';
import { cn } from '@/lib/utils';
import { Button, IconButton } from './ui/button';
import { SheetHandle } from './ui/sheet';
import { useSheetMotion } from './ui/sheet-motion';

function alreadySeen(storageKey: string) {
  try {
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
}

const AUTO_OPEN_PRODUCT_UPDATE = process.env.NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE !== 'false';
const PRODUCT_UPDATE_EVENT = 'clube-do-jogo:open-product-update';

export function openProductUpdate() {
  window.dispatchEvent(new Event(PRODUCT_UPDATE_EVENT));
}

export function ProductUpdateDialog({ digest }: { digest: ProductUpdateDigest }) {
  const [open, setOpen] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const lastPage = digest.pages.length - 1;
  const page = digest.pages[Math.min(pageIndex, lastPage)];
  const slides = productUpdateSlides(page);
  const title = productUpdateTitle(page);
  const { version, step, minor } = slides[Math.min(stepIndex, slides.length - 1)];
  const finalStep = stepIndex >= slides.length - 1;
  const more = finalStep ? moreProductUpdatesLabel(digest.pages.slice(pageIndex + 1)) : null;
  const firstPageSlides = productUpdateSlides(digest.pages[0]).length;
  const withImages = slides.some(slide => slide.step?.image);

  const showUpdate = useCallback(() => {
    setPageIndex(0);
    setStepIndex(0);
    setOpen(true);
  }, []);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const requestedUpdate = searchParams.get('novidades');
    if (requestedUpdate === digest.id || requestedUpdate === 'atual') {
      const requestedStep = Number(searchParams.get('passo'));
      const initialStep = Number.isInteger(requestedStep) && requestedStep > 0
        ? Math.min(firstPageSlides - 1, requestedStep - 1)
        : 0;
      queueMicrotask(() => {
        setPageIndex(0);
        setStepIndex(initialStep);
        setOpen(true);
      });
    } else if (shouldShowProductUpdate({
      loading: false,
      seen: !digest.pending || alreadySeen(productUpdateStorageKey(digest.id)),
      reopenSignal: 0,
      closedSignal: -1,
      autoOpenEnabled: AUTO_OPEN_PRODUCT_UPDATE,
    })) {
      queueMicrotask(showUpdate);
    }
    window.addEventListener(PRODUCT_UPDATE_EVENT, showUpdate);
    return () => window.removeEventListener(PRODUCT_UPDATE_EVENT, showUpdate);
  }, [showUpdate, digest.id, digest.pending, firstPageSlides]);

  useEffect(() => {
    if (!open) return;
    page.flatMap(release => release.steps).forEach(item => {
      const snapshot = document.createElement('img');
      if (item.image) snapshot.src = item.image.src;
    });
  }, [open, page]);

  const changeOpen = useCallback((next: boolean) => {
    if (!next) markProductUpdateSeen(digest);
    setOpen(next);
  }, [digest]);

  function showMore() {
    setPageIndex(index => Math.min(lastPage, index + 1));
    setStepIndex(0);
  }

  const close = useCallback(() => changeOpen(false), [changeOpen]);
  const { forceMount, sheetRef, scrimRef, moves } = useSheetMotion(open, close);
  useBackDismiss(open, close);

  function finishUpdate() {
    changeOpen(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal forceMount={forceMount}>
        <Dialog.Overlay ref={scrimRef} data-moves={moves} className="ui-scrim fixed inset-0 z-[380] bg-[var(--scrim)]" />
        <Dialog.Content ref={sheetRef} data-moves={moves} className={`ui-sheet fixed inset-x-0 bottom-0 z-[381] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-sheet bg-bg text-label shadow-[var(--glass-shadow-lg)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(92dvh,820px)] ${withImages ? 'sm:w-[min(56rem,calc(100vw-2rem))]' : 'sm:w-[min(36rem,calc(100vw-2rem))]'} sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet`}>
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <Dialog.Description className="sr-only">Conheça as novidades desta versão do Clube do Jogo.</Dialog.Description>

          <SheetHandle />
          <header className="flex min-h-14 shrink-0 items-center gap-3 px-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-headline text-label">{title}</strong>
              <span className="block text-footnote text-label-2">Novidades da {version}</span>
            </div>
            <Dialog.Close asChild>
              <IconButton label="Fechar novidades" size="sm">
                <X />
              </IconButton>
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${pageIndex}-${stepIndex}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className={cn('grid min-h-full', step?.image && 'lg:grid-cols-[1.12fr_.88fr]')}
              >
                {step?.image && (
                  <div className="min-h-[240px] px-4 pb-1 pt-1 sm:min-h-[310px] sm:px-6 lg:min-h-[480px] lg:pb-4">
                    <UpdateSnapshot image={step.image} />
                  </div>
                )}
                {minor && (
                  <div className="space-y-4 px-5 pb-6 pt-2 sm:px-8 sm:pt-4">
                    <h2 className="text-headline text-label">{MINOR_CHANGES_TITLE}</h2>
                    {minor.map(release => (
                      <section key={release.version}>
                        {minor.length > 1 && <h3 className="mb-1 text-footnote text-label-2">{release.version}</h3>}
                        <ul className="list-disc space-y-1.5 pl-5 text-subhead text-label-2">
                          {release.changes.map(change => <li key={change}>{change}</li>)}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
                {step && <div className={cn('flex flex-col px-5 pb-6 sm:px-8', step.image ? 'justify-center pt-4 lg:py-10' : 'min-h-[24rem] pt-2 sm:pt-4')}>
                  <span className="text-footnote font-medium text-accent-text">{step.eyebrow}</span>
                  <h2 className="font-display mt-1.5 text-balance text-title1 text-label">{step.title}</h2>
                  <p className="mt-3 text-body text-label-2">{step.body}</p>
                  {step.highlights && (
                    <ul className="mt-4 space-y-2">
                      {step.highlights.map(highlight => (
                        <li key={highlight} className="flex items-start gap-2.5 text-subhead text-label">
                          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-text" />
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>}
              </motion.div>
            </AnimatePresence>
          </div>

          <footer className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 hairline-t sm:px-6">
            <div className="mb-3 flex justify-center gap-1.5" role="group" aria-label={`Passo ${stepIndex + 1} de ${slides.length}`}>
              {slides.map((slide, index) => (
                <button
                  key={`${pageIndex}-${index}`}
                  type="button"
                  onClick={() => setStepIndex(index)}
                  aria-label={`Ir para o passo ${index + 1}: ${slide.version}, ${slide.label}`}
                  aria-current={index === stepIndex ? 'step' : undefined}
                  className={cn('hit h-2 rounded-full transition-[width,background-color] duration-200', index === stepIndex ? 'w-5 bg-accent' : 'w-2 bg-fill')}
                />
              ))}
            </div>
            {more && (
              <Button variant="plain" className="mb-2 w-full" onClick={showMore}>
                {more}
              </Button>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Button variant="gray" disabled={stepIndex === 0} onClick={() => setStepIndex(index => Math.max(0, index - 1))}>
                Anterior
              </Button>
              {finalStep ? (
                <Button onClick={finishUpdate}>Começar</Button>
              ) : (
                <Button onClick={() => setStepIndex(index => Math.min(slides.length - 1, index + 1))}>Próximo</Button>
              )}
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function UpdateSnapshot({ image }: { image: ProductUpdateImage }) {
  return (
    <figure className="relative isolate h-full min-h-[216px] overflow-hidden rounded-card bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)] sm:min-h-[270px] lg:min-h-full">
      <Image
        src={image.src}
        alt={image.alt}
        fill
        unoptimized
        sizes="(min-width: 1024px) 460px, calc(100vw - 3.5rem)"
        className="object-cover"
        style={{ objectPosition: image.position || 'center' }}
      />
    </figure>
  );
}
