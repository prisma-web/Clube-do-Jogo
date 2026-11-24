import { CalendarDays, Gamepad2, NotebookPen, Vote } from "lucide-react";
import { cn } from "@/lib/utils";

/** A marca: o quadrado arredondado com o gradiente de acento do tema. */
export function BrandMark({ className = "size-16 rounded-[22%]" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "theme-logo inline-grid shrink-0 place-items-center bg-[linear-gradient(135deg,var(--accent),var(--accent-2))] text-accent-fg shadow-[0_12px_32px_color-mix(in_srgb,var(--accent)_32%,transparent)]",
        className,
      )}
    >
      <Gamepad2 className="size-1/2" />
    </span>
  );
}

const features = [
  { Icon: Vote, title: "Votem no próximo jogo", text: "A cada ciclo o clube escolhe um jogo e joga junto." },
  { Icon: CalendarDays, title: "Marquem os encontros", text: "Datas, lugar e quem vai, no mesmo lugar da conversa." },
  { Icon: NotebookPen, title: "Guardem o diário", text: "Notas, resenhas, listas e os quatro favoritos de cada um." },
] as const;

/** Painel do desktop: o que é o clube, em três linhas, sobre o padrão e a luz do tema. */
function Showcase() {
  return (
    <aside className="relative isolate m-3 hidden overflow-hidden rounded-[calc(var(--r-card)+10px)] bg-bg-2 min-[900px]:flex min-[900px]:flex-col min-[900px]:justify-between min-[900px]:p-12">
      <div aria-hidden className="theme-pattern absolute inset-0 -z-10" />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_15%_0%,color-mix(in_srgb,var(--accent)_34%,transparent),transparent),radial-gradient(60%_50%_at_100%_100%,color-mix(in_srgb,var(--accent-2)_24%,transparent),transparent)]"
      />
      <div className="flex items-center gap-3">
        <BrandMark className="size-10 rounded-[calc(var(--r-control)-1px)]" />
        <span className="font-display text-title3 text-label">Clube do Jogo</span>
      </div>
      <div className="max-w-md">
        <p className="font-display text-[2.75rem] font-bold leading-[1.05] tracking-[var(--display-tracking)] text-label">
          Um jogo por ciclo.
          <br />
          <span className="text-accent-text">Muitas histórias</span> para compartilhar.
        </p>
        <ul className="mt-10 space-y-6">
          {features.map(({ Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-[calc(var(--r-control)+2px)] bg-accent-soft text-accent-text">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="pt-0.5">
                <span className="block text-headline text-label">{title}</span>
                <span className="block text-subhead text-label-2">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-footnote text-label-3">Feito para grupos de amigos que jogam juntos.</p>
    </aside>
  );
}

/**
 * Moldura das telas fora do app (entrar, recuperar senha, verificação).
 * Celular: marca, título grande e o formulário direto sobre o fundo (os campos já são preenchidos; nada de
 * cartão dentro da tela). Desktop: o mesmo formulário à direita e, à esquerda, um painel que apresenta o clube.
 */
export function AuthFrame({
  title,
  subtitle,
  children,
  footer,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-bg text-label min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.05fr)_minmax(28rem,1fr)]">
      <Showcase />
      <div className="relative flex min-h-dvh flex-col items-center justify-center px-5 py-[max(2.5rem,env(safe-area-inset-top))]">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[30rem] w-[min(48rem,170vw)] -translate-x-1/2 -translate-y-1/3 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_24%,transparent),transparent)] min-[900px]:hidden"
        />
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center">
            <BrandMark className="size-[4.5rem] rounded-[22%] min-[900px]:hidden" />
            <h1 className="font-display mt-5 text-large-title text-label min-[900px]:mt-0">{title}</h1>
            {subtitle && <p className="mt-2 max-w-xs text-body text-label-2">{subtitle}</p>}
          </div>
          {children}
          {footer && <div className="mt-8 flex flex-col items-center gap-1 text-center">{footer}</div>}
        </div>
      </div>
    </main>
  );
}
