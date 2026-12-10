import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import {
  authLinkDefaultTarget,
  authLinkFailureReason,
  authLinkProblem,
  authRedirectTarget,
  isEmailLinkType,
  type AuthLinkProblem,
} from '@clube-do-jogo/domain';
import { useApp } from '@/boot/app-provider';
import { go } from '@/lib/nav';
import { getMobileSiteUrl, getMobileSupabaseClient } from '@/platform';
import { Text } from '@/ui/base';
import { Button } from '@/ui/button';
import { Screen } from '@/ui/screen';
import { useColor } from '@/theme';
import { rememberNext } from './links';

type Params = Partial<Record<'code' | 'token_hash' | 'type' | 'next' | 'error' | 'error_code' | 'message', string>>;

const pending = new Map<string, Promise<{ error: { code?: string } | null; session: boolean }>>();

function once(key: string, run: () => Promise<{ error: { code?: string } | null; session: boolean }>) {
  const existing = pending.get(key);
  if (existing) return existing;
  const started = run();
  pending.set(key, started);
  return started;
}

function withParam(path: string, name: string, value: string) {
  const url = new URL(path, 'https://clube.invalid');
  url.searchParams.set(name, value);
  return url.pathname + url.search + url.hash;
}

export function AuthCallbackScreen() {
  const params = useLocalSearchParams<Params>();
  const { userId, mfaChallenge } = useApp();
  const [target, setTarget] = useState<string | null>(null);
  const [problem, setProblem] = useState<AuthLinkProblem | null>(null);
  const started = useRef(false);
  const spinner = useColor('label-3');

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const type = params.type ?? null;
    const next = authRedirectTarget(params.next, getMobileSiteUrl() ?? 'https://clube.invalid', authLinkDefaultTarget(type));
    const fail = (reason: string) => setProblem(authLinkProblem({ reason, type: isEmailLinkType(type) ? type : null }));
    const supabase = getMobileSupabaseClient();
    void (async () => {
      if (params.token_hash) {
        if (!isEmailLinkType(type) || !supabase) return fail('invalid_link');
        const tokenHash = params.token_hash;
        const result = await once(tokenHash, async () => {
          const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
          return { error, session: !!data.session };
        });
        if (result.error) return fail(result.error.code || 'invalid_link');
        if (type === 'recovery') return setTarget(withParam(next, 'senha', 'nova'));
        if (type === 'email_change') return setTarget(withParam(next, 'email', result.session ? 'confirmado' : 'pendente'));
        return setTarget(next);
      }
      if (params.code) {
        if (!supabase) return fail('invalid_link');
        const code = params.code;
        const result = await once(code, async () => {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          return { error, session: !!data.session };
        });
        return result.error ? fail(authLinkFailureReason(result.error.code)) : setTarget(next);
      }
      const errorCode = params.error_code || params.error;
      if (errorCode) return fail(errorCode);
      if (params.message) return setTarget(withParam(next, 'email', 'pendente'));
      return fail('invalid_link');
    })().catch(() => fail('invalid_link'));
  }, [params]);

  useEffect(() => {
    if (!target) return;
    if (mfaChallenge) rememberNext(target);
    else if (userId) go(target, { replace: true });
  }, [target, userId, mfaChallenge]);

  if (problem)
    return (
      <Screen back="/entrar">
        <View className="gap-4 pt-4">
          <Text accessibilityRole="header" display className="text-title1 text-label">
            {problem.title}
          </Text>
          <Text className="text-body text-label-2">{problem.detail}</Text>
          <View className="flex-row flex-wrap gap-x-6 gap-y-2">
            {problem.actions.map((action) => (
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
