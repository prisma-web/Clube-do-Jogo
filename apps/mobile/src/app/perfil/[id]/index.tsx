import { useApp } from '@/boot/app-provider';
import { ProfileScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdIndexRoute() {
  const { userId } = useApp();
  return <WithRouteLink kind="perfil">{(id, target) => <ProfileScreen profileId={id} own={id === userId} preview={null} target={target} />}</WithRouteLink>;
}
