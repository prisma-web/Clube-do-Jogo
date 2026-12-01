'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Map as MapIcon, Share2, Users } from 'lucide-react';
import { RETROSPECTIVE_ONBOARDING_STEPS, type RetrospectiveOnboardingStep } from '@clube-do-jogo/domain';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';

const stepIcons: Record<RetrospectiveOnboardingStep['id'], React.ComponentType<{ className?: string }>> = {
  map: MapIcon,
  compare: Users,
  public: Share2,
};

function OnboardingSteps({ onDone }: { onDone: () => void }) {
  const reduced = useRetrospectiveReducedMotion();
  const [position, setPosition] = useState({ index: 0, direction: 1 });
  const steps = RETROSPECTIVE_ONBOARDING_STEPS;
  const step = steps[position.index];
  const last = position.index === steps.length - 1;
  const Icon = stepIcons[step.id];
  const go = (offset: number) => setPosition(current => ({ index: Math.max(0, Math.min(steps.length - 1, current.index + offset)), direction: offset }));

  return (
    <div className="p-5">
      <div className="relative min-h-44 overflow-hidden">
        <AnimatePresence mode="wait" initial={false} custom={position.direction}>
          <motion.div
            key={step.id}
            custom={position.direction}
            initial={reduced ? false : { opacity: 0, x: position.direction * 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? undefined : { opacity: 0, x: position.direction * -28 }}
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
          >
            <span className="grid size-12 place-items-center rounded-2xl border border-violet-400/25 bg-violet-500/10 text-violet-200"><Icon className="size-6" /></span>
            <h3 className="mt-4 text-lg font-black text-zinc-50">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{step.body}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" aria-label={`Passo ${position.index + 1} de ${steps.length}`} role="img">
          {steps.map((item, index) => (
            <motion.span
              key={item.id}
              aria-hidden="true"
              className={cn('block h-1.5 rounded-full', index === position.index ? 'bg-violet-300' : 'bg-zinc-700')}
              animate={{ width: index === position.index ? 22 : 6 }}
              transition={reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {!last && <button type="button" onClick={onDone} className="min-h-10 rounded-xl px-3 text-xs font-bold text-zinc-500 transition hover:text-zinc-200">Pular</button>}
          {position.index > 0 && <button type="button" onClick={() => go(-1)} className="min-h-10 rounded-xl border border-white/10 px-3.5 text-xs font-extrabold text-zinc-300 transition hover:text-white">Voltar</button>}
          <button type="button" onClick={() => (last ? onDone() : go(1))} className="min-h-10 rounded-xl bg-violet-600 px-4 text-xs font-extrabold text-white transition hover:bg-violet-500">{last ? 'Começar' : 'Próximo'}</button>
        </div>
      </div>
    </div>
  );
}

export function RetrospectiveOnboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent title="Como funciona a retrospectiva" description="Três passos rápidos antes de explorar.">
        <OnboardingSteps onDone={onClose} />
      </DialogContent>
    </Dialog>
  );
}
