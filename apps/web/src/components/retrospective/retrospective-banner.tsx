'use client';

import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { getRetrospectiveAvailability, retrospectiveCopy, retrospectiveHref, RETROSPECTIVE_BANNER_DISMISSED_KEY } from '@clube-do-jogo/domain';
import { useClub } from '@/components/club-provider';
import { ButtonLink, IconButton } from '@/components/ui/button';
import { useStoredFlag } from '@/hooks/use-stored-flag';
import { cn } from '@/lib/utils';
import { EASE_OUT, useRetrospectiveReducedMotion } from './retrospective-motion';

export function RetrospectiveBanner({ className }: { className?: string }) {
  const reduced = useRetrospectiveReducedMotion();
  const { club } = useClub();
  const [dismissed, dismiss] = useStoredFlag(RETROSPECTIVE_BANNER_DISMISSED_KEY, true);
  const availability = getRetrospectiveAvailability();
  const visible = availability.active && !dismissed;
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.aside
          aria-label={retrospectiveCopy.title(availability.year)}
          initial={reduced ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -8, height: 0, marginBottom: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.28, ease: EASE_OUT }}
          className={cn('card relative overflow-hidden p-4 pr-12', className)}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <strong className="text-headline text-label">{retrospectiveCopy.bannerTitle(availability.year)}</strong>
                <span className="text-footnote text-label-3">{retrospectiveCopy.availableUntil(availability)}</span>
              </p>
              <p className="mt-1 text-subhead text-label-2">{retrospectiveCopy.bannerBody}</p>
            </div>
            <ButtonLink href={retrospectiveHref(club?.slug, availability.year)} variant="tinted" size="sm" className="self-start sm:self-auto">
              {retrospectiveCopy.bannerAction}
            </ButtonLink>
          </div>
          <IconButton label={retrospectiveCopy.bannerDismiss} size="sm" variant="plain" onClick={dismiss} className="absolute right-2 top-2">
            <X />
          </IconButton>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
