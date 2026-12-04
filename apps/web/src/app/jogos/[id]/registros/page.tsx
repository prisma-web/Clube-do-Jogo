"use client";

import { useParams } from "next/navigation";
import { GameRegistrosPage } from "@/components/registros/game-registros-page";

export default function RegistrosPage() {
  const { id } = useParams<{ id: string }>();
  return <GameRegistrosPage gameId={id} />;
}
