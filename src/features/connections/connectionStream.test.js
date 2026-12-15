import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applyConnectionStreamMessage,
  createConnectionStreamState,
  isConnectionStreamFrame,
  readConnectionStream
} from './connectionStream.js';

const fixture = JSON.parse(readFileSync(new URL('./connectionStream.fixture.json', import.meta.url), 'utf8'));

const detail = (id, lastSeen, extra = {}) => ({
  id, flowId: `f${id}`, metadata: {}, upload: 1, download: 2, start: lastSeen, lastSeen, ...extra
});
const group = (id, details, extra = {}) => ({
  id, metadata: {}, upload: 0, download: 0, start: '', connectionCount: details.length, ...extra, details
});
const totals = { downloadTotal: 1, uploadTotal: 2, downloadRate: 0, uploadRate: 0, rateSampledAt: '2026-12-15T00:00:00Z' };
const full = (seq, connections) => ({ type: 'full', seq, ...totals, connections });
const header = ({ details, ...rest }) => rest;
const delta = (base, seq, patch = {}) => ({
  type: 'delta', seq, base, ...totals, connections: [], removed: [], details: {}, removedDetails: [], ...patch
});
const ids = (table) => table.connections.map((g) => g.id);
const detailIds = (table, id) => table.connections.find((g) => g.id === id).details.map((d) => d.id);

// The fixture is what acore sent a dashboard that skipped some frames, with
// the full snapshot after each message: deltas, and a full snapshot again
// when most of the table changed at once.
test('replaying the kernel stream rebuilds every full snapshot exactly', () => {
  const state = createConnectionStreamState();
  const kinds = [];
  for (const [i, { message, expected }] of fixture.steps.entries()) {
    assert.ok(isConnectionStreamFrame(message));
    assert.ok(applyConnectionStreamMessage(state, message), `step ${i} was refused`);
    const table = readConnectionStream(state);
    assert.deepStrictEqual(table, expected, `step ${i}`);
    assert.equal(JSON.stringify(table), JSON.stringify(expected), `step ${i} field order`);
    kinds.push(message.type);
  }
  assert.ok(kinds.filter((kind) => kind === 'delta').length >= kinds.length / 2);
  assert.ok(kinds.lastIndexOf('full') > kinds.indexOf('delta'));
});

test('a full message is the table as /connections returns it', () => {
  const state = createConnectionStreamState();
  assert.equal(readConnectionStream(state), null);
  const a = group('a', [detail('1', '2026-12-15T00:00:02Z')]);
  const b = group('b', [detail('2', '2026-12-15T00:00:01Z')]);
  assert.ok(applyConnectionStreamMessage(state, full(7, [a, b])));
  const table = readConnectionStream(state);
  assert.equal(JSON.stringify(table), JSON.stringify({ ...totals, connections: [a, b] }));
  assert.equal(table.connections[0], a);
  assert.notEqual(readConnectionStream(state), table, 'each read is a new table');
  assert.notEqual(readConnectionStream(state).connections, table.connections);
});

test('a delta adds groups and details in the kernel order', () => {
  const state = createConnectionStreamState();
  const a = group('a', [detail('1', '2026-12-15T00:00:02Z')]);
  const b = group('b', [detail('2', '2026-12-15T00:00:01Z')]);
  applyConnectionStreamMessage(state, full(1, [a, b]));
  const c = group('c', [detail('3', '2026-12-15T00:00:03Z'), detail('4', '2026-12-15T00:00:00Z')]);
  const added = detail('5', '2026-12-15T00:00:04Z');
  assert.ok(applyConnectionStreamMessage(state, delta(1, 2, {
    downloadTotal: 9,
    connections: [header({ ...b, connectionCount: 2 }), header(c)],
    details: { b: [added], c: [c.details[1], c.details[0]] }
  })));
  const table = readConnectionStream(state);
  assert.equal(table.downloadTotal, 9);
  assert.deepEqual(ids(table), ['b', 'c', 'a']);
  assert.deepEqual(detailIds(table, 'b'), ['5', '2']);
  assert.deepEqual(detailIds(table, 'c'), ['3', '4']);
  assert.equal(table.connections[2], a, 'an unchanged group was rebuilt');
  assert.deepEqual(Object.keys(table.connections[0]), [...Object.keys(header(b)), 'details']);
});

