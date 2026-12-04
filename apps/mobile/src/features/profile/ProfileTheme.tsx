import { useCallback, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GameActionsProvider } from '@/features/diary/GameActions';
import { ThemeBackdrop } from '@/features/themes';
import { useApp } from '@/state/app-provider';
import { useProfileShowcase } from '@/state/diary-queries';
import { ThemeScope, useNativeTheme, useThemeId } from '@/theme';

export function ProfileTheme({ profileId, children }: { profileId: string; children: ReactNode }) {
  const { isDemo } = useApp();
  const ownTheme = useThemeId();
  const { data, refetch } = useProfileShowcase(profileId);
  const themeId = data?.theme ?? ownTheme;

  useFocusEffect(useCallback(() => {
    if (!isDemo) void refetch({ cancelRefetch: false });
  }, [isDemo, refetch]));

  return (
    <ThemeScope themeId={themeId}>
      <ProfileSurface themed={themeId !== ownTheme}>
        <GameActionsProvider>{children}</GameActionsProvider>
      </ProfileSurface>
    </ThemeScope>
  );
}

function ProfileSurface({ themed, children }: { themed: boolean; children: ReactNode }) {
  const focused = useIsFocused();
  const { colors, isLight } = useNativeTheme();
  return (
    <View style={[styles.fill, themed && { backgroundColor: colors.background }]}>
      {themed ? <ThemeBackdrop /> : null}
      {themed && focused ? <StatusBar style={isLight ? 'dark' : 'light'} /> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
