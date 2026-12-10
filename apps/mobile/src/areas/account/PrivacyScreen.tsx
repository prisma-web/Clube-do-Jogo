import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { keys, useAccountPreferences, useClientSession, useFollowRequestCount } from '@clube-do-jogo/client';
import type { AccountPreferencesChange, LibraryVisibility } from '@clube-do-jogo/data';
import { accountLabels, DIARY_VISIBILITY_LABELS, followRequestLabels, libraryVisibilityLabels, privacyLabels, type DiaryVisibility } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Text } from '@/ui/base';
import { Switch } from '@/ui/controls';
import { ListRow, ListSection } from '@/ui/list';
import { Screen } from '@/ui/screen';
import { BlockedPeople } from './BlockedPeople';
import { PreferencesFailed } from './PreferencesFailed';
import { RowSelect } from '@/ui/select';

function optionsOf<T extends string>(labels: Readonly<Record<T, string>>) {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

const NEW_ITEMS = optionsOf<DiaryVisibility>(DIARY_VISIBILITY_LABELS);
const LIBRARY = optionsOf<LibraryVisibility>(libraryVisibilityLabels);

export function PrivacyScreen() {
  const session = useClientSession();
  const queryClient = useQueryClient();
  const { preferences, locked, loading, loadFailed, retry, update } = useAccountPreferences();
  const requests = useFollowRequestCount();
  const waiting = requests.data ?? 0;
  const hidden = { opacity: loading ? 0 : 1 };

  async function change(next: AccountPreferencesChange) {
    if (!(await update(next))) return;
    if (next.diary_visibility) queryClient.setQueryData(keys.visibility(session), next.diary_visibility);
    if (next.profile_locked !== undefined) {
      void queryClient.invalidateQueries({ queryKey: keys.diary(session) });
      void requests.refetch();
    }
  }

  return (
    <Screen title={accountLabels.privacy} back="/conta">
      {loadFailed ? <PreferencesFailed onRetry={retry} /> : null}
      <ListSection footer={privacyLabels.lockedNote}>
        <ListRow
          title={privacyLabels.locked}
          trailing={
            <View style={hidden}>
              <Switch label={privacyLabels.locked} value={preferences.profile_locked} disabled={locked || !preferences.can_lock_profile} onChange={(profile_locked) => void change({ profile_locked })} />
            </View>
          }
        />
        {waiting > 0 ? <ListRow title={followRequestLabels.title} trailing={<Text className="text-body tabular-nums text-label-2">{waiting}</Text>} onPress={() => go('/atividade')} /> : null}
      </ListSection>
      <ListSection title={privacyLabels.audience} footer={privacyLabels.notes}>
        <ListRow
          title={privacyLabels.newItems}
          trailing={
            <View style={hidden}>
              <RowSelect label={privacyLabels.newItems} disabled={locked || !preferences.can_lock_profile} value={preferences.diary_visibility} options={NEW_ITEMS} onValueChange={(diary_visibility) => void change({ diary_visibility })} />
            </View>
          }
        />
        <ListRow
          title={privacyLabels.library}
          trailing={
            <View style={hidden}>
              <RowSelect label={privacyLabels.library} disabled={locked} value={preferences.library_visibility} options={LIBRARY} onValueChange={(library_visibility) => void change({ library_visibility })} />
            </View>
          }
        />
        <ListRow title="Ver perfil como visitante" onPress={() => go('/perfil?visao=visitante')} />
      </ListSection>
      <BlockedPeople />
    </Screen>
  );
}
