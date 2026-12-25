import { ProfilePeopleScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdSeguidoresRoute() {
  return <WithRouteLink kind="perfil">{(id) => <ProfilePeopleScreen profileId={id} direction="followers" />}</WithRouteLink>;
}
