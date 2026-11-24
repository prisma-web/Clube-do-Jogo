// The phase 2 half of /api/push/worker (apps/web/src/app/api/push/worker/club-notifications.ts):
// due meeting reminders are claimed, per-person push jobs are sent on the configured channels
// and closed, failures go back for a retry. The database side of the same RPCs is covered by
// phase2-meetings.test.ts and phase2-conversation.test.ts; here the RPCs and senders are fakes.
//
//   npx tsx --test tests/sql/phase2-push-worker.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { runClubNotificationWorker, type ClaimedPushJob } from '../../apps/web/src/app/api/push/worker/club-notifications';

const job = (n: number, message: unknown = { title: `T${n}`, body: 'B', url: `/c/clube/encontros/${n}`, tag: `tag-${n}` }): ClaimedPushJob =>
  ({ job_id: `job-${n}`, recipient_user_id: `user-${n}`, club_id: 'club', event_key: `user:${n}`, message, attempt: 1 });

function fakeDatabase(batches: ClaimedPushJob[][], reminders = 0) {
  const calls: Array<[string, Record<string, unknown> | undefined]> = [];
  return {
    calls,
    completed: () => calls.filter(([name]) => name === 'complete_user_push_job').map(([, args]) => [args!.target_job, args!.delivered, args!.error_code]),
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push([name, args]);
      if (name === 'claim_due_meeting_reminders') return { data: reminders, error: null };
      if (name === 'claim_user_push_jobs') return { data: batches.shift() ?? [], error: null };
      return { data: 'sent', error: null };
    },
  };
}

test('claims reminders, sends each job on both channels and closes it', async () => {
  const db = fakeDatabase([[job(1), job(2)]], 3);
  const web: string[] = [];
  const native: string[] = [];
  const result = await runClubNotificationWorker({
    rpc: db.rpc,
    now: () => new Date('2026-11-24T12:00:00Z'),
    sendWeb: async (message, userId) => void web.push(`${userId}:${message.title}:${message.url}`),
    enqueueNative: async (eventKey, message, userId) => void native.push(`${eventKey}:${userId}:${message.tag}`),
  });
  assert.deepEqual(db.calls[0], ['claim_due_meeting_reminders', { as_of: '2026-11-24T12:00:00.000Z' }]);
  assert.deepEqual(web.sort(), ['user-1:T1:/c/clube/encontros/1', 'user-2:T2:/c/clube/encontros/2']);
  assert.deepEqual(native.sort(), ['user:1:user-1:tag-1', 'user:2:user-2:tag-2']);
  assert.deepEqual(db.completed().sort(), [['job-1', true, null], ['job-2', true, null]]);
  assert.deepEqual(result, { reminders: 3, jobs: { claimed: 2, delivered: 2, retried: 0 }, channels: { web: true, native: true }, errors: [] });
});

test('a failing channel sends the job back; a malformed job is closed without sending', async () => {
  const db = fakeDatabase([[job(1), job(2), job(3, { title: '', url: 'https://evil.example' })]]);
  const sent: string[] = [];
  const result = await runClubNotificationWorker({
    rpc: db.rpc,
    sendWeb: async (_message, userId) => {
      if (userId === 'user-2') throw new Error('push service unavailable');
      sent.push(userId);
    },
  });
  assert.deepEqual(sent, ['user-1']);
  assert.deepEqual(db.completed().sort(), [['job-1', true, null], ['job-2', false, 'push service unavailable'], ['job-3', true, 'invalid_message']]);
  assert.deepEqual(result.jobs, { claimed: 3, delivered: 1, retried: 1 });
  assert.deepEqual(result.channels, { web: true, native: false });
});

test('without any push channel reminders still become in-app notifications and jobs stay queued', async () => {
  const db = fakeDatabase([[job(1)]], 2);
  const result = await runClubNotificationWorker({ rpc: db.rpc });
  assert.deepEqual(db.calls.map(([name]) => name), ['claim_due_meeting_reminders']);
  assert.deepEqual(result, { reminders: 2, jobs: { claimed: 0, delivered: 0, retried: 0 }, channels: { web: false, native: false }, errors: [] });
});

test('keeps claiming full batches up to the round limit and reports database errors', async () => {
  const db = fakeDatabase([[job(1), job(2)], [job(3), job(4)], [job(5)]]);
  const result = await runClubNotificationWorker({ rpc: db.rpc, sendWeb: async () => undefined, batchSize: 2, maxBatches: 2 });
  assert.equal(result.jobs.claimed, 4, 'two rounds of two');
  const failing = await runClubNotificationWorker({
    rpc: async (name) => (name === 'claim_user_push_jobs' ? { data: null, error: { message: 'down' } } : { data: null, error: { message: 'down' } }),
    sendWeb: async () => undefined,
  });
  assert.deepEqual(failing.errors, ['claim_due_meeting_reminders', 'claim_user_push_jobs']);
});
