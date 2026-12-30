import assert from 'node:assert/strict';
import test from 'node:test';
import { createMetricsPanels, splitPanelAddress } from './metricsPanels.js';

const primary = 'http://metrics.test/api';
const child = primary + '/other';
const third = 'http://another.test';
const legacyCookie = items => 'acore_ui_metrics_panels=' + encodeURIComponent(JSON.stringify(items));

function panelStorage(values = {}, cookie = '') {
  const entries = new Map(Object.entries(values));
  const writes = [];
  const cookies = {
    get cookie() { return cookie; },
    set cookie(value) {
      writes.push(value);
      assert.match(value, /^acore_ui_metrics_panels=; Max-Age=0; path=\//);
      cookie = '';
    }
  };
  const storage = {
    getItem: id => entries.get(id) ?? null,
    setItem(id, value) {
      writes.push(value);
      entries.set(id, value);
    },
    removeItem: id => entries.delete(id)
  };
  const open = () => createMetricsPanels({
    cookies, storage,
    normalizeBase: base => base.replace(/\/+$/, ''),
    serverId: (base = storage.getItem('acore_ui_api_base') || primary) => base.replace(/\/+$/, ''),
    normalizeRefresh: interval => [1, 2, 5, 10].includes(interval) ? interval : 1
  });
  const assertClean = () => {
    assert.equal(cookie, '');
    assert.doesNotMatch(JSON.stringify([...entries, ...writes]), /MARKER|accessKey|access_key|"key"/);
  };
  return { open, entries, assertClean };
}

test('migrates cookie and local keys once, leaving only panel metadata across page loads', () => {
  const { open, entries, assertClean } = panelStorage({
    acore_ui_api_base: primary,
    acore_ui_access_key: 'MARKER-legacy',
    acore_ui_server_states: JSON.stringify({
      [primary]: { accessKey: 'MARKER-primary', connRefreshInterval: 5 },
      [third]: { accessKey: 'MARKER-no-history' }
    })
  }, legacyCookie([
    { base: primary, key: 'MARKER-old', connRefreshInterval: 5 },
    { apiBase: child, accessKey: 'MARKER-child', refresh: 2 }
  ]));
  const panels = open();
  assertClean();
  assert.equal(panels.getKey(), 'MARKER-primary');
  assert.equal(panels.getKey(child), 'MARKER-child');
  assert.equal(panels.getKey(third), 'MARKER-no-history');
  assert.deepEqual(panels.history(), [
    { id: primary, base: primary, connRefreshInterval: 5 },
    { id: child, base: child, connRefreshInterval: 2 }
  ]);
  assert.deepEqual(JSON.parse(entries.get('acore_ui_server_states')), {
    [primary]: { connRefreshInterval: 5 }
  });
  const next = open();
  assert.deepEqual(next.history(), panels.history());
  for (const address of [primary, child, third]) assert.equal(next.getKey(address), '');
  assertClean();
});

test('saves, switches and forgets keys by exact server and most specific path', () => {
  const { open, entries, assertClean } = panelStorage({
    acore_ui_api_base: primary, acore_ui_access_key: 'MARKER-global'
  });
  const panels = open();
  assert.equal(panels.getKey(primary), 'MARKER-global');
  panels.setKey(primary, ' MARKER-user ');
  panels.setRefresh(primary, 5);
  panels.remember(primary, 5);
  panels.setKey(child, 'MARKER-child');
  panels.setRefresh(child, 2);
  panels.remember(child, 2);
  assert.equal(panels.requestKey(primary + '/nodes'), 'MARKER-user');
  assert.equal(panels.requestKey(child + '/config/main'), 'MARKER-child');
  assert.equal(panels.requestKey(child + '?path=hello'), 'MARKER-child');
  assert.equal(panels.requestKey(primary + '-elsewhere/nodes'), '');
  assert.equal(panels.requestKey(third + '/nodes'), '');
  assertClean();

  entries.set('acore_ui_server_states', JSON.stringify({ [child]: { accessKey: 'MARKER-older-tab' } }));
  panels.setRefresh(primary, 10);
  panels.remember(primary, 10);
  assert.equal(panels.getKey(child), 'MARKER-child');
  assertClean();

  entries.set('acore_ui_access_key', 'MARKER-older-tab');
  entries.set('acore_ui_server_states', JSON.stringify({ [child]: { accessKey: 'MARKER-old' } }));
  panels.forget(child);
  assert.equal(panels.requestKey(child + '/nodes'), '');
  assert.equal(panels.getKey(primary), 'MARKER-user');
  assert.deepEqual(panels.history().map(entry => entry.base), [primary]);
  assertClean();
  panels.forget(primary);
  assert.equal(panels.getKey(primary), '');
  assert.deepEqual(open().history(), []);
  assertClean();
});

test('cleans malformed storage and separates pasted access_key values from saved addresses', () => {
  const url = primary + '?access_key=MARKER%20value';
  assert.deepEqual(splitPanelAddress(url), { base: primary, key: 'MARKER value' });
  const { open, assertClean } = panelStorage({
    acore_ui_api_base: url,
    acore_ui_server_states: '{MARKER-broken'
  }, 'acore_ui_metrics_panels=%MARKER-broken');
  const panels = open();
  assert.equal(panels.getKey(primary), 'MARKER value');
  panels.remember(url, 1);
  assert.equal(panels.history()[0].base, primary);
  assertClean();
});
