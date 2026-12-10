import { useLocalSearchParams } from 'expo-router';
import { InvitePage } from '@/areas/club-admin/InvitePage';

export default function ConviteTokenRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  return <InvitePage key={token} token={token ?? ''} />;
}
