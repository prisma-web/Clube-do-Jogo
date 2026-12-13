"use client";

import { useNoteImageUrls } from "@clube-do-jogo/client";
import type { ApiTransport } from "@clube-do-jogo/data";
import type { NoteImageFields } from "@clube-do-jogo/domain";
import { apiFetch } from "./api-client";

export const noteUploadsEnabled = () => process.env.NEXT_PUBLIC_NOTE_UPLOADS === "1";

export const noteImageApi: ApiTransport = { request: apiFetch };

export function useWebNoteImageUrls(notes: readonly NoteImageFields[]) {
  return useNoteImageUrls(noteUploadsEnabled() ? noteImageApi : null, notes);
}
