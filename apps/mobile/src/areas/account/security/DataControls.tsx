import { useState } from 'react';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { fetchAccountExport, isApiError, requestAccountDeletion, type DataSupabaseClient } from '@clube-do-jogo/data';
import { ACCOUNT_MESSAGES } from '@clube-do-jogo/domain';
import { createMobileApiTransport } from '@/platform';
import { Icon, Text } from '@/ui/base';
import { ListRow, ListSection } from '@/ui/list';
import { confirm, toast } from '@/ui/overlayStore';

async function shareJson(name: string, data: unknown) {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  try {
    file.write(JSON.stringify(data, null, 2));
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: name, UTI: 'public.json' });
  } finally {
    if (file.exists) file.delete();
  }
}

export function DataControls({ db, userId, isDemo }: { db: DataSupabaseClient | null; userId: string | null; isDemo: boolean }) {
  const [exporting, setExporting] = useState(false);
  const say = (message: string, tone?: 'error') => toast({ message, tone });

  async function exportAccount() {
    if (exporting || !db) return;
    setExporting(true);
    try {
      const data = await fetchAccountExport(createMobileApiTransport(db));
      await shareJson('meus-dados.json', data);
      say(ACCOUNT_MESSAGES.exportDone);
    } catch (error) {
      say(isApiError(error) ? error.message || ACCOUNT_MESSAGES.exportFailed : ACCOUNT_MESSAGES.exportOffline, 'error');
    } finally {
      setExporting(false);
    }
  }

  async function requestDeletion() {
    if (!db || !userId) return;
    const yes = await confirm({ title: ACCOUNT_MESSAGES.deletionTitle, message: ACCOUNT_MESSAGES.deletionMessage, confirm: 'Solicitar', destructive: true });
    if (!yes) return;
    try {
      const result = await requestAccountDeletion(db, userId);
      say(result === 'already-requested' ? ACCOUNT_MESSAGES.deletionAlready : ACCOUNT_MESSAGES.deletionDone);
    } catch {
      say(ACCOUNT_MESSAGES.deletionFailed, 'error');
    }
  }

  return (
    <>
      <ListSection title="Seus dados">
        <ListRow
          leading={<Icon name="download" size={20} color="label-2" />}
          title="Baixar meus dados"
          subtitle="Perfil, biblioteca, votos e comentários"
          trailing={exporting ? <Text className="text-subhead text-label-2">Preparando…</Text> : undefined}
          chevron={false}
          onPress={db ? () => void exportAccount() : undefined}
        />
      </ListSection>
      <ListSection footer={ACCOUNT_MESSAGES.deletionFooter}>
        <ListRow title="Solicitar exclusão da conta" destructive chevron={false} onPress={isDemo || !db ? undefined : () => void requestDeletion()} />
      </ListSection>
    </>
  );
}
