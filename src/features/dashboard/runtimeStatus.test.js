import test from 'node:test';
import assert from 'node:assert/strict';
import { readEbpfConfig, readRuntimeMetrics, relayState } from './runtimeStatus.js';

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
