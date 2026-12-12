import { View } from 'react-native';
import { LEGAL_DRAFT_NOTICE, legalDocument, otherLegalPages } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { Press, Text } from '@/ui/base';
import { EmptyState } from '@/ui/feedback';
import { Screen } from '@/ui/screen';
import { Notice } from '@/ui/form';
import { bounded, FEW_MAX } from '@/ui/bounded';

export function LegalScreen({ page }: { page: string }) {
  const { userId, isDemo } = useApp();
  const document = legalDocument(page);
  const back = userId || isDemo ? '/conta' : '/entrar';
  if (!document)
    return (
      <Screen back={back}>
        <EmptyState icon="file-text" title="Página não encontrada" message="Este documento não existe." />
      </Screen>
    );
  return (
    <Screen back={back} title={document.title}>
      <Notice tone="warning">{LEGAL_DRAFT_NOTICE}</Notice>
      <Text accessibilityRole="header" display className="text-large-title text-label">
        {document.title}
      </Text>
      {bounded(document.sections, FEW_MAX).map(([title, body]) => (
        <View key={title} className="gap-2">
          <Text accessibilityRole="header" className="text-title3 text-label">
            {title}
          </Text>
          <Text className="text-body leading-relaxed text-label-2">{body}</Text>
        </View>
      ))}
      <View className="mt-4 flex-row flex-wrap gap-x-5 border-t-hairline border-separator pt-4">
        {bounded(otherLegalPages(page), FEW_MAX).map((other) => (
          <Press key={other.page} feedback="none" label={other.title} onPress={() => go(`/legal/${other.page}`, { replace: true })} className="min-h-11 justify-center">
            <Text className="text-footnote text-label-2">{other.title}</Text>
          </Press>
        ))}
      </View>
    </Screen>
  );
}
