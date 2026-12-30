import assert from 'node:assert/strict';
import test from 'node:test';
import { mainConfigUpdate, toMainEditorSections } from './mainConfig.js';

const panel = { base: '/panel' };
const baseline = main => ({ owner: panel, sections: toMainEditorSections(main), path: '/etc/main.json' });

test('a log-only change never adds absent sections or rewrites another operator’s DNS', () => {
  const original = { log: { loglevel: 'info' }, dns: { servers: ['old'] } };
  const loaded = baseline(original);
  assert.deepEqual(loaded.sections, { log: original.log });
  const log = { loglevel: 'warning' };
  const { body, sections } = mainConfigUpdate(loaded, panel, { log });
  assert.deepEqual(body, { path: '/etc/main.json', main: { log } });
  const latest = { ...original, dns: { servers: ['new'] } };
  assert.deepEqual({ ...latest, ...body.main }, { ...latest, log });
  assert.deepEqual(sections, { log });
  assert.equal(mainConfigUpdate({ ...loaded, sections }, panel, { log }), null);
});

test('omitted sections remain in the baseline, explicit empty objects and arrays are significant', () => {
  const metrics = { listen: '127.0.0.1:9090' };
  const loaded = baseline({ metrics, Observatory: { tags: ['a', 'b'], enabled: true } });
  assert.equal(mainConfigUpdate(loaded, panel, {}), null);
  assert.equal(mainConfigUpdate(loaded, panel, { Observatory: { enabled: true, tags: ['a', 'b'] } }), null);
  const edit = mainConfigUpdate(loaded, panel, { stats: {}, Observatory: { tags: ['b', 'a'] } });
  assert.deepEqual(edit.body.main, { stats: {}, observatory: { tags: ['b', 'a'] } });
  assert.deepEqual(edit.sections.metrics, metrics);
  assert.deepEqual(toMainEditorSections({ observatory: {}, stats: {} }), { Observatory: {}, stats: {} });
  assert.equal(mainConfigUpdate(baseline({ stats: {} }), panel, { stats: {} }), null);
});

test('rejects invalid sections and stale loads after changing panels or returning to the same address', () => {
  const loaded = baseline({ log: {}, metrics: { tag: 'metrics' } });
  for (const edit of [null, [], { dns: {} }, { stats: [] }, { log: false }, { Observatory: null },
    { metrics: {} }, { metrics: { tag: ' ' } }, { metrics: { listen: 123 } }]) {
    assert.throws(() => mainConfigUpdate(loaded, panel, edit));
  }
  assert.throws(() => toMainEditorSections(null));
  assert.throws(() => mainConfigUpdate(null, panel, { log: {} }));
  for (const owner of [{ base: '/other' }, { base: '/panel' }]) {
    assert.throws(() => mainConfigUpdate(loaded, owner, { log: { loglevel: 'warning' } }), /Reload/);
  }
  const metrics = { tag: 'metrics', access_key: 'custom', allow_any_origin: true };
  assert.deepEqual(mainConfigUpdate(loaded, panel, { metrics }).body.main, { metrics });
});
