import { View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { EmailCodeSignIn } from '@clube-do-jogo/client';
import { EMAIL_CODE_SIGN_IN, emailCodeResendLabel, SUPPORT_PATH, supportLabels } from '@clube-do-jogo/domain';
import { go } from '@/lib/nav';
import { useBackClose } from '@/ui/back-close';
import { Button } from '@/ui/button';
import { TextField } from '@/ui/fields';
import { Notice } from '@/ui/form';
import { AuthFrame } from './AuthFrame';

export function EmailCodeSteps({ flow }: { flow: EmailCodeSignIn }) {
  const busy = flow.busy !== null;
  useBackClose(useIsFocused(), () => {
    if (!busy) flow.back();
  });
  if (flow.step === 'code')
    return (
      <AuthFrame key="code" title={EMAIL_CODE_SIGN_IN.codeTitle} subtitle={flow.codeMessage}>
        <View className="gap-4">
          {flow.limitedMessage ? <Notice tone="warning">{flow.limitedMessage}</Notice> : null}
          <TextField
            label={EMAIL_CODE_SIGN_IN.codeLabel}
            value={flow.code}
            onChangeText={flow.setCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            autoFocus
            textAlign="center"
            returnKeyType="done"
            onSubmitEditing={() => void flow.verify()}
          />
          <Button title={EMAIL_CODE_SIGN_IN.verify} size="lg" block loading={flow.busy === 'verify'} disabled={busy || !flow.codeReady} onPress={() => void flow.verify()} />
          {flow.error ? <Notice tone="error">{flow.error}</Notice> : null}
          <View>
            <Button
              title={emailCodeResendLabel(flow.secondsToResend)}
              variant="plain"
              block
              loading={flow.busy === 'send'}
              disabled={busy || flow.secondsToResend > 0}
              onPress={() => void flow.send()}
            />
            <Button title={EMAIL_CODE_SIGN_IN.otherEmail} variant="plain" block disabled={busy} onPress={flow.back} />
            <Button title={supportLabels.codeMissing} variant="plain" block onPress={() => go(SUPPORT_PATH)} />
          </View>
        </View>
      </AuthFrame>
    );
  return (
    <AuthFrame key="email" title={EMAIL_CODE_SIGN_IN.emailTitle} subtitle={EMAIL_CODE_SIGN_IN.emailSubtitle}>
      <View className="gap-4">
        <TextField
          label="E-mail"
          hint={EMAIL_CODE_SIGN_IN.emailHint}
          value={flow.email}
          onChangeText={flow.setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          placeholder="voce@exemplo.com"
          autoFocus
          returnKeyType="send"
          onSubmitEditing={() => void flow.send()}
        />
        <Button title={EMAIL_CODE_SIGN_IN.send} size="lg" block loading={flow.busy === 'send'} disabled={busy || !flow.email.trim()} onPress={() => void flow.send()} />
        {flow.error ? <Notice tone="error">{flow.error}</Notice> : null}
        <Button title={EMAIL_CODE_SIGN_IN.back} variant="plain" block disabled={busy} onPress={flow.back} />
      </View>
    </AuthFrame>
  );
}
