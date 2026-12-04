export const MAIN_TABS = [
  { name: 'inicio', title: 'Início', route: '/(app)/(tabs)/inicio', icon: 'home' },
  { name: 'clube', title: 'Clube', route: '/(app)/(tabs)/clube', icon: 'people' },
  { name: 'jogos', title: 'Buscar', route: '/(app)/(tabs)/jogos', icon: 'search' },
  { name: 'biblioteca', title: 'Biblioteca', route: '/(app)/(tabs)/biblioteca', icon: 'library' },
] as const;

export type MainTabName = (typeof MAIN_TABS)[number]['name'];
export type MainTabRoute = (typeof MAIN_TABS)[number]['route'];

export function isMainTabRoute(route: string): route is MainTabRoute {
  return MAIN_TABS.some(tab => tab.route === route);
}
