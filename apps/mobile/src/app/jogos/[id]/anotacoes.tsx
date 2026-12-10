import { useLocalSearchParams } from 'expo-router';
import { NotesPage } from '@/areas/games/notes/NotesPage';

export default function JogosIdAnotacoesRoute() {
  const { id, nota } = useLocalSearchParams<{ id: string; nota?: string }>();
  return <NotesPage gameId={id} focusId={nota} />;
}
