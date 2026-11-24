/**
 * Tokens de movimento (molas Apple) para `motion/react`. Os mesmos nomes existem em CSS como `--spring-*`
 * (styles/tokens.css), então animações CSS e JS seguem as mesmas curvas. Ver docs/design-system.md › Movimento.
 *
 * SwiftUI define molas por `duration` perceptiva + `bounce`; no motion, `visualDuration` = duração ÷ 1,2.
 * Molas com `visualDuration` preservam a velocidade quando interrompidas, como no UIKit.
 */
import type { Transition } from "motion/react";

const spring = (duration: number, bounce: number): Transition => ({
  type: "spring",
  visualDuration: duration / 1.2,
  bounce,
});

export const motionTokens = {
  /** `.default`: mudanças de layout, linhas abrindo/fechando. */
  default: spring(0.55, 0),
  /** `.smooth`: sheets, push/pop, movimentos grandes. */
  smooth: spring(0.5, 0),
  /** `.snappy`: indicadores de seleção, alertas entrando. */
  snappy: spring(0.5, 0.15),
  /** `.bouncy`: coisas transitórias que surgem (toasts). Nunca acima de 0,3. */
  bouncy: spring(0.5, 0.3),
  /** Dispensar: mais rápido e sem bounce. */
  fast: spring(0.35, 0),
  /** Cross-fades e popovers de ponteiro. */
  quick: spring(0.25, 0),
  /** Segmented control e polegar do switch. */
  snappyFast: spring(0.3, 0.15),
} satisfies Record<string, Transition>;

/** A borda que lidera o movimento do indicador (tab bar, segmented) e a que segue, mais macia. */
export const indicatorLead: Transition = { type: "spring", visualDuration: 0.26, bounce: 0.2 };
export const indicatorTrail: Transition = { type: "spring", visualDuration: 0.4, bounce: 0.12 };

/** Movimento reduzido: preferência do sistema ou a do app (`<html data-reduce-motion="true">`). */
export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
