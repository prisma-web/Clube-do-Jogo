import Link from 'next/link';
import { Gamepad2, LogIn } from 'lucide-react';

export function PublicRetrospectiveShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-shell relative isolate min-h-dvh text-zinc-100">
      <div className="theme-pattern pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      <div className="theme-ambient pointer-events-none fixed inset-x-0 top-0 z-0 h-80" aria-hidden="true" />
      <header className="theme-header sticky top-0 z-50 border-b border-white/[0.06] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="theme-logo grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-lg shadow-violet-950/50"><Gamepad2 className="size-5" /></span>
            <strong className="hidden truncate text-sm font-black tracking-tight min-[400px]:block">Clube do Jogo</strong>
            <span className="whitespace-nowrap rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-violet-200">Retrospectiva pública</span>
          </span>
          <Link href="/jogo-do-mes" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-extrabold text-zinc-200 transition hover:bg-white/10 hover:text-white"><LogIn className="size-4" />Entrar no clube</Link>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-8 sm:pt-7">{children}</main>
    </div>
  );
}
