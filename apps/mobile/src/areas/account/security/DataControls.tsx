import { useState } from 'react';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { CfAccountDeletionError, deleteCfAccount, fetchAccountExport, isApiError, requestAccountDeletion, type DataSupabaseClient } from '@clube-do-jogo/data';
import { ACCOUNT_MESSAGES, accountDeletionRefusal, GOOGLE_ACCOUNT_DELETION } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { createMobileApiTransport, getMobileApiTransport, type MobileCfBackend } from '@/platform';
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

export function DataControls({ db, cf = null, userId, isDemo }: { db: DataSupabaseClient | null; cf?: MobileCfBackend | null; userId: string | null; isDemo: boolean }) {
  const { signOut } = useApp();
  const [exporting, setExporting] = useState(false);
  const transport = cf ? getMobileApiTransport() : db ? createMobileApiTransport(db) : null;
  const say = (message: string, tone?: 'error') => toast({ message, tone });

  async function exportAccount() {
    if (exporting || !transport) return;
    setExporting(true);
    try {
      const data = await fetchAccountExport(transport);
      await shareJson('meus-dados.json', data);
      say(ACCOUNT_MESSAGES.exportDone);
    } catch (error) {
      say(isApiError(error) ? error.message || ACCOUNT_MESSAGES.exportFailed : ACCOUNT_MESSAGES.exportOffline, 'error');
    } finally {
      setExporting(false);
    }
  }

  async function deleteNow(backend: MobileCfBackend) {
    const yes = await confirm({ title: GOOGLE_ACCOUNT_DELETION.title, message: GOOGLE_ACCOUNT_DELETION.message, confirm: GOOGLE_ACCOUNT_DELETION.confirm, destructive: true });
    if (!yes) return;
    try {
      await deleteCfAccount({ apiUrl: backend.backend.apiUrl, auth: backend.auth, platform: 'mobile' });
    } catch (error) {
      say(error instanceof CfAccountDeletionError ? accountDeletionRefusal(error.status, error.body) : GOOGLE_ACCOUNT_DELETION.failed, 'error');
      return;
    }
    say(GOOGLE_ACCOUNT_DELETION.done);
    await signOut().catch(() => undefined);
    go('/entrar', { replace: true });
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
          onPress={isDemo || !transport ? undefined : () => void exportAccount()}
        />
      </ListSection>
      {cf ? (
        <ListSection footer={GOOGLE_ACCOUNT_DELETION.footer}>
          <ListRow title={GOOGLE_ACCOUNT_DELETION.row} destructive chevron={false} onPress={isDemo || !userId ? undefined : () => void deleteNow(cf)} />
        </ListSection>
      ) : (
        <ListSection footer={ACCOUNT_MESSAGES.deletionFooter}>
          <ListRow title="Solicitar exclusão da conta" destructive chevron={false} onPress={isDemo || !db ? undefined : () => void requestDeletion()} />
        </ListSection>
      )}
    </>
  );
}
