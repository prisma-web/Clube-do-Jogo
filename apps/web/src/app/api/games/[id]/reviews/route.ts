import { readGameReviews } from "@clube-do-jogo/data";
import { gameCommunityRoute } from "@/lib/game-community";
import { readVisitorGameReviews } from "@/lib/visitor-community";

export const GET = gameCommunityRoute(readGameReviews, readVisitorGameReviews, "Não foi possível carregar as resenhas.");
