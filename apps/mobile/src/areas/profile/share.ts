import { Share } from 'react-native';
import { profileLabels, profileShareTitle, type LinkTarget } from '@clube-do-jogo/domain';
import { siteLink } from '@/components/route-link';
import { toast } from '@/ui/overlayStore';

export async function shareProfile(person: LinkTarget, name: string) {
  const url = siteLink('perfil', person);
  const title = profileShareTitle(name);
  try {
    await Share.share({ title, message: `${title} ${url}`, url });
  } catch {
    toast({ message: profileLabels.shareFailed, tone: 'error' });
  }
}
