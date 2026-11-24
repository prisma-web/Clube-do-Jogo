import { GameCover } from "@/components/game-cover";
import { cn } from "@/lib/utils";

/**
 * Capa de jogo com geometria fixa (3:4 por padrão; passe outra proporção em `className`). O espaço fica
 * reservado antes de a imagem chegar e, sem capa, mostra o título sobre o fill do tema, nunca um ícone quebrado.
 * `thumb` é a versão de lista (só a inicial quando não há capa).
 */
export function Poster({
  src,
  title,
  thumb,
  className,
  eager,
}: {
  src?: string | null;
  title: string;
  /** Miniatura de lista: raio pequeno e só a inicial no lugar da capa. */
  thumb?: boolean;
  className?: string;
  /** Capa acima da dobra (hero): carrega sem lazy. */
  eager?: boolean;
}) {
  const frame = cn(
    "relative block aspect-[3/4] shrink-0 overflow-hidden bg-fill-3 shadow-[inset_0_0_0_0.5px_var(--separator)]",
    thumb ? "rounded-[8px]" : "rounded-[calc(var(--r-card)-4px)]",
    className,
  );
  if (!src?.trim())
    return (
      <span role="img" aria-label={`Capa de ${title} indisponível`} className={cn(frame, "grid place-items-center")}>
        {thumb ? (
          <span aria-hidden className="text-headline text-label-3">
            {title.trim().charAt(0).toUpperCase()}
          </span>
        ) : (
          <span aria-hidden className="line-clamp-4 min-w-0 max-w-full px-3 text-center text-subhead font-medium text-label-2 [overflow-wrap:anywhere]">
            {title}
          </span>
        )}
      </span>
    );
  return (
    <span className={frame}>
      <GameCover
        src={src}
        alt={`Capa de ${title}`}
        loading={eager ? "eager" : "lazy"}
        className="size-full object-cover"
      />
    </span>
  );
}

/**
 * Grade de pôsteres; o espaçamento segue a grade de 4/8.
 *
 * - `shelf` (padrão): prateleiras de capas (Diário, perfil), em que a capa identifica o jogo e o título tem uma
 *   linha: 3 colunas no celular e mais conforme a largura.
 * - `browse`: cartões com título de duas linhas e linha de apoio (Explorar). Num celular de 360–430 px, 3 colunas
 *   deixam ~70 px para o nome e quase todo título sai cortado: 2 colunas até 480 px, 3 até 640 px e, daí em diante,
 *   tantas de ~150 px quantas couberem.
 */
export function PosterGrid({
  className,
  layout = "shelf",
  children,
}: {
  className?: string;
  layout?: "shelf" | "browse";
  children: React.ReactNode;
}) {
  return (
    <ul
      className={cn(
        "grid gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] sm:gap-x-4 sm:gap-y-6",
        layout === "browse"
          ? "grid-cols-2 gap-y-4 min-[480px]:grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]"
          : "grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))]",
        className,
      )}
    >
      {children}
    </ul>
  );
}
