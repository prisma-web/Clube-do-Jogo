'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Globe, X } from 'lucide-react';
import { getRetrospectiveAvailability } from '@clube-do-jogo/domain';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { cn } from '@/lib/utils';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';

const DISMISSED_KEY = 'clube-do-jogo:retrospective-banner-dismissed:2026';

export function RetrospectiveBanner({ className }: { className?: string }) {
  const reduced = useRetrospectiveReducedMotion();
  const [dismissed, dismiss] = useStoredFlag(DISMISSED_KEY, true);
  const availability = getRetrospectiveAvailability();
  const visible = availability.active && !dismissed;
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.aside
          aria-label={`Retrospectiva ${availability.year}`}
          initial={reduced ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -8, height: 0, marginBottom: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.28, ease: EASE_OUT }}
          className={cn('relative overflow-hidden rounded-3xl border border-amber-300/25 bg-[linear-gradient(135deg,rgba(251,191,36,.14),rgba(139,92,246,.14))] p-4 pr-12 sm:p-5 sm:pr-14', className)}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-amber-300/30 bg-black/20 text-amber-200"><Globe className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <strong className="text-sm font-black text-zinc-50">Retrospectiva {availability.year} no ar</strong>
                <span className="rounded-full border border-amber-300/30 px-2 py-0.5 text-[10px] font-black text-amber-200">Disponível até {availability.endsLabel}</span>
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">Veja a jornada do clube, compare suas notas com o grupo ou com um amigo e compartilhe seu link público.</p>
            </div>
            <Link href={`/retrospectiva/${availability.year}`} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl bg-amber-300 px-4 text-xs font-black text-zinc-950 transition hover:bg-amber-200 sm:self-auto">
              Explorar retrospectiva<ArrowRight className="size-3.5" />
            </Link>
          </div>
          <button type="button" onClick={dismiss} aria-label="Dispensar aviso da retrospectiva" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"><X className="size-4" /></button>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
