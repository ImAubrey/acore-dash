import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { getVisibleTriggerBuckets } from '../rules/dynamicRules.js';
import { indexLiveFlows } from './limitedFlows.js';

test('Traffic distinguishes live speeds, idle flows and trigger samples', async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)),
    configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null }
  });
  t.after(() => server.close());
  const { BlockedRulesView } = await server.ssrLoadModule('/src/features/connections/BlockedRulesView.jsx');
  const flow = {
    id: '9', flowId: '1744674407370955161',
    metadata: { host: 'media.example', sourceIP: '192.0.2.1', sourcePort: 1234 },
    downloadRate: 2048, uploadRate: 512
  };
  const limit = {
    key: 'flow', ruleTag: 'speed-limit-2', metric: 'bandwidth', direction: 'download',
    effectAction: 'speed', effectActive: true, remainingMs: 30000,
    destinationDomain: 'media.example', flowId: flow.flowId, currentBps: 2097152, thresholdBps: 1048576
  };
  const render = (item, detail, rates = new Map(), rateSampledAt = '') => {
    const now = Date.now();
    const buckets = getVisibleTriggerBuckets({ receivedAt: now, activeTriggers: [item] }, now);
    assert.equal(buckets.length, 1);
    return renderToStaticMarkup(createElement(BlockedRulesView, {
      buckets, detailRates: rates,
      liveFlows: indexLiveFlows({ rateSampledAt, connections: [{ details: [detail] }] })
    }));
  };
  const traffic = (html) => html.split('data-label="Traffic"')[1].split('data-label="Effect"')[0]
    .replace(/^[^>]*>/, '').replace(/<[^>]+>/g, ' ');

  const live = render(limit, flow);
  assert.match(traffic(live), /↓ 2 KiB\/s.*↑ 512 B\/s/);
  assert.match(live, /find connection 1744674407370955161 in Live/);
  assert.doesNotMatch(traffic(live), /At trigger/);

  const oldCore = render({ ...limit, flowId: '123456789' }, flow);
  assert.match(traffic(oldCore), /↓ 2 MiB\/s.*At trigger/);
  assert.doesNotMatch(oldCore, /find connection|role="button"/);
  const untracked = render({ ...limit, flowId: undefined, direction: 'total' }, flow);
  assert.match(traffic(untracked), /↕ 2 MiB\/s.*At trigger/);
  assert.match(traffic(render({ ...limit, direction: 'upload', currentBps: 0 }, {})), /↑ 0 B\/s.*At trigger/);
  assert.match(traffic(render({ ...limit, currentBps: undefined }, {})), /No sample/);
  const idle = { id: flow.id, flowId: flow.flowId };
  const calculated = new Map([[flow.id, { upload: 120, download: 350 }]]);
  assert.match(traffic(render(limit, idle, calculated)), /↓ 350 B\/s.*↑ 120 B\/s/);
  assert.match(traffic(render(limit, idle, calculated, '2026-12-31T00:00:00Z')), /↓ 0 B\/s.*↑ 0 B\/s/);
  const block = { key: 'srcIpDstPort', count: 11, max: 10, remainingMs: 30000 };
  assert.match(traffic(render(block, flow)), /11 &gt; 10/);
});
