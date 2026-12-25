import { useLocalSearchParams } from 'expo-router';
import { NotesPage } from '@/areas/games/notes/NotesPage';
import { WithRouteLink } from '@/components/route-link';

export default function JogosIdAnotacoesRoute() {
  const { nota } = useLocalSearchParams<{ nota?: string }>();
  return <WithRouteLink kind="jogo">{(id) => <NotesPage gameId={id} focusId={nota} />}</WithRouteLink>;
}
