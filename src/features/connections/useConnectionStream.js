import { useEffect, useRef, useState } from 'react';
import { appendAccessKeyParam, parseConnectionsPayload } from '../../dashboardShared';
import {
  applyConnectionStreamMessage,
  createConnectionStreamState,
  isConnectionStreamFrame,
  readConnectionStream
} from './connectionStream';

// Snapshots are drawn at most this often, and less often in a hidden tab.
const APPLY_INTERVAL_MS = 120;
const HIDDEN_APPLY_INTERVAL_MS = 250;
// Silence of this many refresh intervals means that the stream is stuck.
const STALE_INTERVALS = 4;
const STALE_MIN_MS = 4000;
const RETRY_DELAY_MS = 5000;
// Deltas that keep failing to apply: stream full snapshots instead.
const MAX_RESYNCS = 3;
const EVENT_SOURCE_CLOSED = 2;

// With deltas, the kernel's tagged messages go to the stream table as they
// are; anything else is a snapshot, read as before.
const readMessage = (raw, deltas) => {
  if (!deltas) return parseConnectionsPayload(raw);
  let value;
  try {
    value = JSON.parse(raw);
  } catch (_err) {
    return null;
  }
  return isConnectionStreamFrame(value) ? value : parseConnectionsPayload(value);
};

/**
 * Follows the live connections of a server. One stream serves every page: it
 * opens with the console and changes only with the server, the access key or
 * the refresh interval, or when it is paused.
 */
export function useConnectionStream({ apiBase, accessKey, intervalMs, paused, onSnapshot }) {
  const [status, setStatus] = useState('connecting');
  const receive = useRef(onSnapshot);
  receive.current = onSnapshot;

  useEffect(() => {
    if (paused) return undefined;
    let disposed = false;
    let source = null;
    let retryTimer = null;
    let applyTimer = null;
    let pending = null;
    let appliedAt = 0;
    let receivedAt = 0;
    let askForDeltas = true;
    let resyncs = 0;
    const staleMs = Math.max(intervalMs * STALE_INTERVALS, STALE_MIN_MS);

    const applyPending = () => {
      applyTimer = null;
      const read = pending;
      pending = null;
      if (!read || disposed) return;
      appliedAt = Date.now();
      // Only the newest state of the table is built.
      const payload = read();
      if (payload) receive.current(apiBase, payload);
    };

    const offer = (read) => {
      if (disposed) return;
      pending = read;
      receivedAt = Date.now();
      if (applyTimer !== null) return;
      const interval = document.hidden ? HIDDEN_APPLY_INTERVAL_MS : APPLY_INTERVAL_MS;
      applyTimer = window.setTimeout(applyPending, Math.max(0, appliedAt + interval - receivedAt));
    };

    const fetchSnapshot = async () => {
      try {
        const response = await fetch(appendAccessKeyParam(`${apiBase}/connections`, accessKey));
        if (!response.ok || disposed) return;
        const payload = parseConnectionsPayload(await response.text());
        if (payload) offer(() => payload);
      } catch (_err) {
        // The stream or the next check brings the table.
      }
    };

    // Each connection of the stream starts with a full snapshot. With
    // deltas, every message after it is applied to this connection's table.
    const open = () => {
      const deltas = askForDeltas;
      const table = createConnectionStreamState();
      let received = false;
      const current = new EventSource(appendAccessKeyParam(
        `${apiBase}/connections/stream?interval=${intervalMs}${deltas ? '&delta=1' : ''}`,
        accessKey
      ));
      source = current;
      const isCurrent = () => !disposed && source === current;
      const reopen = () => {
        current.close();
        open();
      };
      current.onopen = () => {
        if (isCurrent()) setStatus('live');
      };
      current.onmessage = (event) => {
        if (!isCurrent()) return;
        received = true;
        const message = readMessage(event.data, deltas);
        if (!message) return;
        if (!applyConnectionStreamMessage(table, message)) {
          // A delta that does not continue the table: reconnect, and the
          // kernel starts again with a full snapshot.
          resyncs += 1;
          if (resyncs >= MAX_RESYNCS) askForDeltas = false;
          reopen();
          return;
        }
        if (message.type === 'delta') resyncs = 0;
        offer(() => readConnectionStream(table));
        setStatus('live');
      };
      current.onerror = () => {
        if (!isCurrent()) return;
        if (current.readyState === EVENT_SOURCE_CLOSED) {
          // Something refused the parameter before the first message.
          if (deltas && !received) {
            askForDeltas = false;
            reopen();
            return;
          }
          // The browser does not retry a refused stream by itself.
          retryTimer = window.setTimeout(() => {
            askForDeltas = resyncs < MAX_RESYNCS;
            open();
          }, RETRY_DELAY_MS);
        }
        setStatus('reconnecting');
      };
    };

    const onVisibilityChange = () => {
      if (!document.hidden && !pending) fetchSnapshot();
    };

    setStatus('connecting');
    fetchSnapshot();
    open();
    const staleTimer = window.setInterval(() => {
      if (Date.now() - receivedAt >= staleMs) fetchSnapshot();
    }, staleMs);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      disposed = true;
      source.close();
      window.clearTimeout(retryTimer);
      window.clearTimeout(applyTimer);
      window.clearInterval(staleTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [apiBase, accessKey, intervalMs, paused]);

  return paused ? 'paused' : status;
}
