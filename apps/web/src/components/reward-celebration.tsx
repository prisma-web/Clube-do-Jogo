'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion } from 'motion/react';
import { Check, Gift, X } from 'lucide-react';
import type { RewardGrant } from '@/lib/types';
import { formatMonth } from '@/lib/utils';
import { isThemeId } from '@/lib/themes';
import { useBackDismiss } from '@/hooks/use-back-dismiss';
import { Button, IconButton } from './ui/button';

const confetti = [
  { x: '8%', delay: 0, color: 'var(--accent)' },
  { x: '18%', delay: 0.18, color: 'var(--accent-2)' },
  { x: '31%', delay: 0.08, color: 'var(--accent)' },
  { x: '45%', delay: 0.28, color: 'var(--accent-2)' },
  { x: '59%', delay: 0.12, color: 'var(--accent)' },
  { x: '72%', delay: 0.34, color: 'var(--accent-2)' },
  { x: '84%', delay: 0.05, color: 'var(--accent)' },
  { x: '93%', delay: 0.24, color: 'var(--accent-2)' },
];

export function RewardCelebration({
  grant,
  onAcknowledge,
  onUseTheme,
}: {
  grant: RewardGrant;
  onAcknowledge: () => Promise<void>;
  onUseTheme: (themeId: string) => Promise<void>;
}) {
  const month = formatMonth(grant.reward.cycle?.month || grant.reward.club_month, { includeYear: false });
  const gameTitle = grant.reward.cycle?.game?.title || 'o jogo do clube';
  const canUseTheme = grant.reward.kind === 'theme' && isThemeId(grant.reward.theme_id);
  const imageUrl = grant.reward.image_url || '/reward-unlock.svg';
  useBackDismiss(true, () => void onAcknowledge());

  return (
    <DialogPrimitive.Root open onOpenChange={open => {
      if (!open) void onAcknowledge();
    }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ui-scrim fixed inset-0 z-[320] bg-[var(--scrim)]" />
        <DialogPrimitive.Content className="ui-sheet fixed inset-x-0 bottom-0 z-[321] max-h-[92dvh] overflow-y-auto rounded-t-sheet bg-bg px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6 text-center text-label shadow-[var(--glass-shadow-lg)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[min(92dvh,760px)] sm:w-[min(28rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sheet sm:px-8 sm:pb-7 sm:pt-8">
          {/* Confete nas duas cores de acento do tema; some com Reduzir movimento (o CSS zera as animações). */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-44 overflow-hidden motion-reduce:hidden" aria-hidden="true">
            {confetti.map((piece, index) => (
              <motion.span
                key={index}
                className="absolute top-[-12px] h-3 w-1.5 rounded-full"
                style={{ left: piece.x, background: piece.color }}
                initial={{ y: -12, opacity: 0, rotate: 0 }}
                animate={{ y: 160, opacity: [0, 1, 1, 0], rotate: 260 + index * 34 }}
                transition={{ duration: 2.4 + (index % 3) * 0.3, delay: piece.delay, repeat: 2, repeatDelay: 0.8, ease: 'easeOut' }}
              />
            ))}
          </div>

          <DialogPrimitive.Close asChild>
            <IconButton label="Fechar" size="sm" className="absolute right-3 top-3 z-20">
              <X />
            </IconButton>
          </DialogPrimitive.Close>

          <div className="relative z-10">
            <motion.div
              initial={{ scale: 0.35, rotate: -14, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
              className="mx-auto grid size-14 place-items-center rounded-[30%] bg-[linear-gradient(135deg,var(--accent),var(--accent-2))] text-accent-fg shadow-[0_12px_32px_color-mix(in_srgb,var(--accent)_32%,transparent)]"
              aria-hidden="true"
            >
              <Gift className="size-7" />
            </motion.div>

            <p className="mt-4 text-footnote font-medium text-accent-text">Conquista desbloqueada</p>
            <DialogPrimitive.Title className="font-display mx-auto mt-1 max-w-sm text-title1 text-label">
              Você recebeu uma recompensa!
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="mx-auto mt-2 max-w-sm text-subhead text-label-2">
              Por ter finalizado o jogo de {month}: <strong className="font-semibold text-label">{gameTitle}</strong>.
            </DialogPrimitive.Description>

            <motion.div
              initial={{ y: 18, scale: 0.92, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 22, delay: 0.2 }}
              className="relative mx-auto my-5 grid aspect-[4/3] w-full max-w-[250px] place-items-center overflow-hidden rounded-card bg-[radial-gradient(closest-side,var(--accent-soft),transparent)]"
            >
              <img src={imageUrl} alt="" className="relative z-10 h-[82%] w-[82%] object-contain" />
            </motion.div>

            <div className="card flex items-start gap-3 p-4 text-left">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text"><Check className="size-4" /></span>
              <div className="min-w-0">
                <strong className="block text-headline text-label">{grant.reward.name}</strong>
                <p className="mt-0.5 text-footnote text-label-2">{grant.reward.description || 'Um novo item cosmético foi adicionado à sua coleção.'}</p>
              </div>
            </div>

            <div className="mt-5 grid gap-2">
              {canUseTheme && (
                <Button block size="lg" onClick={() => void onUseTheme(grant.reward.theme_id!)}>
                  Usar tema agora
                </Button>
              )}
              <Button block variant={canUseTheme ? 'plain' : 'filled'} size={canUseTheme ? 'md' : 'lg'} onClick={() => void onAcknowledge()}>
                {canUseTheme ? 'Agora não' : 'Que demais!'}
              </Button>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
