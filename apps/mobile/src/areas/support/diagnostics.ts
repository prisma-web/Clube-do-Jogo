import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as Updates from 'expo-updates';
import { appDistribution, type SupportDiagnostics } from '@clube-do-jogo/domain';

export function appDiagnostics(theme: string): SupportDiagnostics {
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const build = `App ${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`;
  const origin = Platform.OS === 'android' ? [appDistribution(process.env.EXPO_PUBLIC_DISTRIBUTION)] : [];
  const update = Updates.updateId ? [`atualização ${Updates.updateId}`] : [];
  const channel = Updates.channel ? [`canal ${Updates.channel}`] : [];
  return {
    version: [build, ...origin, ...channel, ...update].join(', '),
    system: `${Device.osName ?? Platform.OS} ${Device.osVersion ?? Platform.Version}`,
    device: Device.modelName,
    theme,
    language: locale,
    timeZone,
    openedAt: new Date().toISOString(),
  };
}
