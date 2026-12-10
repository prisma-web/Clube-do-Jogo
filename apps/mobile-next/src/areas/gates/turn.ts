import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Keyboard } from 'react-native';
import { nextAutoModalHolder, type AutoModal } from '@clube-do-jogo/domain';
import { alertBox, menuBox, popoverBox } from '@/ui/overlayStore';
import { sheetInProgress } from './sheet-presence';

const wanting = new Set<AutoModal>();
const listeners = new Set<() => void>();
let holder: AutoModal | null = null;

function settle() {
  holder = nextAutoModalHolder(holder, wanting);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const getHolder = () => holder;

const busy = () => AppState.currentState !== 'active' || Keyboard.isVisible() || Boolean(alertBox.get()?.open || menuBox.get()?.open || popoverBox.get()?.open) || sheetInProgress();

const CHECK_MS = 400;

function useCalm(watch: boolean): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    if (!watch) return;
    let quiet = 0;
    const timer = setInterval(() => {
      quiet = busy() ? 0 : quiet + 1;
      setCalm(quiet >= 2);
    }, CHECK_MS);
    return () => {
      clearInterval(timer);
      setCalm(false);
    };
  }, [watch]);
  return watch && calm;
}

export function useGateTurn(modal: AutoModal, pending: boolean): boolean {
  const current = useSyncExternalStore(subscribe, getHolder, getHolder);
  const mine = current === modal;
  const calm = useCalm(pending && !mine);
  const wants = pending && (mine || calm);
  useEffect(() => {
    if (!wants) return;
    wanting.add(modal);
    settle();
    return () => {
      wanting.delete(modal);
      settle();
    };
  }, [modal, wants]);
  return mine && pending;
}
