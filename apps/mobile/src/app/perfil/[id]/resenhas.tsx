import { ProfileReviewsScreen } from '@/areas/profile';
import { WithRouteLink } from '@/components/route-link';

export default function PerfilIdResenhasRoute() {
  return <WithRouteLink kind="perfil">{(id) => <ProfileReviewsScreen profileId={id} />}</WithRouteLink>;
}
