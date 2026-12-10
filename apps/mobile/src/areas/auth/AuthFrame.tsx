import type { ReactNode } from 'react';
import { Image, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/ui/base';

import logo from '../../../assets/brand/logo.png';

export function AuthFrame({ title, subtitle, children, footer }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-bg">
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20, paddingTop: Math.max(40, top), paddingBottom: Math.max(40, bottom + 24) }}
      >
        <View className="w-full max-w-sm">
          <View className="mb-8 items-center">
            <Image source={logo} style={{ width: 72, height: 72 }} accessibilityIgnoresInvertColors />
            <Text accessibilityRole="header" display className="mt-5 text-center text-large-title text-label">
              {title}
            </Text>
            {subtitle ? <Text className="mt-2 max-w-xs text-center text-body text-label-2">{subtitle}</Text> : null}
          </View>
          {children}
          {footer ? <View className="mt-8 items-center gap-1">{footer}</View> : null}
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}
