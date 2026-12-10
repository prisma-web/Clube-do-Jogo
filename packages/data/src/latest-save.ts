export type LatestSaveOutcome = { status: 'saved' } | { status: 'superseded' } | { status: 'failed'; error: unknown };

type Job = { send: () => Promise<unknown>; settle: (outcome: LatestSaveOutcome) => void };

export type LatestSave = (key: string, send: () => Promise<unknown>) => Promise<LatestSaveOutcome>;

export function createLatestSave(): LatestSave {
  const lanes = new Map<string, { next: Job | null }>();

  async function drain(key: string, lane: { next: Job | null }) {
    while (lane.next) {
      const job = lane.next;
      lane.next = null;
      try {
        await job.send();
        job.settle({ status: 'saved' });
      } catch (error) {
        job.settle(lane.next ? { status: 'superseded' } : { status: 'failed', error });
      }
    }
    lanes.delete(key);
  }

  return (key, send) =>
    new Promise<LatestSaveOutcome>((settle) => {
      const lane = lanes.get(key);
      if (lane) {
        lane.next?.settle({ status: 'superseded' });
        lane.next = { send, settle };
        return;
      }
      const fresh = { next: { send, settle } };
      lanes.set(key, fresh);
      void drain(key, fresh);
    });
}
