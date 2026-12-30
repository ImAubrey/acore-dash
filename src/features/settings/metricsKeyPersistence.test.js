import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import { build } from 'vite';

// Load the real JSX exports in memory, with a fresh module scope for each reload.
const { output } = await build({
  root: fileURLToPath(new URL('../../../', import.meta.url)),
  configFile: false,
  logLevel: 'error',
  build: {
    ssr: 'src/dashboardShared.jsx',
    write: false,
    rolldownOptions: { output: { format: 'cjs' } }
  }
});
const load = compileFunction(output.find(chunk => chunk.isEntry).code, ['exports', 'require', 'window', 'document']);
const primary = 'https://metrics.example.invalid/north';
const child = primary + '/edge';

function browser() {
  const entries = new Map([['acore_ui_api_base', primary]]);
  const localStorage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key)
  };
  const document = { cookie: '' };
  function reload() {
    const api = {};
    load(api, createRequire(import.meta.url), { localStorage, location: { origin: 'https://dash.example.invalid' } }, document);
    return api;
  }
  return { entries, document, reload };
}

test('a reload restores the selected panel key and keeps other panels independent', () => {
  const { entries, reload } = browser();
  const first = reload();
  first.setStoredServerAccessKey(primary + '/', '  marker-primary  ');
  first.setStoredServerRefreshInterval(primary, 5);
  first.setStoredServerAccessKey(child, 'marker-edge');
  assert.equal(JSON.parse(entries.get('acore_ui_server_states'))[primary].accessKey, 'marker-primary');

  const second = reload();
  assert.equal(second.getInitialAccessKey(), 'marker-primary');
  assert.equal(second.getInitialMetricsKey(), 'marker-primary');
  assert.equal(second.getInitialRefreshInterval(), 5);
  entries.set('acore_ui_api_base', child);
  const switched = reload();
  assert.equal(switched.getInitialAccessKey(), 'marker-edge');
  assert.equal(switched.getStoredServerAccessKey(primary), 'marker-primary');
  switched.setStoredServerAccessKey(child, '');
  assert.equal(reload().getInitialAccessKey(), '');
  assert.equal(reload().getStoredServerAccessKey(primary), 'marker-primary');
});

test('panel history round-trips the key in its persistent cookie and updates it by panel', () => {
  const { reload, document } = browser();
  const api = reload();
  const add = api.addMetricsPanelHistoryEntry;
  const first = add([], primary, 'marker-old', 1);
  const both = add(first, child, 'marker-child', 2);
  api.saveMetricsPanelHistory(add(both, primary + '/', 'marker-new/+&=', 5));
  assert.match(document.cookie, /^acore_ui_metrics_panels=/);
  assert.match(document.cookie, /; expires=.* GMT; path=\/; SameSite=Lax$/);
  document.cookie = document.cookie.split(';')[0]; // Browsers return only the name and value.
  const history = reload().getInitialMetricsPanelHistory();
  assert.deepEqual(history, [
    { id: child, base: child, key: 'marker-child', connRefreshInterval: 2 },
    { id: primary, base: primary, key: 'marker-new/+&=', connRefreshInterval: 5 }
  ]);
  api.saveMetricsPanelHistory(api.removeMetricsPanelHistoryEntry(history, child));
  assert.deepEqual(reload().getInitialMetricsPanelHistory(), [history[1]]);
  api.saveMetricsPanelHistory([]);
  assert.deepEqual(reload().getInitialMetricsPanelHistory(), []);
});

test('requests use the most specific saved panel or an explicit override', () => {
  const { entries, reload } = browser();
  entries.set('acore_ui_access_key', 'marker-legacy');
  const api = reload();
  assert.equal(api.getInitialAccessKey(), 'marker-legacy');
  assert.equal(api.getStoredAccessKey(primary + '-other/nodes'), '');
  api.setStoredServerAccessKey(primary, 'marker-primary');
  api.setStoredServerAccessKey(child, 'marker-edge');
  assert.equal(entries.has('acore_ui_access_key'), false);

  const { withAccessKey } = reload();
  const keyFor = (url, options) => withAccessKey(options, url).headers?.['X-Access-Key'];
  assert.equal(keyFor(primary + '/nodes'), 'marker-primary');
  assert.equal(keyFor(child + '/config/main'), 'marker-edge');
  assert.equal(keyFor(child + '?view=stats'), 'marker-edge');
  assert.equal(keyFor(primary + '-other/nodes'), undefined);
  assert.equal(keyFor('https://other.example.invalid/north/nodes'), undefined);
  assert.equal(keyFor(child, { accessKey: 'marker-explicit' }), 'marker-explicit');
  assert.equal(keyFor(child, { accessKey: '' }), undefined);
});
