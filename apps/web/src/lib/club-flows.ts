export type ClubFlow = "join" | "create";

export const JOIN_CLUB_PATH = "/clubes?entrar=codigo";
export const CREATE_CLUB_PATH = "/clubes?criar=clube";

export function clubFlowAsked(params: Pick<URLSearchParams, "get">): ClubFlow | null {
  if (params.get("entrar") === "codigo") return "join";
  return params.get("criar") === "clube" ? "create" : null;
}
