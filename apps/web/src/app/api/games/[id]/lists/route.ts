import { readGameLists } from "@clube-do-jogo/data";
import { gameCommunityRoute } from "@/lib/game-community";
import { readVisitorGameLists } from "@/lib/visitor-community";

export const GET = gameCommunityRoute(readGameLists, readVisitorGameLists, "Não foi possível carregar as listas.");
