"use client";

import { useSyncExternalStore } from "react";
import type { DiaryGame } from "@/lib/diary";

type ListRequest = { game: DiaryGame | null; open: boolean };
let request: ListRequest = { game: null, open: false };
const listeners = new Set<() => void>();
const setRequest = (next: ListRequest) => {
  request = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (callback: () => void) => {
  listeners.add(callback);
  return () => void listeners.delete(callback);
};
const getRequest = () => request;

export const openAddToList = (game: DiaryGame) => setRequest({ game, open: true });
export const closeAddToList = () => {
  if (request.open) setRequest({ ...request, open: false });
};
export const useAddToListRequest = () => useSyncExternalStore(subscribe, getRequest, getRequest);
