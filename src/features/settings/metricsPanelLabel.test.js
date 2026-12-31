import assert from 'node:assert/strict';
import test from 'node:test';
import { describeMetricsPanel } from './metricsPanelLabel.js';

test('a saved panel shows its host first and the rest below, never the key', () => {
  assert.deepEqual(describeMetricsPanel({ base: 'http://172.19.0.1:14113', key: 'secret', connRefreshInterval: 1 }), {
    label: '172.19.0.1:14113', detail: 'http · 1s · key on'
  });
  assert.deepEqual(describeMetricsPanel({ base: 'https://dash.example/core/', connRefreshInterval: 2 }), {
    label: 'dash.example/core', detail: 'https · 2s · no key'
  });
  assert.deepEqual(describeMetricsPanel({ base: '/api' }), { label: '/api', detail: '1s · no key' });
  assert.deepEqual(describeMetricsPanel(null), { label: '', detail: '' });
});
