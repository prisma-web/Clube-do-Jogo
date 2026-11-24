"use client";

/** Former name of `useBackDismiss` (hooks/use-back-dismiss.ts), kept so existing imports keep working. */
export {
  useBackDismiss as useCloseRequest,
  hasBackDismiss as hasCloseRequests,
  useModalCloseFallback,
} from "./use-back-dismiss";
