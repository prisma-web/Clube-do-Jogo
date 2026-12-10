"use client";

import { useSyncExternalStore } from "react";
import type { GameRegistros, RegistroForm } from "@clube-do-jogo/domain";
import type { DiaryGame } from "@clube-do-jogo/data";

export interface RegistroDraft {
  game: DiaryGame;
  before: GameRegistros;
  form: RegistroForm;
  title: string;
  closing: boolean;
  favorite?: boolean;
  error?: string;
}

export type RegistroStep = { kind: "pick" } | { kind: "moment"; game: DiaryGame } | ({ kind: "form" } & RegistroDraft);

interface State {
  open: boolean;
  step: RegistroStep;
  seq: number;
}

let state: State = { open: false, step: { kind: "pick" }, seq: 0 };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export function openRegistroSheet(step: RegistroStep) {
  set({ open: true, step, seq: state.seq + 1 });
}

export function closeRegistroSheet() {
  if (state.open) set({ ...state, open: false });
}

const initial = state;

export function useRegistroSheet() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
    () => initial,
  );
}
