import { useLocalSearchParams } from 'expo-router';
import { WithTabBar } from '@/components/TabBar';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { useApp } from '@/state/app-provider';

export default function MemberProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useApp();
  const profileId = String(id);
  const screen = <ProfileScreen key={profileId} profileId={profileId} />;
  return profileId === userId ? screen : <WithTabBar>{screen}</WithTabBar>;
}
