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
    const { TopSourcesCard } = await server.ssrLoadModule('/src/features/dashboard/TopSourcesCard.jsx');
    for (const connections of [[], [{ metadata: { sourceIP: '192.0.2.1' }, connectionCount: 12345 }]]) {
      const sources = renderToStaticMarkup(createElement(TopSourcesCard, {
        connections, streamStatus: 'live', toggleStream() {}, onSourceClick() {}
      }));
      assert.equal((sources.match(/top-source-row-placeholder/g) || []).length, connections.length ? 8 - connections.length : 0);
      if (connections.length) assert.match(sources, /12\.3k/);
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
    assert.doesNotMatch(html, /runtime-drain/);
    const during = { metrics: readRuntimeMetrics({ memstats: {}, handover: [
      { name: 'g8', state: 'draining', initial: 1000, remaining: 260, deadline: '2026-12-22T09:30:00Z' },
      { name: 'g9', state: 'yielded', remaining: 40 }
    ] }) };
    const draining = render(during);
    assert.match(draining, /g8 · Draining/);
    assert.match(draining, /Remaining 260 \/ 1,000/);
    assert.match(draining, /74%/);
    assert.match(draining, /Deadline/);
    assert.match(draining, /g9 · Monitoring switch/);
    assert.equal((draining.match(/<progress/g) || []).length, 1);
    assert.match(render(during, 'zh'), /排空中/);
    // An older core reports progress but cannot end the drain.
    assert.match(render(during, 'zh'), /升级后可用.*<button[^>]*disabled=""[^>]*>一键排空/);
    const [g8, g9] = during.metrics.handover;
    const endable = { metrics: { ...during.metrics, handover: [{ ...g8, endable: true }, g9] } };
    assert.match(render(endable, 'zh'), /<button type="button" class="danger">一键排空/);
    assert.doesNotMatch(render({ metrics: { ...during.metrics, handover: [g9] } }, 'zh'), /一键排空/);
    assert.match(html, /Configured on/);
    assert.match(html, /live attachment is not reported/);
    assert.match(html, /12\.3k/);
    assert.match(html, /Available/);
    assert.doesNotMatch(html, />Active<\/span>/);
    assert.match(render({ ...snapshot, ebpf: { enabled: true, dryRun: true } }), /Dry run/);
    const renderEbpf = (ebpfTproxy, language = 'en', ebpf = snapshot.ebpf) => render({
      ebpf, metrics: readRuntimeMetrics({ memstats: {}, ebpfTproxy }), updatedAt: 0
    }, language);
    const ingress = { interface: 'br-lan', direction: 'ingress', status: 'attached', programId: 17 };
    const egress = { ...ingress, direction: 'egress', programId: 23 };
    const tc = { mode: 'tc', hooks: [ingress, egress] };
    assert.match(renderEbpf(tc, 'en', { enabled: false }), /TC attached.*br-lan · ingress · Program ID 17.*br-lan · egress · Program ID 23/);
    assert.match(renderEbpf(tc, 'zh', null), /TC 已挂载.*br-lan · 入站 · 程序 ID 17.*br-lan · 出站 · 程序 ID 23/);
    for (const [status, label] of [['missing', '缺失'], ['replaced', '已被替换'], ['pending', '待挂载'], ['unknown', '未知']]) {
      const partial = renderEbpf({ mode: 'tc', hooks: [ingress, { ...egress, status }] }, 'zh');
      assert.ok(partial.includes(`br-lan · 出站 · ${label}`));
      assert.doesNotMatch(partial, /已挂载|配置已开启|程序 ID 23/);
    }
    assert.match(renderEbpf({ mode: 'tc', hooks: [] }), /TC unknown.*No TC hooks reported/);
    assert.match(renderEbpf({ mode: 'tc', hooks: [ingress, null] }), /TC unknown.*Unknown hook/);
    assert.match(renderEbpf({ mode: 'none' }, 'zh'), /未启用 TC/);
    for (const mode of ['observer', 'dryRun', 'external', 'skLookup', 'none', 'multiple', 'private']) {
      assert.doesNotMatch(renderEbpf({ ...tc, mode }), /TC attached|Program ID|Configured on|private/);
    }
    assert.match(renderEbpf(null), /Configured on.*live attachment is not reported/);
    assert.match(render({ ...snapshot, metrics: { ...metrics, relay: { mode: 'on', failed: true } } }), /Fallback/);
    const rust = (memstats, uptimeSeconds = 90061) => render({ metrics: readRuntimeMetrics({
      memstats: { rssBytes: 640, peakRssBytes: 930, ...memstats },
      runtime: { garbageCollector: false, memoryLimit: 3000, rust: { activeTasks: 12, workerThreads: 16, uptimeSeconds } },
      tcpEventRelay: { mode: 'tokio', engine: { active: 3, relayed: 9 } }
    }), updatedAt: 0 }, 'zh');
    assert.match(rust(), /<strong>640 B<\/strong><span>进程内存占用</);
    assert.match(rust(), /内核内存<span class="runtime-core rust"[^>]*>Rust 内核</);
    assert.match(html, /class="runtime-core go"[^>]*>Go core</);
    assert.doesNotMatch(render(during), /runtime-core/);
    assert.match(rust(), /内存峰值<\/span><strong>930 B.*软内存上限<\/span><strong>3000 B.*已运行<\/span><strong>1 天 1 小时</);
    assert.doesNotMatch(rust(), /GC 次数|堆与栈|分片|Go 内存|>—</);
    assert.match(rust({ anonBytes: 600 }), /堆与栈<\/span><strong>600 B/);
    assert.match(rust({}, 716), /11 分钟 56 秒/);
    assert.match(rust({}, 0), /已运行<\/span><strong>0 秒</);
    assert.doesNotMatch(html, /Rust/);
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
