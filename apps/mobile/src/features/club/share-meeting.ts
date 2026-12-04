import { Share } from 'react-native';
import { getCanonicalMeetingUrl } from '@/features/media/canonical-url';

export async function shareMeeting(clubSlug: string, meetingId: string) {
  const url = getCanonicalMeetingUrl(clubSlug, meetingId);
  if (!url) return;
  try {
    await Share.share({ message: url, url });
  } catch {
  }
}
