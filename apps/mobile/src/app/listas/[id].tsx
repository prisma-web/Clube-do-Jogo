import { useLocalSearchParams } from 'expo-router';
import { ListPage } from '@/areas/library/ListPage';

export default function ListasIdRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ListPage key={id} listId={id} />;
}
