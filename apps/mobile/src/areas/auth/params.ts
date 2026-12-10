export type RouteParam = string | string[] | null | undefined;

export function firstParam(value: RouteParam): string | undefined {
  return (Array.isArray(value) ? value[0] : value) ?? undefined;
}
