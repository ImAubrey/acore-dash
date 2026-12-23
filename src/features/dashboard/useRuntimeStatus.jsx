import { useEffect, useState } from 'react';
import { fetchJson } from '../../dashboardShared';
import { readEbpfConfig, readRuntimeMetrics } from './runtimeStatus';

export function useRuntimeStatus({ apiBase, accessKey, enabled }) {
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    let timer;
    let controller;
    let busy = false;
    let configAt = 0;
    let ebpf = null;
    const poll = async () => {
      if (stopped || busy || document.hidden) return;
      busy = true;
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const options = { accessKey, signal: controller.signal, cache: 'no-store' };
      const readConfig = Date.now() - configAt >= 30000;
      const [metricsResult, configResult] = await Promise.allSettled([
        fetchJson(`${apiBase}/debug/vars`, options).then(readRuntimeMetrics),
        readConfig ? fetchJson(`${apiBase}/config/main`, options).then(readEbpfConfig) : Promise.resolve(ebpf)
      ]);
      clearTimeout(timeout);
      busy = false;
      if (stopped) return;
      if (readConfig) {
        configAt = Date.now();
        ebpf = configResult.status === 'fulfilled' ? configResult.value : null;
      }
      setSnapshot({
        apiBase, accessKey, metrics: metricsResult.status === 'fulfilled' ? metricsResult.value : null,
        ebpf, unavailable: metricsResult.status === 'rejected', updatedAt: Date.now()
      });
      timer = setTimeout(poll, 5000);
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (!document.hidden) poll();
    };
    poll();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [apiBase, accessKey, enabled, revision]);
  return {
    snapshot: snapshot?.apiBase === apiBase && snapshot?.accessKey === accessKey ? snapshot : null,
    refresh: () => setRevision((value) => value + 1),
    endDrain: () => fetchJson(`${apiBase}/core/drain/end`, { method: 'POST', accessKey })
  };
}
