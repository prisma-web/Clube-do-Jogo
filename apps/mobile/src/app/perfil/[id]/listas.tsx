import { ProfileListsScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdListasRoute() {
  return <WithRouteLink kind="perfil">{(id) => <ProfileListsScreen profileId={id} />}</WithRouteLink>;
}
