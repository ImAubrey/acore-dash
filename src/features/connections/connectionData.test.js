import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
  esbuild: { jsx: 'automatic' }, logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom'
});
after(() => server.close());
const load = (path) => server.ssrLoadModule(`/src/features/${path}`);
const { createConnectionLog, recordConnections } = await load('connections/connectionLog.js');
const { measureConnectionRates } = await load('connections/connectionRates.js');
const { sortConnections, toggleColumn } = await load('connections/connectionOrder.js');
const { measureTagTraffic } = await load('connections/tagTraffic.js');
const { averageThroughput, countTopSources, summarizeTraffic } = await load('dashboard/dashboardMetrics.js');
const { getConnectionRateKey, normalizeUiState } = await server.ssrLoadModule('/src/dashboardShared.jsx');

const flow = (id, upload = 0, download = 0, extra = {}) => ({ id, upload, download, metadata: {}, ...extra });
const group = (id, details, extra = {}) => ({
  id, metadata: { host: `${id}.example`, sourceIP: '192.0.2.1' }, connectionCount: details.length, details, ...extra
});

test('a flow that is gone from the next snapshot moves to the closed list', () => {
  const start = Date.now();
  const first = recordConnections(createConnectionLog(), { connections: [group('a', [flow('1', 10, 20), flow('2')])] }, start);
  assert.deepEqual(first.closed, []);
  const second = recordConnections(first, { connections: [group('a', [flow('2')])] }, start + 1000);
  assert.equal(second.closed.length, 1);
  const [closed] = second.closed;
  assert.deepEqual([closed.upload, closed.download, closed.details[0].id], [10, 20, '1']);
  assert.equal(closed.metadata.host, 'a.example');
  assert.equal(closed.closedAt, new Date(start + 1000).toISOString());
  const third = recordConnections(second, { connections: [group('a', [flow('2')])] }, start + 2000);
  assert.equal(third.closed, second.closed, 'an unchanged list keeps its identity');
  assert.equal(recordConnections(third, { connections: [] }, start + 3000).closed.length, 2);
});

test('throughput comes from the core, or else from the totals of two snapshots', () => {
  const start = Date.now();
  const reported = recordConnections(createConnectionLog(), {
    connections: [group('a', [flow('1', 100, 100)])], uploadRate: 7, downloadRate: 9
  }, start);
  assert.deepEqual([reported.samples[0].up, reported.samples[0].down], [7, 9]);

  let log = recordConnections(createConnectionLog(), { connections: [group('a', [flow('1', 100, 500)])] }, start);
  assert.deepEqual([log.samples[0].up, log.samples[0].down], [0, 0], 'the first snapshot is no traffic burst');
  log = recordConnections(log, { connections: [group('a', [flow('1', 300, 900), flow('2', 9999, 9999)])] }, start + 2000);
  assert.deepEqual([log.samples[1].up, log.samples[1].down, log.samples[1].sessions], [100, 200, 2]);
});

test('group rates are measured, and spread over flows that report none', () => {
  const groups = (upload) => [group('a', [flow('1', upload), flow('2', 0)], { upload })];
  const first = measureConnectionRates(groups(1000), undefined, 1000);
  assert.equal(first.connRates.get(getConnectionRateKey(groups(0)[0])).upload, 0);
  const second = measureConnectionRates(groups(3000), first, 2000);
  assert.equal(second.connRates.get(getConnectionRateKey(groups(0)[0])).upload, 2000);
  assert.deepEqual([...second.detailRates.values()].map((rate) => rate.upload), [2000, 0]);

  const silent = [group('b', [flow('1', 300), flow('2', 100)], { uploadRate: 40 })];
  const spread = [...measureConnectionRates(silent).detailRates.values()].map((rate) => rate.upload);
  assert.deepEqual(spread, [30, 10]);
});

