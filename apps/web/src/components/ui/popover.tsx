"use client";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { useDismissableOpen } from "@/components/ui/menu";
import { cn } from "@/lib/utils";

/**
 * Popover ancorado (Radix): o seletor (`Select`) e o calendário (`DatePicker`) abrem nele, no celular e no desktop,
 * como os pop-up buttons e o date picker compacto do iOS. Fecha com toque fora, Esc e o Voltar do celular.
 */
export function Popover(props: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root {...props} {...useDismissableOpen(props)} />;
}
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

/**
 * Conteúdo de vidro, acima de sheets e diálogos; cresce a partir do controle que o abriu. Nunca sai da tela: vira de
 * lado e anda para dentro (12 px da borda); sem espaço para a altura inteira, para no disponível e rola por dentro.
 */
export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        className={cn(
          "ui-pop glass-strong z-[220] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto overscroll-contain rounded-[calc(var(--r-control)+4px)] text-label outline-none",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
