import { Share } from 'react-native';
import { getCanonicalProfileUrl } from '@/features/media/canonical-url';

export async function shareProfile(profileId: string) {
  const url = getCanonicalProfileUrl(profileId);
  if (!url) return;
  try {
    await Share.share({ message: url, url });
  } catch {
  }
}
