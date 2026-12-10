import { Share } from 'react-native';
import { profileLabels, profileShareTitle } from '@clube-do-jogo/domain';
import { getMobileSiteUrl } from '@/platform';
import { toast } from '@/ui/overlayStore';

const SITE = 'https://clubedojogo.prismasoft.net';

export async function shareProfile(profileId: string, name: string) {
  const url = `${getMobileSiteUrl() ?? SITE}/perfil/${encodeURIComponent(profileId)}`;
  const title = profileShareTitle(name);
  try {
    await Share.share({ title, message: `${title} ${url}`, url });
  } catch {
    toast({ message: profileLabels.shareFailed, tone: 'error' });
  }
}
