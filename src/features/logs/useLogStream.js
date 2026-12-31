import { useEffect, useRef, useState } from 'react';
import { appendAccessKeyParam } from '../../dashboardShared';
import { usePageActive } from '../common/pageActive';
import { useServerState } from '../server/useServerState';
import { LOG_MAX_LINES } from './logLines';

const TAIL = 200;
const RETRY_DELAY_MS = 5000;
// A stream that opens faster than this never shows as "connecting".
const QUIET_CONNECT_MS = 400;
const EVENT_SOURCE_CLOSED = 2;

const NO_LINES = [];
const createLines = () => NO_LINES;

let lastLineId = 0;
// The newest line comes first. The id keeps a line's element when others arrive.
const readLines = (lines) => (Array.isArray(lines) ? lines : [])
  .map((text) => ({ id: (lastLineId += 1), text: String(text || '') }))
  .reverse();

const add = (incoming, lines) => [...incoming, ...lines].slice(0, LOG_MAX_LINES);

/**
 * Follows the log of a server while its page is on screen. The lines stay when
 * the page is left, and are replaced once the reopened stream sends its tail.
 */
export function useLogStream({ apiBase, accessKey, level, disabled, paused }) {
  const running = usePageActive() && !disabled;
  const [lines, update] = useServerState(apiBase, createLines);
  const [status, setStatus] = useState('connecting');
  // What arrives during a pause; `replace` when it begins with a new tail.
  const held = useRef(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    held.current = null;
    if (disabled) update(apiBase, NO_LINES);
  }, [apiBase, disabled]);

  useEffect(() => {
    if (!running) return undefined;
    let source = null;
    let retryTimer = null;
    const url = appendAccessKeyParam(
      `${apiBase}/logs/stream?tail=${TAIL}&level=${encodeURIComponent(level)}`,
      accessKey
    );

    const receive = (incoming, replace) => {
      if (pausedRef.current) {
        const known = held.current;
        held.current = {
          replace: replace || Boolean(known?.replace),
          lines: add(incoming, replace ? NO_LINES : known?.lines || NO_LINES)
        };
        return;
      }
      update(apiBase, (shown) => add(incoming, replace ? NO_LINES : shown));
    };

    const open = () => {
      source = new EventSource(url);
      source.onopen = () => {
        window.clearTimeout(connectingTimer);
        setStatus('live');
      };
      source.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch (_err) {
          return;
        }
        if (message.type === 'error') setStatus('error');
        else if (message.type === 'init') receive(readLines(message.lines), true);
        else if (message.type === 'append' && message.lines?.length > 0) receive(readLines(message.lines), false);
      };
      source.onerror = () => {
        window.clearTimeout(connectingTimer);
        setStatus('reconnecting');
        // The browser does not retry a refused stream by itself.
        if (source.readyState === EVENT_SOURCE_CLOSED) retryTimer = window.setTimeout(open, RETRY_DELAY_MS);
      };
    };

    const connectingTimer = window.setTimeout(() => setStatus('connecting'), QUIET_CONNECT_MS);
    open();
    return () => {
      source.close();
      window.clearTimeout(connectingTimer);
      window.clearTimeout(retryTimer);
    };
  }, [running, apiBase, accessKey, level]);

  useEffect(() => {
    const waiting = held.current;
    if (paused || !waiting) return;
    held.current = null;
    update(apiBase, (shown) => (waiting.replace ? waiting.lines : add(waiting.lines, shown)));
  }, [paused]);

  return { lines, status: disabled ? 'disabled' : status };
}
