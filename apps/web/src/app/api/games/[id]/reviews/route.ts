import { readGameReviews } from "@clube-do-jogo/data";
import { gameCommunityRoute } from "@/lib/game-community";

export const GET = gameCommunityRoute(readGameReviews, "Não foi possível carregar as resenhas.");
