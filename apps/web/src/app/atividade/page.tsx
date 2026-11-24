"use client";

import { Bell } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

// Central de notificações: esqueleto até o agente de notificações implementar a lista.
export default function AtividadePage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display mb-2 hidden text-large-title min-[900px]:block">Atividade</h1>
      <EmptyState
        icon={<Bell />}
        title="Nada por aqui ainda"
        message="Notificações dos seus clubes, menções e a atividade de quem você segue aparecem aqui."
      />
    </div>
  );
}
