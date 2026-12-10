import { useBlockedPeople } from '@clube-do-jogo/client';
import { ACCOUNT_MESSAGES } from '@clube-do-jogo/domain';
import { Button } from '@/ui/button';
import { ListRow, ListSection } from '@/ui/list';

export function BlockedPeople() {
  const { query, unblock } = useBlockedPeople();
  const blocked = query.data ?? [];
  if (!blocked.length) return null;
  return (
    <ListSection title="Pessoas bloqueadas">
      {blocked.map((person) => (
        <ListRow
          key={person.id}
          title={person.name || ACCOUNT_MESSAGES.memberFallback}
          trailing={<Button title="Desbloquear" variant="gray" size="sm" onPress={() => void unblock(person)} />}
        />
      ))}
    </ListSection>
  );
}
