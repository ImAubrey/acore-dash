import { startTransition } from 'react';
import { fetchJson, normalizeConnectionIds } from '../../dashboardShared';
import { useServerState } from '../server/useServerState';
import { createConnectionLog, recordConnections } from './connectionLog';
import { useConnectionStream } from './useConnectionStream';

/** The live connections of a server, the ones that ended, and the traffic of the last seconds. */
export function useConnections({ apiBase, accessKey, intervalMs, paused }) {
  const [log, updateLog] = useServerState(apiBase, createConnectionLog);

  const record = (base, payload) => {
    const now = Date.now();
    startTransition(() => updateLog(base, (known) => recordConnections(known, payload, now)));
  };

  const streamStatus = useConnectionStream({ apiBase, accessKey, intervalMs, paused, onSnapshot: record });

  const refreshConnections = async (base = apiBase) => {
    record(base, await fetchJson(`${base}/connections`));
  };

  const closeConnections = async (ids) => {
    const wanted = normalizeConnectionIds(ids);
    if (wanted.length === 0) return;
    try {
      await fetchJson(`${apiBase}/connections/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: wanted })
      });
      await refreshConnections(apiBase);
    } catch (err) {
      console.warn('Failed to close connections:', err);
    }
  };

  return {
    connections: log.connections,
    closedConnections: log.closed,
    trafficSamples: log.samples,
    streamStatus,
    refreshConnections,
    closeConnections
  };
}
