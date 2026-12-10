import { Icon, Press, type IconName } from '@/ui/base';
import type { MenuItems } from '@/ui/overlayStore';

export function OverMedia({ icon, label, onPress, menu }: { icon: IconName; label: string; onPress?: () => void; menu?: MenuItems }) {
  return (
    <Press label={label} onPress={onPress} menu={menu} menuOnTap={!!menu} menuAlign="end" className="size-9 items-center justify-center rounded-full bg-black/40">
      <Icon name={icon} size={icon === 'chevron-left' ? 20 : 18} strokeWidth={icon === 'chevron-left' ? 2.4 : 2} color="#ffffff" />
    </Press>
  );
}
