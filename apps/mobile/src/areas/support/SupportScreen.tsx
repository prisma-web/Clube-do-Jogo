import { Linking, View } from 'react-native';
import { ACCOUNT_DELETION_ANCHOR, accountLabels, deletionRequestMailto, problemReportMailto, SUPPORT_EMAIL, SUPPORT_SECTIONS, supportLabels, type SupportBlock } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { useThemePref } from '@/theme';
import { Text } from '@/ui/base';
import { bounded, FEW_MAX } from '@/ui/bounded';
import { Button } from '@/ui/button';
import { Card } from '@/ui/list';
import { toast } from '@/ui/overlayStore';
import { Screen } from '@/ui/screen';
import { appDiagnostics } from './diagnostics';

function openMail(url: string) {
  void Linking.openURL(url).catch(() => toast({ message: supportLabels.mailUnavailable, tone: 'error' }));
}

function Block({ title, text, steps = [] }: SupportBlock) {
  return (
    <View className={`gap-1.5 ${title ? 'mt-2' : ''}`}>
      {title ? (
        <Text accessibilityRole="header" className="text-headline text-label">
          {title}
        </Text>
      ) : null}
      {text ? <Text className="text-body leading-relaxed text-label-2">{text}</Text> : null}
      {bounded(steps, FEW_MAX).map((step, index) => (
        <View key={step} className="flex-row gap-2">
          <Text className="min-w-5 text-body leading-relaxed text-label-2">{`${index + 1}.`}</Text>
          <Text className="min-w-0 flex-1 text-body leading-relaxed text-label-2">{step}</Text>
        </View>
      ))}
    </View>
  );
}

export function SupportScreen() {
  const { userId, isDemo } = useApp();
  const [theme] = useThemePref();
  return (
    <Screen back={userId || isDemo ? '/conta' : '/entrar'} title={accountLabels.support}>
      <Text className="text-body text-label-2">{supportLabels.intro}</Text>
      <Card>
        <View className="p-4">
          <Text className="text-footnote font-medium text-label-2">{supportLabels.email}</Text>
          <Text selectable className="mt-0.5 text-title3 text-label">
            {SUPPORT_EMAIL}
          </Text>
          <Text className="mt-2 text-subhead text-label-2">{supportLabels.codeWarning}</Text>
          <Button block className="mt-4" title={supportLabels.report} onPress={() => openMail(problemReportMailto(appDiagnostics(theme)))} />
          <Text className="mt-2 text-footnote text-label-2">{supportLabels.reportHint}</Text>
        </View>
      </Card>
      {bounded(SUPPORT_SECTIONS, FEW_MAX).map(({ id, title, blocks }) => (
        <View key={id} className="mt-4 gap-3">
          <Text accessibilityRole="header" className="text-title3 text-label">
            {title}
          </Text>
          {bounded(blocks, FEW_MAX).map((block, index) => (
            <Block key={index} {...block} />
          ))}
          {id === ACCOUNT_DELETION_ANCHOR ? <Button variant="gray" className="self-start" title={supportLabels.requestDeletion} onPress={() => openMail(deletionRequestMailto())} /> : null}
        </View>
      ))}
    </Screen>
  );
}
