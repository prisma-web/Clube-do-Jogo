"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useCloseRequest } from "@/hooks/use-close-request";
import { cn } from "@/lib/utils";

/**
 * Alerta HIG: título, mensagem curta e até duas ações empilhadas lado a lado. Entra com zoom suave a partir de 1,1
 * e sai com fade. A ação destrutiva fica em vermelho; "Cancelar" é sempre a saída segura (Esc / Voltar).
 */
export function Confirm({
  open,
  onOpenChange,
  title,
  message,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  destructive,
  onConfirm,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<unknown>;
  busy?: boolean;
}) {
  useCloseRequest(open, () => onOpenChange(false));
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ui-scrim fixed inset-0 z-[300] bg-[var(--scrim)]" />
        <DialogPrimitive.Content
          role="alertdialog"
          className="ui-alert fixed left-1/2 top-1/2 z-[301] w-[min(300px,calc(100vw-3rem))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[22px] glass-strong text-center outline-none"
        >
          <div className="px-5 pb-4 pt-5">
            <DialogPrimitive.Title className="text-headline text-label">{title}</DialogPrimitive.Title>
            {message ? (
              <DialogPrimitive.Description className="mt-1 text-footnote text-label-2">{message}</DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
            )}
          </div>
          <div className="grid grid-cols-2 hairline-t">
            <DialogPrimitive.Close className="min-h-11 text-body text-accent-text transition-colors hover:bg-fill-4 active:bg-fill-3">
              {cancelLabel}
            </DialogPrimitive.Close>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await onConfirm();
                onOpenChange(false);
              }}
              className={cn(
                "min-h-11 text-body font-semibold shadow-[inset_0.5px_0_0_var(--separator)] transition-colors hover:bg-fill-4 active:bg-fill-3 disabled:opacity-40",
                destructive ? "text-sys-red" : "text-accent-text",
              )}
            >
              {confirmLabel}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
