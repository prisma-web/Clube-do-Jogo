import { useState } from 'react';
import { useOwnSessions } from '@clube-do-jogo/client';
import { endOtherSessions, type DataSupabaseClient } from '@clube-do-jogo/data';
import { SECURITY_MESSAGES, sessionDeviceLabel, sessionStartedLabel, SESSIONS_SHOWN, showAllSessionsLabel } from '@clube-do-jogo/domain';
import type { MobileCfBackend } from '@/platform';
import { haptic, Icon, Text } from '@/ui/base';
import { ListRow, ListSection } from '@/ui/list';
import { confirm } from '@/ui/overlayStore';
import type { SecurityActions } from './perform';

const sessionDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });
const device = <Icon name="monitor-smartphone" size={20} color="label-2" />;

export function Sessions({ db, actions }: { db: DataSupabaseClient | null; actions: SecurityActions }) {
  const { busy, revision, perform } = actions;
  const sessions = useOwnSessions(revision);
  const [showAll, setShowAll] = useState(false);
  const list = sessions.data ?? [];
  const shown = showAll ? list : list.slice(0, SESSIONS_SHOWN);
  async function endOthers() {
    if (!db) return;
    const yes = await confirm({ title: SECURITY_MESSAGES.endSessionsTitle, message: SECURITY_MESSAGES.endSessionsMessage, confirm: 'Encerrar', destructive: true });
    if (yes) await perform(() => endOtherSessions(db), SECURITY_MESSAGES.sessionsEnded);
  }
  return (
    <ListSection title="Sessões da conta">
      {sessions.isPending && db ? <ListRow className="opacity-0" leading={device} title="Sessão" subtitle="Iniciada" /> : null}
      {shown.map((session) => (
        <ListRow
          key={session.id}
          leading={device}
          title={sessionDeviceLabel(session.user_agent)}
          subtitle={sessionStartedLabel(sessionDate.format(new Date(session.created_at)))}
          trailing={session.current ? <Text className="text-subhead text-accent-text">Esta sessão</Text> : undefined}
        />
      ))}
      {list.length > SESSIONS_SHOWN ? (
        <ListRow title={<Text className="text-accent-text">{showAllSessionsLabel(list.length, showAll)}</Text>} chevron={false} onPress={() => setShowAll((value) => !value)} />
      ) : null}
      <ListRow title="Encerrar outras sessões" destructive chevron={false} onPress={busy || !db ? undefined : () => void endOthers()} />
    </ListSection>
  );
}

export function GoogleSessions({ cf, isDemo, actions }: { cf: MobileCfBackend; isDemo: boolean; actions: SecurityActions }) {
  const { busy, setBusy, setMessage } = actions;
  async function endOthers() {
    const yes = await confirm({ title: SECURITY_MESSAGES.endSessionsTitle, message: SECURITY_MESSAGES.endSessionsMessage, confirm: 'Encerrar', destructive: true });
    if (!yes) return;
    setBusy(true);
    try {
      await cf.auth.signOut('others');
      setMessage(SECURITY_MESSAGES.sessionsEnded);
      haptic.done();
    } catch {
      setMessage(SECURITY_MESSAGES.sessionsFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ListSection title="Sessões da conta" footer={SECURITY_MESSAGES.endSessionsMessage}>
      <ListRow title="Encerrar outras sessões" destructive chevron={false} onPress={busy || isDemo ? undefined : () => void endOthers()} />
    </ListSection>
  );
}
