import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { matchesConnectionSearch } from './connectionSearch.js';

test('search uses displayed flow states, including inside regrouped and closed connections', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    esbuild: { jsx: 'automatic' }, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom'
  });
  try {
    const { toSearchText, buildConnectionsView } = await server.ssrLoadModule('/src/dashboardShared.jsx');
    const hit = (item, term) => matchesConnectionSearch(toSearchText(item), term, item);
    const flow = (sniffStatus, type = 'unknown') => ({
      id: sniffStatus, metadata: { network: 'tcp', type, sniffStatus, host: 'example.org',
        sourceIP: '192.0.2.3', destinationPort: 443, geoipStatus: 'unknown' }
    });
    const empty = flow('no-data');
    const partial = flow('incomplete', 'splice');
    const pending = flow('pending', 'unknown+splice');
    const group = { id: 'g', metadata: { type: 'unknown', sniffStatus: 'mixed' }, details: [empty, pending, partial] };
    for (const mode of ['current', 'source', 'destination']) {
      const [row] = buildConnectionsView([group], mode);
      assert.equal(hit(row, 'unknown'), false, mode);
      assert.equal(hit(row, 'TCP no payload 443'), true, mode);
      assert.equal(hit(row, 'waiting for data'), true, mode);
      assert.equal(hit(row, 'partial header'), true, mode);
    }
    assert.equal(hit({ ...empty, closedAt: '2026-12-21' }, 'unknown'), false);
    assert.equal(hit(empty, 'no-data'), true);
    assert.equal(hit(pending, 'splice'), true);
    assert.equal(hit(flow('late', 'tls'), 'unknown'), false);
    assert.equal(hit(flow('unmatched', 'splice'), 'unknown'), true);
    assert.equal(hit(flow(undefined), 'unknown'), true);
    const mixed = { ...group, details: [empty, flow('unmatched')] };
    assert.equal(hit(mixed, 'unknown'), true);
    assert.deepEqual(mixed.details.filter(row => hit(row, 'unknown')).map(row => row.id), ['unmatched']);
    assert.equal(empty.metadata.type, 'unknown');
  } finally {
    await server.close();
  }
});
