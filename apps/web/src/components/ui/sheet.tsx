"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useBackDismiss } from "@/hooks/use-back-dismiss";
import { cn } from "@/lib/utils";
import { IconButton } from "./button";

/**
 * Sheet: bottom sheet no celular, diálogo centralizado no desktop (≥ 640 px). Radix Dialog por baixo: foco preso,
 * Esc fecha; o Voltar do Android também (CloseWatcher). Entra com mola suave e sai mais rápido.
 * O conteúdo é opaco (fundo agrupado), nunca vidro: formulários não deixam ver o que está atrás.
 * Com o teclado na tela, a sheet termina logo acima dele e encolhe (no Android a própria viewport encolhe e o `92dvh`
 * acompanha; no iOS ela sobe por `--keyboard-inset` e cabe em `--visible-height`, hooks/use-keyboard-inset.ts). A ação
 * principal fica no cabeçalho (`trailing`), sempre à vista; o campo focado volta à vista dentro da área que rola.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  hideTitle,
  trailing,
  children,
  className,
  trigger,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Título só para leitores de tela (quando o conteúdo já tem um cabeçalho próprio). */
  hideTitle?: boolean;
  /** Ação no canto direito do cabeçalho (ex.: "Salvar"); o botão de fechar fica à esquerda dela. */
  trailing?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  trigger?: React.ReactNode;
}) {
  useBackDismiss(open, () => onOpenChange(false));
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger>}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ui-scrim fixed inset-0 z-[200] bg-[var(--scrim)]" />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "ui-sheet fixed inset-x-0 bottom-[var(--keyboard-inset,0px)] z-[201] flex max-h-[min(92dvh,calc(var(--visible-height,100dvh)-0.5rem))] flex-col overflow-hidden rounded-t-sheet bg-bg text-label shadow-[var(--glass-shadow-lg)] outline-none",
            "pb-[env(safe-area-inset-bottom)]",
            "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(86dvh,760px)] sm:w-[min(560px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:pb-0",
            className,
          )}
        >
          <div aria-hidden className="mx-auto mt-2 h-1.5 w-9 shrink-0 rounded-full bg-fill sm:hidden" />
          <header className={cn("flex min-h-14 shrink-0 items-center gap-3 px-4", hideTitle && "sr-only")}>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-headline text-label">{title}</DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="truncate text-footnote text-label-2">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            {trailing}
            <DialogPrimitive.Close asChild>
              <IconButton label="Fechar" size="sm">
                <X />
              </IconButton>
            </DialogPrimitive.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
