import { Redirect, useLocalSearchParams, type Href } from 'expo-router';
import { libraryHref, libraryHrefForPath } from '@clube-do-jogo/domain';

export default function LegacyLibraryRoute() {
  const params = useLocalSearchParams<Record<string, string>>();
  return <Redirect href={(libraryHrefForPath('/biblioteca/anotacoes', params) ?? libraryHref()) as Href} />;
}
