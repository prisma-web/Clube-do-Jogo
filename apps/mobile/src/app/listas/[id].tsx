import { ListPage } from '@/areas/library/ListPage';
import { WithRouteLink } from '@/components/route-link';

export default function ListasIdRoute() {
  return <WithRouteLink kind="lista">{(id) => <ListPage key={id} listId={id} />}</WithRouteLink>;
}
