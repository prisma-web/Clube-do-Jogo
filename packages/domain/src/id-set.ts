export function toggleId(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function idSetParam(ids: ReadonlySet<string>): string | null {
  return ids.size ? [...ids].sort().join(',') : null;
}

export function idSetFromParam(param: string | null | undefined): ReadonlySet<string> {
  return new Set((param ?? '').split(',').map(id => id.trim()).filter(Boolean));
}
