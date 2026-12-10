export interface LatestWrite<V> {
  value: V;
  current: () => V;
  show: (value: V) => void;
  send: () => PromiseLike<unknown>;
  onSaved?: () => void;
  onRolledBack?: () => void;
  onError: (error: unknown) => void;
}

interface Slot {
  token: number;
  confirmed: unknown;
}

function resultError(result: unknown): unknown {
  return result && typeof result === 'object' && 'error' in result ? (result as { error?: unknown }).error : null;
}

export function createLatestWrites() {
  const chains = new Map<string, Promise<unknown>>();
  const slots = new Map<string, Slot>();

  function serial<T>(id: string, task: () => Promise<T>): Promise<T> {
    const next = (chains.get(id) ?? Promise.resolve()).catch(() => undefined).then(task);
    chains.set(id, next);
    void next
      .catch(() => undefined)
      .finally(() => {
        if (chains.get(id) === next) chains.delete(id);
      });
    return next;
  }

  function write<V>(id: string, input: LatestWrite<V>): Promise<boolean> {
    const slot = slots.get(id) ?? { token: 0, confirmed: input.current() };
    slots.set(id, slot);
    const token = ++slot.token;
    input.show(input.value);
    return serial(id, async () => {
      if (slot.token !== token) return true;
      try {
        const error = resultError(await input.send());
        if (error) throw error;
        slot.confirmed = input.value;
        if (slot.token === token) {
          slots.delete(id);
          input.onSaved?.();
        }
        return true;
      } catch (error) {
        if (slot.token === token) {
          slots.delete(id);
          input.show(slot.confirmed as V);
          input.onRolledBack?.();
        }
        input.onError(error);
        return false;
      }
    });
  }

  return { write, pending: (id: string) => slots.has(id) };
}

export type LatestWrites = ReturnType<typeof createLatestWrites>;
