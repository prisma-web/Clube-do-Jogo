import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { useApp } from '@/state/app-provider';

export default function MyProfileScreen() {
  const { userId } = useApp();
  return userId ? <ProfileScreen profileId={userId} /> : null;
}
