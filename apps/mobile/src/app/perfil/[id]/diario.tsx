import { ProfileDiaryScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdDiarioRoute() {
  return <WithRouteLink kind="perfil">{(id) => <ProfileDiaryScreen profileId={id} />}</WithRouteLink>;
}
