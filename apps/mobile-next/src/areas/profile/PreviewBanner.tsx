import { View } from 'react-native';
import { useOwnPrivacy } from '@clube-do-jogo/client';
import { DEFAULT_ACCOUNT_PREFERENCES } from '@clube-do-jogo/data';
import { audienceCode, PROFILE_AUDIENCES, previewAudience, previewLibraryNote, profileLabels, type ProfileAudience } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { Icon, Press, Text } from '@/ui/base';

export function PreviewBanner({ audience, onChange, onLeave }: { audience: ProfileAudience; onChange: (audience: ProfileAudience) => void; onLeave: () => void }) {
  const preferences = useOwnPrivacy(true).data;
  const current = previewAudience(audience);
  const closed = preferences?.profile_locked && !audience.follower;
  return (
    <View accessibilityLabel={profileLabels.previewRegion} className="rounded-card bg-fill-3 px-3.5 py-3">
      <View className="min-h-11 flex-row items-center gap-2">
        <Icon name="eye" size={16} color="label-2" />
        <Text className="text-subhead text-label-2">{profileLabels.previewAs}</Text>
        <Press
          label={`Visitante: ${current.label}. Trocar`}
          menuOnTap
          menu={PROFILE_AUDIENCES.map((entry) => ({
            title: entry.label,
            checked: audienceCode(entry.audience) === audienceCode(audience),
            onPress: () => onChange(entry.audience),
          }))}
          className="min-h-9 shrink-0 flex-row items-center gap-1 rounded-button px-1"
        >
          <Text className="text-subhead font-semibold text-accent-text">{current.label}</Text>
          <Icon name="chevron-down" size={16} color="accent-text" />
        </Press>
        <Press label={profileLabels.previewLeave} onPress={onLeave} className="ml-auto shrink-0 rounded-button px-1 py-2">
          <Text className="text-subhead font-semibold text-accent-text">{profileLabels.previewLeave}</Text>
        </Press>
      </View>
      <Text className="pb-0.5 pl-6 text-footnote text-label-2">{closed ? profileLabels.previewClosed : current.hint}</Text>
      <Text className={`mt-1.5 pl-6 text-footnote text-label-2 ${preferences ? '' : 'opacity-0'}`}>
        {previewLibraryNote(preferences ?? DEFAULT_ACCOUNT_PREFERENCES)}{' '}
        <Text accessibilityRole="link" className="font-semibold text-accent-text" onPress={preferences ? () => go('/conta/privacidade') : undefined}>
          {profileLabels.privacy}
        </Text>
      </Text>
    </View>
  );
}
