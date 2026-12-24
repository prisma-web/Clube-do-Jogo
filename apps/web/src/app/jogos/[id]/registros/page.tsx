"use client";

import { WithRouteLink } from "@/components/link-target";
import Loading from "./loading";
import { GameRegistrosPage } from "@/components/registros/game-registros-page";

export default function RegistrosPage() {
  return <WithRouteLink kind="jogo" fallback={<Loading />}>{(id) => <GameRegistrosPage gameId={id} />}</WithRouteLink>;
}
