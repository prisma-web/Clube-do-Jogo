import { Stack } from 'expo-router';
import { ProductUpdatesPage } from '@/areas/home/ProductUpdatesPage';

export default function NovidadesRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ProductUpdatesPage />
    </>
  );
}
