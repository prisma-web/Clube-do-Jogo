import { ProfilePeopleScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdSeguindoRoute() {
  return <WithRouteLink kind="perfil">{(id) => <ProfilePeopleScreen profileId={id} direction="following" />}</WithRouteLink>;
}
