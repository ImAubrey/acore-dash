import test from 'node:test';
import assert from 'node:assert/strict';
import { drainError, readEbpfConfig, readRuntimeMetrics, relayState } from './runtimeStatus.js';

test('runtime memory excludes released pages and preserves missing measurements', () => {
  const snapshot = readRuntimeMetrics({ memstats: { Sys: 1000, HeapReleased: 250, HeapAlloc: 400, NumGC: 0 }, runtime: { memoryLimit: 0 } });
  assert.equal(snapshot.memory.used, 750);
  assert.equal(snapshot.memory.heap, 400);
  assert.equal(snapshot.memory.stack, null);
  assert.equal(snapshot.memory.gcCycles, 0);
  assert.equal(snapshot.memory.limit, 0);
  assert.equal(readRuntimeMetrics({ memstats: { Sys: 1000 } }).memory.used, null);
  assert.equal(readRuntimeMetrics({ memstats: { Sys: -1, HeapReleased: 0 } }).memory.used, null);
  assert.throws(() => readRuntimeMetrics({ error: 'unauthorized' }));
});

test('the Rust core reports process memory instead of Go memstats', () => {
  const { core, memory, relay } = readRuntimeMetrics({
    memstats: { rssBytes: 640, peakRssBytes: 930 },
    runtime: { garbageCollector: false, memoryLimit: 0, rust: { activeTasks: 12, workerThreads: 16, uptimeSeconds: 716 } },
    tcpEventRelay: { mode: 'tokio', engine: { active: 3, relayed: 9 } }
  });
  assert.deepEqual(memory, { native: true, used: 640, peak: 930, heap: null, limit: 0, tasks: 12, workers: 16, uptime: 716 });
  assert.equal(core, 'Rust');
  assert.equal(readRuntimeMetrics({ memstats: { NumGC: 0 }, runtime: {} }).core, 'Go');
  assert.equal(readRuntimeMetrics({ memstats: {} }).core, null);
  assert.equal(relayState(relay), 'enabled');
  assert.equal(relay.shards, null);
});

test('missing and unfamiliar engine modes are unknown, not disabled', () => {
  assert.equal(relayState(readRuntimeMetrics({ memstats: {} }).relay), 'unknown');
  for (const mode of ['on', 'auto(on)']) assert.equal(relayState({ mode }), 'enabled');
  for (const mode of ['off', 'auto(off: cpus=4)', 'auto(off)']) assert.equal(relayState({ mode }), 'disabled');
  assert.equal(relayState({ mode: 'meter' }), 'meter');
  assert.equal(relayState({ mode: 'next-version' }), 'unknown');
  assert.equal(relayState({ mode: 'auto(on)', failed: true }), 'error');
});

test('eBPF config availability, disabled, dry run and observer mode remain distinct', () => {
  assert.equal(readEbpfConfig(null), null);
  assert.equal(readEbpfConfig({ main: {}, foundMain: false }), null);
  assert.equal(readEbpfConfig({ main: { ebpfTproxy: { enabled: 'true' } } }), null);
  assert.equal(readEbpfConfig({ main: {} }).enabled, false);
  const data = readEbpfConfig({ main: { password: 'private', ebpfTproxy: { enabled: true, dryRun: true, observerOnly: true } } });
  assert.equal(data.enabled, true);
  assert.equal(data.dryRun, true);
  assert.equal(data.observerOnly, true);
  assert.doesNotMatch(JSON.stringify(data), /private|password/);
});

test('DNS support preserves zero counters without inventing query activity', () => {
  const idle = readRuntimeMetrics({ dnsDatagram: { queries: { total: 0, cached: 0 } } });
  assert.equal(idle.dns.queries, 0);
  assert.equal(idle.dns.cached, 0);
  assert.equal(idle.dns.forwarded, null);
  assert.equal(readRuntimeMetrics({ memstats: {} }).dns, null);
  assert.equal(readRuntimeMetrics({ memstats: {}, dnsDatagram: {} }).dns, null);
});

test('handover progress is scoped to old generations and never guesses a baseline', () => {
  const rows = (handover) => readRuntimeMetrics({ memstats: {}, handover }).handover;
  assert.deepEqual(rows(null), []);
  const old = { name: 'g3', state: 'draining', remaining: 1, initial: 31000, deadline: '2026-12-22T01:00:00Z' };
  const progress = rows([old, { ...old, name: 'g4', state: 'yielded', remaining: 30, initial: 40 },
    { ...old, state: 'front' }, { ...old, remaining: -1 }, {}, null]);
  assert.deepEqual(progress.map((item) => item.percent), [99, 25]);
  assert.equal(rows([{ ...old, remaining: 0 }])[0].percent, 100);
  // A rollback needs the generation in probation, whatever the core says.
  assert.deepEqual(rows([{ ...old, endable: true }, { ...old, state: 'yielded', endable: true }]).map((item) => item.endable), [true, false]);
  assert.equal(rows([{ ...old, remaining: 9, initial: 8 }])[0].percent, null);
  const [unknown] = rows([{ ...old, initial: undefined, deadline: 'invalid', private: 'ignored' }]);
  assert.deepEqual(unknown, { name: 'g3', state: 'draining', remaining: 1, initial: null, percent: null, deadline: null, endable: false });
});

test('drain errors show the reason the core gives', () => {
  assert.equal(drainError(new Error('{"error":"drain failed","detail":"the keeper did not answer"}')), 'the keeper did not answer');
  assert.equal(drainError(new Error('Bad Gateway')), 'Bad Gateway');
});
