import { Redirect, type Href } from 'expo-router';
import { resolvePath } from '@/lib/nav';

export default function EstanteRoute() {
  return <Redirect href={resolvePath('/estante') as Href} />;
}
