import { Gamepad2 } from "lucide-react";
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

/**
 * Moldura das telas fora do app (entrar, recuperar senha, verificação): coluna estreita centralizada, marca,
 * título grande e o conteúdo num cartão. O brilho de fundo usa só o acento do tema.
 */
export function AuthFrame({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-bg px-5 py-[max(2rem,env(safe-area-inset-top))] text-label">
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[28rem] w-[min(48rem,160vw)] -translate-x-1/2 -translate-y-1/3 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]"
      />
      <div className="w-full max-w-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark />
          <h1 className="font-display mt-5 text-title1 text-label">{title}</h1>
          {subtitle && <p className="mt-1.5 max-w-xs text-subhead text-label-2">{subtitle}</p>}
        </div>
        <div className="card p-5">{children}</div>
        {footer && <div className="mt-5 flex flex-col items-center gap-1 text-center">{footer}</div>}
      </div>
    </main>
  );
}
