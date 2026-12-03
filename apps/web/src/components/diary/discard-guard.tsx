"use client";

import { useState } from "react";
import { Confirm } from "@/components/ui/confirm";
import { useBackDismiss } from "@/hooks/use-back-dismiss";

export function useDiscardGuard(dirty: boolean, close: () => void) {
  const [asking, setAsking] = useState(false);
  const request = () => (dirty ? setAsking(true) : close());
  useBackDismiss(dirty && !asking, request);
  return {
    onOpenChange: (open: boolean) => {
      if (!open) request();
    },
    dialog: (
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="Descartar alterações?"
        confirmLabel="Descartar"
        destructive
        onConfirm={close}
      />
    ),
  };
}
