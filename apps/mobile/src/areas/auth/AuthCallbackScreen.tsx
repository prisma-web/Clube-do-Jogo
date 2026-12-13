import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { authLinkFailureReason, authLinkProblem, type AuthLinkProblem } from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { getMobileCf, getMobileSiteUrl, getMobileSupabaseClient } from '@/platform';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Screen } from '@/ui/screen';
import { useColor } from '@/theme';
import { callbackStep, signedOutTarget } from './callback';
import { rememberNext } from './links';
import { redeemGoogleCode, redeemOnce } from './pkce';
import { bounded, FEW_MAX } from '@/ui/bounded';

export function AuthCallbackScreen() {
  const params = useLocalSearchParams();
  const { ready, userId, mfaChallenge } = useApp();
  const [arrival, setArrival] = useState<{ target: string; signedIn: boolean } | null>(null);
  const [problem, setProblem] = useState<AuthLinkProblem | null>(null);
  const started = useRef(false);
  const spinner = useColor('label-3');

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const step = callbackStep(params, getMobileSiteUrl());
      const cf = getMobileCf();
      if (cf) {
        if (step.kind !== 'exchange') return setProblem(authLinkProblem({ reason: step.kind === 'fail' ? step.reason : null, google: true }));
        const failure = await redeemGoogleCode(step.code, (code, verifier) => cf.auth.exchangeCode(code, verifier));
        if (failure) return setProblem(authLinkProblem({ reason: failure.code, google: true }));
        return setArrival({ target: step.target, signedIn: true });
      }
      if (step.kind === 'fail') return setProblem(authLinkProblem({ reason: step.reason, type: step.type }));
      if (step.kind === 'open') return setArrival({ target: step.target, signedIn: false });
      const supabase = getMobileSupabaseClient();
      if (!supabase) return setProblem(authLinkProblem({ reason: 'invalid_link', type: step.type }));
      const error = await redeemOnce(step.code, async () => {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(step.code);
        return exchangeError ? { code: exchangeError.code ?? '' } : null;
      });
      if (error) return setProblem(authLinkProblem({ reason: authLinkFailureReason(error.code), type: step.type }));
      setArrival({ target: step.target, signedIn: true });
    })().catch(() => setProblem(authLinkProblem({ reason: 'invalid_link', type: null, google: Boolean(getMobileCf()) })));
  }, [params]);

  useEffect(() => {
    if (!arrival || !ready) return;
    if (mfaChallenge) rememberNext(arrival.target);
    else if (userId) go(arrival.target, { replace: true });
    else if (!arrival.signedIn) go(signedOutTarget(arrival.target), { replace: true });
  }, [arrival, ready, userId, mfaChallenge]);

  if (problem)
    return (
      <Screen back="/entrar">
        <View className="gap-4 pt-4">
          <Text accessibilityRole="header" display className="text-title1 text-label">
            {problem.title}
          </Text>
          <Text className="text-body text-label-2">{problem.detail}</Text>
          <View className="flex-row flex-wrap gap-x-6 gap-y-2">
            {bounded(problem.actions, FEW_MAX).map((action) => (
              <Button key={action.href} title={action.label} variant="plain" onPress={() => go(action.href, { replace: true })} />
            ))}
          </View>
        </View>
      </Screen>
    );
  return (
    <View accessibilityLabel="Entrando" className="flex-1 items-center justify-center bg-bg">
      <ActivityIndicator color={spinner} />
    </View>
  );
}
