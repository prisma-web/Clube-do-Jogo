import { isAbsolute, join, relative, sep } from "node:path";

const LEGACY_ROOT = /^(?:[A-Za-z]:)?[\\/](?:.*[\\/])?\.local[\\/]catalog-mvp[\\/]/;

const posix = (value) => value.split(sep).join("/");

export function legacyRelative(value) {
  if (typeof value !== "string" || !LEGACY_ROOT.test(value)) return null;
  const rest = value.replace(LEGACY_ROOT, "").replaceAll("\\", "/");
  return rest && !rest.split("/").includes("..") ? rest : null;
}

export function toStoredPath(value, dir) {
  if (typeof value !== "string" || !value) return value;
  if (!isAbsolute(value)) return value;
  const rel = relative(dir, value);
  if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return posix(rel);
  return legacyRelative(value) ?? value;
}

export function fromStoredPath(value, dir) {
  if (typeof value !== "string" || !value) return value;
  if (!isAbsolute(value)) return join(dir, value);
  const rel = relative(dir, value);
  if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return value;
  const legacy = legacyRelative(value);
  return legacy ? join(dir, legacy) : value;
}

export const portableReference = (value) => legacyRelative(value) ?? value;

export function portableDecision(decision) {
  if (!decision || !Array.isArray(decision.evidence)) return decision;
  return { ...decision, evidence: decision.evidence.map((entry) =>
    entry && typeof entry.source === "string" ? { ...entry, source: portableReference(entry.source) } : entry) };
}
