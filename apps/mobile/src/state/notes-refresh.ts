import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { LocalNote } from '@clube-do-jogo/domain';
import { withSavedNote } from './notes-offline-cache';

export async function refetchNotesAfterWrite(queryClient: QueryClient, queryKey: QueryKey, saved?: LocalNote): Promise<void> {
  await queryClient.cancelQueries({ queryKey, exact: true });
  if (saved) queryClient.setQueryData<LocalNote[]>(queryKey, notes => notes && withSavedNote(notes, saved));
  await queryClient.invalidateQueries({ queryKey, exact: true });
}
