"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface ToastOptions {
  message: string;
  /** Ação reversível: mostra "Desfazer" e chama `undo` ao tocar. */
  undo?: () => void;
  /** Outra ação, quando não é desfazer. */
  action?: { label: string; onAction: () => void };
  /** ms; padrão 4 s (6 s com ação). */
  duration?: number;
  tone?: "default" | "error";
}

interface ToastItem extends ToastOptions {
  id: number;
  state: "open" | "closed";
}

const ToastContext = createContext<{ show: (options: ToastOptions) => void; dismiss: () => void }>({
  show: () => {},
  dismiss: () => {},
});

/** `const toast = useToast(); toast.show({ message: "Jogo removido", undo: () => restore() })` */
export function useToast() {
  return useContext(ToastContext);
}

/**
 * Toast em cápsula de vidro acima da tab bar. Um por vez (o novo substitui o anterior); surge com mola leve e
 * some mais rápido. Para atualizações otimistas: o toast "Desfazer" reverte sem recarregar a lista.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<ToastItem | null>(null);
  const seq = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setItem((current) => (current ? { ...current, state: "closed" } : current));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      window.clearTimeout(timer.current);
      const id = ++seq.current;
      setItem({ ...options, id, state: "open" });
      const duration = options.duration ?? (options.undo || options.action ? 6000 : 4000);
      timer.current = window.setTimeout(dismiss, duration);
    },
    [dismiss],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const actionLabel = item?.undo ? "Desfazer" : item?.action?.label;
  const runAction = () => {
    if (!item) return;
    if (item.undo) item.undo();
    else item.action?.onAction();
    dismiss();
  };

  return (
    <ToastContext.Provider value={{ show, dismiss }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+1.25rem)] z-[400] flex justify-center px-4 min-[900px]:bottom-6 min-[900px]:pl-[var(--sidebar-w)]"
      >
        {item && (
          <div
            key={item.id}
            role="status"
            data-state={item.state}
            onAnimationEnd={() => item.state === "closed" && setItem(null)}
            className={cn(
              "ui-toast glass-strong pointer-events-auto flex min-h-12 max-w-[min(28rem,100%)] items-center gap-3 rounded-full py-1.5 pl-5 pr-1.5 text-subhead text-label",
              !actionLabel && "pr-5",
              item.tone === "error" && "text-sys-red",
            )}
          >
            <span className="min-w-0 truncate">{item.message}</span>
            {actionLabel && (
              <button
                type="button"
                onClick={runAction}
                className="h-9 shrink-0 rounded-full bg-accent-soft px-4 text-subhead font-semibold text-accent-text transition-colors hover:bg-fill-3"
              >
                {actionLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
