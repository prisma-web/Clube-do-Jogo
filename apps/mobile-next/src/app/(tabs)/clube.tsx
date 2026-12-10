import { useApp } from '@/boot/app-provider';
import { Placeholder } from '@/shell/Placeholder';

export default function ClubeRoute() {
  const { club } = useApp();
  return <Placeholder title={club?.name ?? 'Clube'} back={false} />;
}