test('a delta removes groups and details; IDs it never held are ignored', () => {
  const state = createConnectionStreamState();
  applyConnectionStreamMessage(state, full(1, [
    group('a', [detail('1', '2026-12-15T00:00:03Z'), detail('2', '2026-12-15T00:00:02Z')]),
    group('b', [detail('3', '2026-12-15T00:00:01Z')])
  ]));
  assert.ok(applyConnectionStreamMessage(state, delta(1, 2, {
    connections: [header(group('a', [], { connectionCount: 1 }))],
    removed: ['b', 'never-held'],
    removedDetails: ['1', '3', '999']
  })));
  const table = readConnectionStream(state);
  assert.deepEqual(ids(table), ['a']);
  assert.deepEqual(detailIds(table, 'a'), ['2']);
  assert.equal(table.connections[0].connectionCount, 1);
  assert.ok(applyConnectionStreamMessage(state, delta(2, 3, { removed: ['a'], removedDetails: ['2'] })));
  assert.deepEqual(readConnectionStream(state).connections, []);
});

test('a delta changes details, moves one between groups, and keeps unchanged groups', () => {
  const state = createConnectionStreamState();
  const a = group('a', [detail('1', '2026-12-14T00:00:01Z'), detail('2', '2026-12-14T00:00:02Z')]);
  const b = group('b', [detail('3', '2026-12-14T00:00:03Z')]);
  const c = group('c', [detail('4', '2026-12-14T00:00:00Z')]);
  applyConnectionStreamMessage(state, full(10, [b, a, c]));
  const first = readConnectionStream(state);
  const moved = detail('1', '2026-12-14T00:00:05Z', { upload: 9 });
  assert.ok(applyConnectionStreamMessage(state, delta(10, 11, {
    downloadTotal: 5,
    connections: [header({ ...a, connectionCount: 1 }), header({ ...b, connectionCount: 2 })],
    details: { b: [moved] }
  })));
  const next = readConnectionStream(state);
  assert.equal(next.downloadTotal, 5);
  assert.deepEqual(ids(next), ['b', 'a', 'c']);
  assert.deepEqual(detailIds(next, 'b'), ['1', '3']);
  assert.equal(next.connections[0].details[0].upload, 9);
  assert.deepEqual(detailIds(next, 'a'), ['2']);
  assert.equal(next.connections[2], first.connections[2], 'an unchanged group was rebuilt');
  // An empty delta changes the totals only.
  assert.ok(applyConnectionStreamMessage(state, delta(11, 12, { uploadTotal: 77 })));
  const same = readConnectionStream(state);
  assert.equal(same.uploadTotal, 77);
  same.connections.forEach((g, i) => assert.equal(g, next.connections[i]));
});

test('groups are ordered by their newest detail to the nanosecond, across time zones', () => {
  const state = createConnectionStreamState();
  applyConnectionStreamMessage(state, full(1, [
    group('a', [detail('1', '2026-12-15T08:00:00.0000002+08:00')]),
    group('b', [detail('2', '2026-12-15T00:00:00.0000001Z')]),
    group('c', [detail('3', '2026-12-15T00:00:00Z')])
  ]));
  assert.ok(applyConnectionStreamMessage(state, delta(1, 2, {
    connections: [header(group('c', [])), header(group('d', []))],
    details: {
      c: [detail('3', '2026-12-15T00:00:00.00000015Z')],
      d: [detail('4', '2026-12-15T00:00:00.0000002Z')]
    }
  })));
  // a and d share the newest instant, so the ID decides.
  assert.deepEqual(ids(readConnectionStream(state)), ['a', 'd', 'c', 'b']);
  assert.ok(applyConnectionStreamMessage(state, delta(2, 3, {
    connections: [header(group('b', []))],
    details: { b: [detail('2', '2026-12-14T23:59:59.999999999-00:00')] }
  })));
  assert.deepEqual(ids(readConnectionStream(state)), ['a', 'd', 'c', 'b']);
  assert.ok(applyConnectionStreamMessage(state, delta(3, 4, {
    connections: [header(group('b', []))],
    details: { b: [detail('2', '2026-12-15T00:00:00.000000201Z')] }
  })));
  assert.deepEqual(ids(readConnectionStream(state)), ['b', 'a', 'd', 'c']);
});

