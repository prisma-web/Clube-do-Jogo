"use client";

/**
 * Pedidos de fechar: o Voltar do Android (botão ou gesto) e o Esc fecham a camada do topo (menu, sheet, diálogo)
 * antes de navegar. Usa o CloseWatcher da plataforma (Chromium: Chrome e PWAs instalados no Android); sem ele,
 * o Esc continua funcionando pelo listener de teclado.
 *
 * Camadas Radix já tratam o Esc sozinhas: `useCloseRequest` é para camadas próprias. `useModalCloseFallback`
 * cobre diálogos antigos que não tratam Esc/Voltar (`role="dialog"` + `aria-modal` sem Radix), acionando o botão
 * "Fechar…" deles.
 */
import { useEffect, useRef } from "react";

interface Watcher {
  onclose: ((event: Event) => void) | null;
  destroy(): void;
}
type WatcherCtor = new () => Watcher;
const getWatcher = () =>
  (globalThis as unknown as { CloseWatcher?: WatcherCtor }).CloseWatcher;

const stack: Array<{ close: () => void }> = [];
/** Há algo aberto que Voltar/Esc fecharia antes. */
export const hasCloseRequests = () => stack.length > 0;

/** Enquanto `active`, Voltar/Esc chama `onClose` (a camada mais nova recebe o pedido). */
export function useCloseRequest(active: boolean, onClose: () => void) {
  const callback = useRef(onClose);
  useEffect(() => {
    callback.current = onClose;
  });
  useEffect(() => {
    if (!active) return;
    const layer = { close: () => callback.current() };
    stack.push(layer);
    const CW = getWatcher();
    let watcher: Watcher | null = null;
    try {
      watcher = CW ? new CW() : null;
    } catch {
      // Documento não ativo (desmontando): nada a observar.
    }
    if (watcher) watcher.onclose = () => layer.close();
    const onKey = (event: KeyboardEvent) => {
      if (watcher || event.key !== "Escape" || event.defaultPrevented) return;
      if (stack[stack.length - 1] !== layer) return;
      event.preventDefault();
      layer.close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      const index = stack.indexOf(layer);
      if (index >= 0) stack.splice(index, 1);
      watcher?.destroy();
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);
}

const LEGACY_MODAL = '[role="dialog"][aria-modal="true"]:not([data-state])';

/** Diálogos próprios antigos (ex.: votação rápida) passam a fechar com Esc e Voltar. Montado uma vez no shell. */
export function useModalCloseFallback() {
  useEffect(() => {
    let watcher: Watcher | null = null;
    let onKey: ((event: KeyboardEvent) => void) | null = null;
    const topmost = () => {
      const all = document.querySelectorAll<HTMLElement>(LEGACY_MODAL);
      return all.length ? all[all.length - 1] : null;
    };
    const closeTop = () => {
      const modal = topmost();
      modal
        ?.querySelector<HTMLButtonElement>('button[aria-label^="Fechar"]')
        ?.click();
    };
    const sync = () => {
      const open = Boolean(topmost());
      if (open && !watcher && !onKey) {
        const CW = getWatcher();
        try {
          watcher = CW ? new CW() : null;
        } catch {
          watcher = null;
        }
        if (watcher) watcher.onclose = () => {
          watcher = null;
          closeTop();
          queueMicrotask(sync);
        };
        else {
          onKey = (event) => {
            if (event.key === "Escape" && !event.defaultPrevented) closeTop();
          };
          window.addEventListener("keydown", onKey);
        }
      } else if (!open) {
        watcher?.destroy();
        watcher = null;
        if (onKey) window.removeEventListener("keydown", onKey);
        onKey = null;
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    return () => {
      observer.disconnect();
      watcher?.destroy();
      if (onKey) window.removeEventListener("keydown", onKey);
    };
  }, []);
}
