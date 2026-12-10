import { setToolsButtonVisible } from 'expo-dev-client';

if (__DEV__ && process.env.EXPO_PUBLIC_DEV_TOOLS_BUTTON !== 'true') setToolsButtonVisible(false);
