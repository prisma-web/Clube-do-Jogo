import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { ProfileTheme } from '@/features/profile/ProfileTheme';
import { useApp } from '@/state/app-provider';

export default function MyProfileScreen() {
  const { userId } = useApp();
  return userId ? <ProfileTheme profileId={userId}><ProfileScreen profileId={userId} /></ProfileTheme> : null;
}
