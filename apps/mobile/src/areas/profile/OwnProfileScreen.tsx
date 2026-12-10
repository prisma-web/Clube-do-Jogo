import { router, useLocalSearchParams } from 'expo-router';
import { audienceCode, parseAudience, type ProfileAudience } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { ProfileScreen } from './ProfileScreen';

export function OwnProfileScreen() {
  const { userId } = useApp();
  const { visao, como } = useLocalSearchParams<{ visao?: string; como?: string }>();
  const preview = visao === 'visitante' ? parseAudience(como) : null;
  if (!userId) return null;
  const change = (next: ProfileAudience | null) =>
    router.setParams(next ? { visao: 'visitante', como: audienceCode(next) } : { visao: undefined, como: undefined });
  return <ProfileScreen profileId={userId} own preview={preview} onPreviewChange={change} />;
}
