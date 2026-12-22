export const AUTO_MODALS = ['reward', 'product-update', 'app-update', 'voting-deck'] as const;

export type AutoModal = (typeof AUTO_MODALS)[number];

export function nextAutoModalHolder(holder: AutoModal | null, wanting: ReadonlySet<AutoModal>): AutoModal | null {
  if (holder && wanting.has(holder)) return holder;
  return AUTO_MODALS.find((modal) => wanting.has(modal)) ?? null;
}

const GATE_FREE_PATHS = [/^\/entrar$/, /^\/recuperar-senha$/, /^\/verificar$/, /^\/auth\//, /^\/convite\//, /^\/legal\//, /^\/suporte$/, /^\/dev\//];

export function pageAllowsGates(path: string): boolean {
  return !GATE_FREE_PATHS.some((pattern) => pattern.test(path));
}
