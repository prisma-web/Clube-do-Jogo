import type { DataClient } from '@clube-do-jogo/data';
import { forgetDemoDiary } from './demo-diary';

export function resetDemoSession(dataClient: DataClient): void {
  dataClient.resetDemo();
  forgetDemoDiary();
}
