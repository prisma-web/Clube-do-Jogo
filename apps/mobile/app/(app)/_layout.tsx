import { Stack } from 'expo-router';
import { registroLabels } from '@clube-do-jogo/domain';
import { useApp } from '@/state/app-provider';
import { RewardsGate } from '@/features/rewards';
import { ProductUpdateGate } from '@/features/product-updates';
import { GameActionsProvider } from '@/features/diary/GameActions';
import { RatingScaleProvider } from '@/hooks/use-rating-scale';
import { AppUpdateGate } from '@/features/app-update';
import { gotyColors } from '@/features/goty';
import { useNativeTheme } from '@/theme';
import { APP_STACK_ANCHOR } from '@/lib/nav-intent';

export const unstable_settings = { anchor: APP_STACK_ANCHOR };

export default function AppGroupLayout() {
  const { userId } = useApp();
  const theme = useNativeTheme();
  const scenic = theme.scene !== 'none';

  return (
    <RatingScaleProvider>
      <GameActionsProvider>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.colors.background },
            headerTintColor: theme.colors.foreground,
            headerTitleStyle: { fontWeight: '800', fontSize: 17 },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: scenic ? 'transparent' : theme.colors.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="jogos/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="jogos/[id]/registros" options={{ title: registroLabels.section }} />
          <Stack.Screen name="anotacoes/[id]" options={{ title: 'Anotações' }} />
          <Stack.Screen name="listas/[id]" options={{ title: 'Lista' }} />
          <Stack.Screen name="atividade" options={{ title: 'Notificações' }} />
          <Stack.Screen name="biblioteca/jogos" options={{ title: 'Jogos' }} />
          <Stack.Screen name="biblioteca/diario" options={{ title: 'Diário' }} />
          <Stack.Screen name="biblioteca/listas" options={{ title: 'Listas' }} />
          <Stack.Screen name="biblioteca/anotacoes" options={{ title: 'Anotações' }} />
          <Stack.Screen name="novidades/[id]" options={{ title: 'Novidade' }} />
          <Stack.Screen name="perfil/index" options={{ headerShown: false }} />
          <Stack.Screen name="perfil/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="perfil/[id]/jogos" options={{ title: 'Jogos' }} />
          <Stack.Screen name="configuracoes" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="configuracoes/[secao]" options={{ title: 'Ajustes' }} />
          <Stack.Screen name="clube/votacao" options={{ title: 'Votação' }} />
          <Stack.Screen name="clube/conversa" options={{ title: 'Conversa' }} />
          <Stack.Screen name="clube/ciclos/index" options={{ title: 'Ciclos anteriores' }} />
          <Stack.Screen name="clube/ciclos/[month]" options={{ title: 'Ciclo' }} />
          <Stack.Screen name="retrospectiva/[year]" options={{ title: 'Retrospectiva' }} />
          <Stack.Screen name="estante" options={{ title: 'Estante do clube' }} />
          <Stack.Screen
            name="goty-2026"
            options={{
              title: 'GOTY 2026',
              headerStyle: { backgroundColor: gotyColors.stage },
              headerTintColor: gotyColors.goldBright,
              headerTitleStyle: { fontWeight: '900', color: gotyColors.textStrong },
              contentStyle: { backgroundColor: gotyColors.stage },
            }}
          />
        </Stack>
        <RewardsGate key={userId ?? 'anonymous'} />
        <ProductUpdateGate key={`product-update-${userId ?? 'anonymous'}`} />
        <AppUpdateGate />
      </GameActionsProvider>
    </RatingScaleProvider>
  );
}
