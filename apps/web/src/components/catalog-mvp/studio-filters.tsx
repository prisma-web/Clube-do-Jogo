"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./studio.module.css";

type Option = readonly [value: string, label: string];
export type FilterField = {
  name: string;
  label: string;
  value: string;
  options: readonly Option[];
};

/** Plain GET form; selects submit immediately so filtering stays one click. */
export function StudioFilters({
  query,
  fields,
}: {
  query: string;
  fields: FilterField[];
}) {
  const router = useRouter();
  // Same GET semantics as the plain form, without empty parameters in the URL.
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget))
      if (typeof value === "string" && value.trim()) query.set(key, value.trim());
    router.push(query.size ? `/mvp/games?${query}` : "/mvp/games");
  };
  return (
    <form
      className={styles.filters}
      action="/mvp/games"
      role="search"
      onSubmit={submit}
    >
      <label className={styles.search}>
        Buscar
        <input
          type="search"
          name="q"
          defaultValue={query}
          maxLength={120}
          placeholder="Título, QID ou UUID"
        />
      </label>
      {fields.map((field) => (
        <label key={field.name}>
          {field.label}
          <select
            name={field.name}
            defaultValue={field.value}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">Todos</option>
            {field.options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className={`${styles.button} ${styles.primary}`} type="submit">
        Filtrar
      </button>
      <Link className={styles.button} href="/mvp/games">
        Limpar
      </Link>
    </form>
  );
}
