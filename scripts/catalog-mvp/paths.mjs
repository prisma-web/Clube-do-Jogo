// Portable data-directory paths. Files under the catalog data dir are stored relative to it
// (posix separators) so the snapshot, review sidecars and checkpoints survive a move to
// another machine or checkout. Older files embed absolute paths from the machine that wrote
// them (e.g. /home/<user>/Projects/.../.local/catalog-mvp/review/...): readers accept both.
import { isAbsolute, join, relative, sep } from "node:path";

/** Legacy absolute prefix: anything up to and including a `.local/catalog-mvp/` segment. */
const LEGACY_ROOT = /^(?:[A-Za-z]:)?[\\/](?:.*[\\/])?\.local[\\/]catalog-mvp[\\/]/;

const posix = (value) => value.split(sep).join("/");

/** Relative form of a legacy absolute path inside some catalog-mvp data dir, else null. */
export function legacyRelative(value) {
  if (typeof value !== "string" || !LEGACY_ROOT.test(value)) return null;
  const rest = value.replace(LEGACY_ROOT, "").replaceAll("\\", "/");
  return rest && !rest.split("/").includes("..") ? rest : null;
}

/** Path to persist: relative to `dir` when inside it, otherwise unchanged (external input). */
export function toStoredPath(value, dir) {
  if (typeof value !== "string" || !value) return value;
  if (!isAbsolute(value)) return value;
  const rel = relative(dir, value);
  if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return posix(rel);
  return legacyRelative(value) ?? value;
}

/** Absolute path for a stored value; tolerant of legacy absolute paths from another machine. */
export function fromStoredPath(value, dir) {
  if (typeof value !== "string" || !value) return value;
  if (!isAbsolute(value)) return join(dir, value);
  const rel = relative(dir, value);
  if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return value;
  const legacy = legacyRelative(value);
  return legacy ? join(dir, legacy) : value;
}

/** Canonical (machine-independent) text for references that may be paths or URLs. */
export const portableReference = (value) => legacyRelative(value) ?? value;

/** Decision copy whose evidence sources are machine-independent. Used for hashing. */
export function portableDecision(decision) {
  if (!decision || !Array.isArray(decision.evidence)) return decision;
  return { ...decision, evidence: decision.evidence.map((entry) =>
    entry && typeof entry.source === "string" ? { ...entry, source: portableReference(entry.source) } : entry) };
}
