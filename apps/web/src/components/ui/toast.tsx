"use client";

import { lazy, useEffect, useState } from "react";
import { LateLayer, WhenEngaged } from "@/components/when-engaged";
import { keepLoading } from "@/lib/keep-loading";

export interface ToastOptions {
  message: string;
  undo?: () => void;
  action?: { label: string; onAction: () => void };
  duration?: number;
  tone?: "default" | "error";
  busy?: boolean;
  achievement?: { game: string; image: string | null };
}

interface ToastOutlet {
  show(id: number, options: ToastOptions): void;
  dismiss(id?: number): void;
}

const loadToastLayer = keepLoading(() => import("./toast-layer").then((module) => ({ default: module.ToastLayer })));
const AHEAD = [loadToastLayer];
const ToastLayer = lazy(loadToastLayer);

let lastId = 0;
let outlet: ToastOutlet | null = null;
let waiting: { id: number; options: ToastOptions } | null = null;
let summon: (() => void) | null = null;

export function connectToasts(next: ToastOutlet) {
  outlet = next;
  if (waiting) next.show(waiting.id, waiting.options);
  waiting = null;
  return () => {
    outlet = null;
  };
}

function show(options: ToastOptions) {
  const id = ++lastId;
  if (outlet) outlet.show(id, options);
  else {
    waiting = { id, options };
    summon?.();
  }
  return id;
}

export function dismiss(id?: number) {
  if (outlet) outlet.dismiss(id);
  else if (id === undefined || waiting?.id === id) waiting = null;
}

const api = { show, dismiss };

export function useToast() {
  return api;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    summon = () => setWanted(true);
    if (waiting) summon();
    return () => {
      summon = null;
    };
  }, []);
  return (
    <>
      {children}
      <WhenEngaged now={wanted} ahead={AHEAD}>
        <LateLayer>
          <ToastLayer />
        </LateLayer>
      </WhenEngaged>
    </>
  );
}