test('sorting goes by rates while live and by volume once closed, flows included', () => {
  const groups = [group('a', [flow('1', 1), flow('2', 5)], { upload: 6 }), group('b', [flow('3', 9)], { upload: 9 })];
  const ids = (list) => list.map((conn) => [conn.id, conn.details.map((detail) => detail.id).join()]);
  assert.equal(sortConnections(groups, { key: 'default', dir: 'desc' }), groups);
  assert.deepEqual(ids(sortConnections(groups, { key: 'upload', dir: 'desc' })), [['b', '3'], ['a', '2,1']]);
  const rates = measureConnectionRates([
    { ...groups[0], uploadRate: 50, details: [flow('1', 1, 0, { uploadRate: 50 }), flow('2', 5)] },
    { ...groups[1], uploadRate: 2 }
  ]);
  assert.deepEqual(ids(sortConnections(groups, { key: 'upload', dir: 'desc' }, rates)), [['a', '1,2'], ['b', '3']]);
  assert.deepEqual(ids(sortConnections(groups, { key: 'destination', dir: 'desc' })).map(([id]) => id), ['b', 'a']);
});

test('a column is switched off and on, and the last one stays', () => {
  assert.deepEqual([...toggleColumn(new Set(['outbound', 'upload']), 'upload')], ['outbound']);
  assert.deepEqual([...toggleColumn(new Set(['outbound']), 'upload')], ['outbound', 'upload']);
  const last = new Set(['outbound']);
  assert.equal(toggleColumn(last, 'outbound'), last);
});

test('stored columns that are lines of one column now show that column', () => {
  const read = (detailColumns) => normalizeUiState({ state: { connections: { detailColumns } } }).detailColumns;
  assert.deepEqual(read(['source', 'outbound', 'rule', 'upload', 'download']), ['source', 'outbound', 'upload']);
  assert.deepEqual(read(['rule', 'download']), ['outbound', 'upload']);
  assert.deepEqual(read(['source', 'user', 'inbound', 'inboundName']), ['source', 'user']);
  assert.deepEqual(read(['inboundName']), ['user']);
});

test('traffic is counted for the tag of each flow, not once more for its group', () => {
  const connections = (upload) => [group('a', [
    flow('1', upload, 0, { metadata: { outboundTag: 'direct' } }),
    flow('2', 0, 0, { metadata: { outboundTag: 'proxy' }, downloadRate: 8 })
  ], { outboundTag: 'direct' })];
  const first = measureTagTraffic(connections(100), 'outboundTag', undefined, 1000);
  assert.deepEqual(first.stats.get('direct'), { connections: 1, uploadRate: 0, downloadRate: 0 });
  assert.deepEqual(first.stats.get('proxy'), { connections: 1, uploadRate: 0, downloadRate: 8 });
  const second = measureTagTraffic(connections(400), 'outboundTag', first, 3000);
  assert.equal(second.stats.get('direct').uploadRate, 150);
});

test('dashboard numbers weigh samples by time and name sources by user', () => {
  const sample = (time, up) => ({ time, up, down: 0, sessions: 1 });
  assert.equal(averageThroughput([]), 0);
  assert.equal(averageThroughput([sample(0, 50)]), 50);
  assert.equal(averageThroughput([sample(0, 0), sample(1000, 10), sample(4000, 50)]), 40);
  const sources = countTopSources([
    group('a', [flow('1'), flow('2')]),
    group('b', [flow('3', 0, 0, { metadata: { user: 'kim', inboundTag: 'home' } })])
  ]);
  assert.deepEqual(sources.map(({ label, value, percent, query }) => [label, value, percent, query]), [
    ['192.0.2.1', 2, 100, '192.0.2.1'],
    ['kim + home', 1, 50, 'home']
  ]);
  const summary = summarizeTraffic([group('a', [flow('1'), flow('2')])], []);
  assert.deepEqual([summary.speed, summary.totalSessions, summary.destinations], [0, 2, 1]);
});
