/// <reference types="node" />
import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';
import themeFonts from './src/theme/theme-fonts.generated.json';

const variant = process.env.APP_VARIANT ?? 'development';
const isDistributed = variant === 'preview' || variant === 'production';
const applicationId = process.env.EXPO_APPLICATION_ID || 'com.clubedojogo.mobile.next';
const localHttp = process.env.EXPO_LOCAL_HTTP === '1';

function webcredentialsHost(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.port || !parsed.hostname.includes('.')) return null;
    return parsed.hostname;
  } catch {
    return null;
  }
}

const siteHost = webcredentialsHost(process.env.EXPO_PUBLIC_SITE_URL) ?? 'clube-do-jogo-coral.vercel.app';
const DEFAULT_VERSION = '0.1.0';

function parseVersion(raw: string): { version: string; versionCode: number } | null {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(raw);
  if (!match) return null;
  const [major, minor, patch] = match.slice(1).map(Number);
  return { version: raw, versionCode: major * 10000 + minor * 100 + patch };
}

if (!['development', 'preview', 'production'].includes(variant)) throw new Error('APP_VARIANT deve ser development, preview ou production.');
if (isDistributed && !process.env.EXPO_APPLICATION_ID) throw new Error('Defina EXPO_APPLICATION_ID antes de gerar preview ou produção.');
if (isDistributed && localHttp) throw new Error('EXPO_LOCAL_HTTP só pode ser usado na variante development.');

const requestedVersion = parseVersion(process.env.APP_VERSION || DEFAULT_VERSION);
if (isDistributed && !requestedVersion) throw new Error(`APP_VERSION deve ser X.Y.Z com minor e patch abaixo de 100; recebido "${process.env.APP_VERSION}".`);
const { version, versionCode } = requestedVersion ?? parseVersion(DEFAULT_VERSION)!;
const iosBuildNumber = process.env.IOS_BUILD_NUMBER || '1';
if (!/^[1-9]\d{0,8}$/.test(iosBuildNumber)) throw new Error(`IOS_BUILD_NUMBER deve ser um inteiro positivo; recebido "${iosBuildNumber}".`);
const apkUpdates = variant === 'production' ? { repo: 'prisma-web/Clube-do-Jogo' } : null;
const productUpdatesReleases = variant === 'development' ? process.env.EXPO_PRODUCT_UPDATES_RELEASES_URL : undefined;
const productUpdates = productUpdatesReleases ? { releases: productUpdatesReleases } : null;

const pushProjectId = process.env.EXPO_PROJECT_ID?.trim().toLowerCase() || null;
if (pushProjectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pushProjectId)) {
  throw new Error(`EXPO_PROJECT_ID deve ser o UUID do projeto no expo.dev; recebido "${pushProjectId}".`);
}
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim() || null;
if (googleServicesFile && !existsSync(googleServicesFile)) throw new Error(`GOOGLE_SERVICES_JSON aponta para um arquivo que não existe: ${googleServicesFile}`);
const eas = pushProjectId ? { projectId: pushProjectId } : null;

const fonts = Object.values(themeFonts as Record<string, { family: string; files: Record<string, string> }>).map(({ family, files }) => ({
  fontFamily: family,
  fontDefinitions: Object.entries(files).map(([weight, file]) => ({ weight: Number(weight), path: `./assets/fonts/${file}` })),
}));

const config: ExpoConfig = {
  name: isDistributed ? 'Clube do Jogo' : 'Clube do Jogo Next',
  slug: 'clube-do-jogo',
  version,
  scheme: isDistributed ? 'clubedojogo' : 'clubedojogo-next',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  runtimeVersion: { policy: 'fingerprint' },
  updates: { enabled: false },
  ios: {
    supportsTablet: true,
    bundleIdentifier: applicationId,
    buildNumber: iosBuildNumber,
    config: { usesNonExemptEncryption: false },
    associatedDomains: [`webcredentials:${siteHost}`],
  },
  android: {
    package: applicationId,
    allowBackup: false,
    versionCode,
    adaptiveIcon: {
      foregroundImage: './assets/brand/adaptive-foreground.png',
      backgroundImage: './assets/brand/adaptive-background.png',
      monochromeImage: './assets/brand/adaptive-monochrome.png',
      backgroundColor: '#36354c',
    },
    predictiveBackGestureEnabled: false,
    ...(googleServicesFile && { googleServicesFile }),
    ...(apkUpdates && { permissions: ['android.permission.REQUEST_INSTALL_PACKAGES'] }),
  },
  plugins: [
    'expo-router',
    'expo-image',
    'expo-status-bar',
    ['expo-dev-client', { addGeneratedScheme: !isDistributed }],
    './plugins/withReleaseSigning',
    './plugins/withNetworkTimeouts',
    './plugins/withQuickSlide',
    ['expo-build-properties', { android: { usesCleartextTraffic: localHttp } }],
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false, enableBackgroundRecording: false }],
    ['expo-notifications', { mode: isDistributed ? 'production' : 'development', icon: './assets/brand/notification.png', defaultChannel: 'default', color: '#f5f5f7', enableBackgroundRemoteNotifications: false }],
    ['expo-image-picker', { photosPermission: 'Escolha imagens para suas anotações privadas.', cameraPermission: false, microphonePermission: false }],
    ['expo-font', { android: { fonts }, ios: { fonts: fonts.flatMap((f) => f.fontDefinitions.map((d) => d.path)) } }],
    ['expo-navigation-bar', { enforceContrast: false }],
    'expo-web-browser',
    ['expo-splash-screen', { backgroundColor: '#0a0a0e', image: './assets/brand/logo.png', imageWidth: 140 }],
    ['expo-secure-store', { faceIDPermission: false }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  ...((apkUpdates || productUpdates || eas) && {
    extra: { ...(apkUpdates && { apkUpdates }), ...(productUpdates && { productUpdates }), ...(eas && { eas }) },
  }),
};

export default config;
