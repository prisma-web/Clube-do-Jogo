import { TrueSheet } from '@lodev09/react-native-true-sheet';

export function sheetInProgress(): boolean {
  const mounted: unknown = Reflect.get(TrueSheet, 'mountedInstances');
  if (!(mounted instanceof Set)) return false;
  for (const sheet of mounted as Set<object>) {
    if (Reflect.get(sheet, 'isPresented') || Reflect.get(sheet, 'isPresenting')) return true;
  }
  return false;
}
