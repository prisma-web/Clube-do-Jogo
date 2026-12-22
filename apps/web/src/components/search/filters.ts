import { platformCatalog, type FilterOption } from "@clube-do-jogo/domain/catalog-taxonomy";

export const CONSOLES: readonly FilterOption[] = platformCatalog.map(({ id, name }) => ({ value: String(id), label: name }));

const LEADING_CONSOLES = [1_000_001, 167, 169, 6, 130, 48].map(String);

export const CONSOLES_BY_USE: readonly FilterOption[] = [
  ...LEADING_CONSOLES.flatMap((id) => CONSOLES.filter(({ value }) => value === id)),
  ...CONSOLES.filter(({ value }) => !LEADING_CONSOLES.includes(value)),
];
