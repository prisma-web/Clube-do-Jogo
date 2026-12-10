import { useLocalSearchParams } from 'expo-router';
import { GotyPage, type GotyLinkParams } from '@/areas/goty/GotyPage';

export default function Goty2026Route() {
  const params = useLocalSearchParams<{ aba?: string; tab?: string; modal?: string; item?: string; categoria?: string }>();
  const link: GotyLinkParams = { aba: params.aba, tab: params.tab, modal: params.modal, item: params.item, categoria: params.categoria };
  return <GotyPage params={link} />;
}
