import { lazy, Suspense } from 'react';
import { Redirect } from 'expo-router';

const Gallery = __DEV__ ? lazy(() => import('@/dev/Gallery').then((module) => ({ default: module.Gallery }))) : null;

export default function DevUiRoute() {
  if (!Gallery) return <Redirect href="/inicio" />;
  return (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  );
}
