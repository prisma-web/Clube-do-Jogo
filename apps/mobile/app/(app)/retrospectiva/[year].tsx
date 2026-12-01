import { useLocalSearchParams } from 'expo-router';
import { parseRetrospectiveView, RetrospectiveExperience } from '@/features/retrospective';

export default function RetrospectiveScreen() {
  const { year, modo, membro, comparar } = useLocalSearchParams<{ year?: string; modo?: string; membro?: string; comparar?: string }>();
  const parsedYear = Number(year);
  return (
    <RetrospectiveExperience
      key={`${year ?? ''}-${modo ?? ''}-${membro ?? ''}-${comparar ?? ''}`}
      initialYear={Number.isInteger(parsedYear) && parsedYear > 0 ? parsedYear : undefined}
      initialScope={parseRetrospectiveView(modo) ?? (membro || comparar ? 'personal' : undefined)}
      initialMemberId={membro || undefined}
      initialCompare={comparar || undefined}
    />
  );
}
