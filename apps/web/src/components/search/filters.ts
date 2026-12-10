import { platformCatalog, type FilterOption } from "@clube-do-jogo/domain/catalog-taxonomy";

export const CONSOLES: readonly FilterOption[] = platformCatalog.map(({ id, name }) => ({ value: String(id), label: name }));
