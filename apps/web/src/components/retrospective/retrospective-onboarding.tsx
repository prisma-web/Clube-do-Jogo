'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Map as MapIcon, Share2, Users } from 'lucide-react';
import { RETROSPECTIVE_ONBOARDING_STEPS, retrospectiveCopy, type RetrospectiveOnboardingStep } from '@clube-do-jogo/domain';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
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
      <div className="relative min-h-36 overflow-hidden">
        <AnimatePresence mode="wait" initial={false} custom={position.direction}>
          <motion.div
            key={step.id}
            custom={position.direction}
            initial={reduced ? false : { opacity: 0, x: position.direction * 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? undefined : { opacity: 0, x: position.direction * -28 }}
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
          >
            <Icon className="size-7 text-accent-text" />
            <h3 className="mt-3 text-title3 text-label">{step.title}</h3>
            <p className="mt-1.5 text-body text-label-2">{step.body}</p>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" aria-label={retrospectiveCopy.onboardingStepLabel(position.index, steps.length)} role="img">
          {steps.map((item, index) => (
            <motion.span
              key={item.id}
              aria-hidden="true"
              className={cn('block h-1.5 rounded-full', index === position.index ? 'bg-accent' : 'bg-fill-2')}
              animate={{ width: index === position.index ? 22 : 6 }}
              transition={reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {!last && <Button variant="plain" size="sm" onClick={onDone}>{retrospectiveCopy.skip}</Button>}
          {position.index > 0 && <Button variant="gray" size="sm" onClick={() => go(-1)}>{retrospectiveCopy.back}</Button>}
          <Button size="sm" onClick={() => (last ? onDone() : go(1))}>{last ? retrospectiveCopy.start : retrospectiveCopy.next}</Button>
        </div>
      </div>
    </div>
  );
}

export function RetrospectiveOnboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onOpenChange={next => { if (!next) onClose(); }} title={retrospectiveCopy.onboardingTitle} description={retrospectiveCopy.onboardingDescription}>
      <OnboardingSteps onDone={onClose} />
    </Sheet>
  );
}
