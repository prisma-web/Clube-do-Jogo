// Explicitly supported game/edition kinds; unknown classifications remain pending.
const gameKinds = new Set(["Q7889", "Q16070115", "Q209163", "Q111223304",
  "Q116774927", "Q116774997", "Q116809654"]);
export function admissibleIdentity(proof) {
  const kinds = proof.instanceOf || [];
  return Boolean(proof.platforms?.length && kinds.some((id) => gameKinds.has(id)) &&
    !kinds.some((id) => ["Q7058673", "Q196600", "Q4167410"].includes(id)));
}
