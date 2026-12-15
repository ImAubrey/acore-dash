import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { readRuntimeMetrics } from './runtimeStatus.js';

test('runtime cards render measured, idle, fallback, unsupported and failed states', async () => {
  const server = await createServer({
    root: fileURLToPath(new URL('../../../', import.meta.url)), configFile: false,
    esbuild: { jsx: 'automatic' }, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom'
  });
  try {
    const { RuntimeCards } = await server.ssrLoadModule('/src/features/dashboard/RuntimeCards.jsx');
    const { TopDestinationsCard } = await server.ssrLoadModule('/src/features/dashboard/TopDestinationsCard.jsx');
    for (const topSources of [[], [{ label: '192.0.2.1', count: 12345, percent: 100 }]]) {
      const sources = renderToStaticMarkup(createElement(TopDestinationsCard, { topSources, CHART_COLORS: ['#000'] }));
      assert.equal((sources.match(/top-source-row-placeholder/g) || []).length, topSources.length ? 8 - topSources.length : 0);
      if (topSources.length) assert.match(sources, /12\.3k/);
    }
    const render = (snapshot, uiLanguage = 'en') => renderToStaticMarkup(createElement(RuntimeCards, {
      snapshot, uiLanguage, formatBytes: (value) => `${value} B`, refresh() {}
    }));
    const metrics = readRuntimeMetrics({
      memstats: { Sys: 1000, HeapReleased: 250, HeapAlloc: 400, NumGC: 0 },
      tcpEventRelay: { mode: 'auto(on)', engine: { active: 12345 } },
      dnsDatagram: { queries: { total: 0, cached: 0, forwarded: 0 } }
    });
    const snapshot = { metrics, ebpf: { enabled: true }, updatedAt: 0 };
    const html = render(snapshot);
    assert.match(html, /750 B/);
    assert.match(html, /Configured on/);
    assert.match(html, /live attachment is not reported/);
    assert.match(html, /12\.3k/);
    assert.match(html, /Available/);
    assert.doesNotMatch(html, />Active<\/span>/);
    assert.match(render({ ...snapshot, ebpf: { enabled: true, dryRun: true } }), /Dry run/);
    assert.match(render({ ...snapshot, metrics: { ...metrics, relay: { mode: 'on', failed: true } } }), /Fallback/);
    assert.match(render(null), /Loading/);
    const failed = render({ metrics: null, ebpf: null, unavailable: true, updatedAt: 0 });
    assert.match(failed, /Unavailable/);
    assert.match(failed, /Not reported/);
    assert.doesNotMatch(failed, /Configured on|>Enabled<|>Disabled</);
    assert.match(render(snapshot, 'zh'), /内核内存|加速状态|配置已开启/);
  } finally {
    await server.close();
  }
});
