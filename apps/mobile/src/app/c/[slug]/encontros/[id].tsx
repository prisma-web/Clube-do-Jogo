import { useLocalSearchParams } from 'expo-router';
import { meetingTabOf } from '@clube-do-jogo/domain';
import { MeetingPage } from '@/areas/club-admin/MeetingPage';
import { ClubRoute } from '@/areas/club-admin/pieces';
import { MeetingConversationPage } from '@/areas/club/MeetingConversationPage';

export default function CSlugEncontrosIdRoute() {
  const { slug, id, aba } = useLocalSearchParams<{ slug: string; id: string; aba?: string }>();
  return (
    <ClubRoute slug={slug}>
      {(club) =>
        meetingTabOf(aba) === 'conversa' ? <MeetingConversationPage key={`${club.id}:${id}`} club={club} meetingId={id ?? ''} /> : <MeetingPage key={`${club.id}:${id}`} club={club} meetingId={id ?? ''} />
      }
    </ClubRoute>
  );
}
