import assert from 'node:assert/strict';
import test from 'node:test';
import { pollReloadTask, reloadResultMessage, reloadTaskId, settleReload } from './reloadTask.js';

const job = { id: reloadTaskId(42), base: '/a', mode: 'hotReload', targets: ['all'], revision: 1 };
const done = { id: 42, mode: job.mode, ok: true, inProgress: false };
function clock(timeout = 120000) {
  let time = 0;
  return { timeout, now: () => time, sleep: async ms => { time += ms; } };
}

function record() {
  const saved = new Map();
  const cleared = [];
  return {
    saved, cleared,
    clearHotReloadPending: (targets, base) => cleared.push({ targets, base }),
    pendingRevision: () => 1,
    recordReload: (base, task) => saved.set(base, task)
  };
}

test('an interrupted or timed out check remains pending, rechecking the same ID can confirm it', async () => {
  for (const read of [async () => null, async () => { throw new Error('interrupted'); },
    async () => ({ ...done, inProgress: true })]) {
    const state = record();
    const result = await pollReloadTask(job, read, clock(3000));
    assert.equal(result.state, 'unknown');
    assert.match(reloadResultMessage(job, result), /unknown/);
    settleReload(job, result, state);
    assert.deepEqual(state.cleared, []);
    const retry = state.saved.get('/a');
    const confirmed = await pollReloadTask(retry, async (base, id) => {
      assert.equal(base, '/a');
      assert.equal(id, '42');
      return done;
    });
    assert.equal(confirmed.state, 'success');
    settleReload(retry, confirmed, state);
    assert.deepEqual(state.cleared, [{ targets: ['all'], base: '/a' }]);
    assert.equal(state.saved.get('/a'), null);
  }
});

test('wrong IDs, missing fields, wrong modes and missing task IDs cannot clear pending edits', async () => {
  for (const task of [{ ...done, id: 43 }, { ...done, mode: 'restart' },
    { id: 42, ok: true }, { id: 42, inProgress: false }, { ...done, ok: 'false' }, { ...done, id: null }]) {
    const result = await pollReloadTask(job, async () => task, clock());
    assert.equal(result.state, 'unknown');
    const state = record();
    settleReload(job, result, state);
    assert.deepEqual(state.cleared, []);
  }
  let calls = 0;
  for (const id of [undefined, null, '', {}, true]) {
    const result = await pollReloadTask({ ...job, id: reloadTaskId(id) }, () => ++calls, clock());
    assert.equal(result.state, 'unknown');
  }
  assert.equal(calls, 0);
});

test('a stalled request is aborted and a late success cannot beat the deadline', async () => {
  let signal;
  const result = await pollReloadTask(job, (_base, _id, current) => {
    signal = current;
    return new Promise(() => {});
  }, { timeout: 10 });
  assert.equal(signal.aborted, true);
  assert.equal(result.state, 'unknown');
  const time = clock(1000);
  assert.equal((await pollReloadTask(job, async () => {
    await time.sleep(1001);
    return done;
  }, time)).state, 'unknown');
});

test('rollback, failure and restart requirements never confirm application', async () => {
  for (const task of [{ ...done, ok: false }, { ...done, rolledBack: true, rollbackOk: true },
    { ...done, rolledBack: true, rollbackError: 'restore failed' }, { ...done, error: 'apply failed' }]) {
    const result = await pollReloadTask(job, async () => task, clock());
    assert.equal(result.state, 'failed');
    assert.match(reloadResultMessage(job, result), /failed/);
    const state = record();
    settleReload(job, result, state);
    assert.deepEqual(state.cleared, []);
  }
  const restart = await pollReloadTask({ ...job, needsRestart: true }, async () => done);
  assert.equal(restart.state, 'restart');
});

test('in-progress ok=true is not final and the old result never clears a newer save', async () => {
  const queue = [{ ...done, inProgress: true }, null, done];
  const result = await pollReloadTask(job, async () => queue.shift(), clock());
  assert.equal(result.state, 'success');
  assert.equal(queue.length, 0);
  const state = record();
  settleReload(job, result, { ...state, pendingRevision: () => 2 });
  assert.deepEqual(state.cleared, []);
});