test('a delta that does not continue the table is refused and the table is dropped', () => {
  const state = createConnectionStreamState();
  assert.equal(applyConnectionStreamMessage(state, delta(1, 2)), false, 'no table yet');
  applyConnectionStreamMessage(state, full(1, [group('a', [detail('1', '2026-12-15T00:00:00Z')])]));
  assert.ok(applyConnectionStreamMessage(state, delta(1, 2)));
  // A gap: the client missed message 3.
  assert.equal(applyConnectionStreamMessage(state, delta(3, 4)), false);
  assert.equal(readConnectionStream(state), null);
  assert.equal(applyConnectionStreamMessage(state, delta(4, 5)), false, 'nothing continues a dropped table');
  // The next full message starts again.
  assert.ok(applyConnectionStreamMessage(state, full(9, [group('b', [detail('2', '2026-12-15T00:00:00Z')])])));
  assert.deepEqual(ids(readConnectionStream(state)), ['b']);
  assert.ok(applyConnectionStreamMessage(state, delta(9, 10)));
});

test('a delta naming rows the table does not hold is refused', () => {
  const start = () => {
    const state = createConnectionStreamState();
    applyConnectionStreamMessage(state, full(1, [group('a', [detail('1', '2026-12-15T00:00:00Z')])]));
    return state;
  };
  const cases = {
    'details for a group without its header': delta(1, 2, { details: { missing: [detail('2', '2026-12-15T00:00:00Z')] } }),
    'a group left without details': delta(1, 2, { connections: [header(group('a', []))], removedDetails: ['1'] }),
    'a new group without details': delta(1, 2, { connections: [header(group('n', []))] }),
    'a malformed detail': delta(1, 2, { connections: [header(group('a', []))], details: { a: [{ lastSeen: '' }] } }),
    'a malformed list': delta(1, 2, { removed: 'a' }),
    'a sequence that does not move': delta(1, 1),
    'an unknown message type': { ...delta(1, 2), type: 'other' }
  };
  for (const [name, message] of Object.entries(cases)) {
    const state = start();
    assert.equal(applyConnectionStreamMessage(state, message), false, name);
    assert.equal(readConnectionStream(state), null, `${name}: a half-applied table was kept`);
  }
});

test('untagged snapshots from a kernel without deltas are shown as they are', () => {
  const state = createConnectionStreamState();
  const snapshot = { ...totals, connections: [group('x', [detail('9', '2026-12-15T00:00:00Z')])] };
  assert.equal(isConnectionStreamFrame(snapshot), false);
  assert.ok(applyConnectionStreamMessage(state, snapshot));
  assert.equal(readConnectionStream(state), snapshot);
  const next = { ...totals, connections: [] };
  assert.ok(applyConnectionStreamMessage(state, next));
  assert.equal(readConnectionStream(state), next);
  // No delta can follow an untagged snapshot, even one naming a full's seq.
  applyConnectionStreamMessage(state, full(5, []));
  applyConnectionStreamMessage(state, snapshot);
  assert.equal(applyConnectionStreamMessage(state, delta(5, 6)), false);
  assert.equal(applyConnectionStreamMessage(state, 'text'), false);
});
