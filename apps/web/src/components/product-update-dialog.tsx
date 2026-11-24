'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import * as Dialog from '@radix-ui/react-dialog';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Compass, Gamepad2, Library, Sparkles, Trophy, X } from 'lucide-react';
import {
  currentProductUpdate,
  PRODUCT_UPDATE_EVENT,
  productUpdateStorageKey,
  type ProductUpdate,
  type ProductUpdateArtwork,
  type ProductUpdateImage,
} from '@/lib/product-updates';
import { cn } from '@/lib/utils';
import { Button, IconButton } from './ui/button';

function rememberSeen(storageKey: string) {
  try {
    window.localStorage.setItem(storageKey, 'true');
  } catch {
    // Private mode / blocked storage: the dialog may show again next time.
  }
}

function alreadySeen(storageKey: string) {
  try {
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
}

const AUTO_OPEN_PRODUCT_UPDATE = process.env.NEXT_PUBLIC_AUTO_OPEN_PRODUCT_UPDATE !== 'false';

export function openCurrentProductUpdate() {
  window.dispatchEvent(new CustomEvent(PRODUCT_UPDATE_EVENT, { detail: currentProductUpdate.id }));
}

export function ProductUpdateDialog({ update = currentProductUpdate }: { update?: ProductUpdate }) {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const storageKey = productUpdateStorageKey(update.id);
  const step = update.steps[stepIndex];
  const finalStep = stepIndex === update.steps.length - 1;

  const showUpdate = useCallback(() => {
    setStepIndex(0);
    setOpen(true);
  }, []);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const requestedUpdate = searchParams.get('novidades');
    if (requestedUpdate === update.id || requestedUpdate === 'atual') {
      const requestedStep = Number(searchParams.get('passo'));
      const initialStep = Number.isInteger(requestedStep) && requestedStep > 0
        ? Math.min(update.steps.length - 1, requestedStep - 1)
        : 0;
      queueMicrotask(() => {
        setStepIndex(initialStep);
        setOpen(true);
      });
    } else if (AUTO_OPEN_PRODUCT_UPDATE && !alreadySeen(storageKey)) {
      queueMicrotask(showUpdate);
    }
    const handleOpen = (event: Event) => {
      const requestedId = (event as CustomEvent<string>).detail;
      if (!requestedId || requestedId === update.id) showUpdate();
    };
    window.addEventListener(PRODUCT_UPDATE_EVENT, handleOpen);
    return () => window.removeEventListener(PRODUCT_UPDATE_EVENT, handleOpen);
  }, [showUpdate, storageKey, update.id, update.steps.length]);

  useEffect(() => {
    if (!open) return;
    update.steps.forEach(item => {
      const snapshot = document.createElement('img');
      if (item.image) snapshot.src = item.image.src;
    });
  }, [open, update.steps]);

  // Closing the dialog in any way (X, Esc, overlay, last step) counts as seen; Settings ›
  // "Ver novamente" still reopens it through the event.
  const changeOpen = useCallback((next: boolean) => {
    if (!next) rememberSeen(storageKey);
    setOpen(next);
  }, [storageKey]);

  useBackDismiss(open, () => changeOpen(false));

  function finishUpdate() {
    changeOpen(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="ui-scrim fixed inset-0 z-[380] bg-[var(--scrim)]" />
        <Dialog.Content className="ui-sheet fixed inset-x-0 bottom-0 z-[381] flex max-h-[92dvh] flex-col overflow-hidden rounded-t-sheet bg-bg text-label shadow-[var(--glass-)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(92dvh,820px)] sm:w-[min(56rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet">
          <Dialog.Title className="sr-only">{update.title}</Dialog.Title>
          <Dialog.Description className="sr-only">Conheça as novidades desta versão do Clube do Jogo.</Dialog.Description>

          <div aria-hidden className="mx-auto mt-2 h-1.5 w-9 shrink-0 rounded-full bg-fill sm:hidden" />
          <header className="flex min-h-14 shrink-0 items-center gap-3 px-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-headline text-label">{update.title}</strong>
              <span className="block text-footnote text-label-2">Novidades da {update.version}</span>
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
                key={stepIndex}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="grid min-h-full lg:grid-cols-[1.12fr_.88fr]"
              >
                <div className="min-h-[240px] px-4 pb-1 pt-1 sm:min-h-[310px] sm:px-6 lg:min-h-[480px] lg:pb-4">
                  {step.image ? <UpdateSnapshot image={step.image} /> : <UpdateArtwork artwork={step.artwork || 'overview'} />}
                </div>
                <div className="flex flex-col justify-center px-5 pb-6 pt-4 sm:px-8 lg:px-8 lg:py-10">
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
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <footer className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 hairline-t sm:px-6">
            <div className="mb-3 flex justify-center gap-1.5" role="group" aria-label={`Passo ${stepIndex + 1} de ${update.steps.length}`}>
              {update.steps.map((item, index) => (
                <button
                  key={`${item.eyebrow}-${index}`}
                  type="button"
                  onClick={() => setStepIndex(index)}
                  aria-label={`Ir para o passo ${index + 1}: ${item.eyebrow}`}
                  aria-current={index === stepIndex ? 'step' : undefined}
                  className={cn('hit h-2 rounded-full transition-[width,background-color] duration-200', index === stepIndex ? 'w-5 bg-accent' : 'w-2 bg-fill')}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="gray" disabled={stepIndex === 0} onClick={() => setStepIndex(index => Math.max(0, index - 1))}>
                Anterior
              </Button>
              {finalStep ? (
                <Button onClick={finishUpdate}>Começar</Button>
              ) : (
                <Button onClick={() => setStepIndex(index => Math.min(update.steps.length - 1, index + 1))}>Próximo</Button>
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

/** Ilustração de reserva (passos sem captura): as seções do app em azulejos, só com tokens do tema. */
function UpdateArtwork({ artwork }: { artwork: ProductUpdateArtwork }) {
  const tiles =
    artwork === 'performance'
      ? [
          { label: 'Ranking', Icon: Trophy },
          { label: 'Explorar', Icon: Compass },
          { label: 'Biblioteca', Icon: Library },
        ]
      : [
          { label: 'Clube', Icon: Gamepad2 },
          { label: 'Explorar', Icon: Compass },
          { label: 'Novidades', Icon: Sparkles },
        ];
  return (
    <div className="flex h-full min-h-[216px] items-center justify-center rounded-card bg-[linear-gradient(145deg,var(--accent-soft),transparent_70%)] p-6 shadow-[inset_0_0_0_0.5px_var(--separator)] sm:min-h-[270px] lg:min-h-full">
      <ul className="w-full max-w-xs space-y-3">
        {tiles.map(({ label, Icon }) => (
          <li key={label} className="card flex items-center gap-3 p-3">
            <span className="grid size-10 place-items-center rounded-full bg-accent-soft text-accent-text">
              <Icon aria-hidden className="size-5" />
            </span>
            <span className="text-headline text-label">{label}</span>
            <CheckCircle2 aria-hidden className="ml-auto size-5 text-accent-text" />
          </li>
        ))}
      </ul>
    </div>
  );
}
