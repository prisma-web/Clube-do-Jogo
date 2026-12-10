import type { ReactNode } from 'react';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';

export function TextLink({ href, onPress, children }: { href?: string; onPress?: () => void; children: ReactNode }) {
  const action = href ? () => go(href) : onPress;
  return (
    <Text accessibilityRole="link" className="font-semibold text-accent-text" onPress={action}>
      {children}
    </Text>
  );
}
