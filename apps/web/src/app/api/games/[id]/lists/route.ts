import { readGameLists } from "@clube-do-jogo/data";
import { gameCommunityRoute } from "@/lib/game-community";

export const GET = gameCommunityRoute(readGameLists, "Não foi possível carregar as listas.");
