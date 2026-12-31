import { useEffect, useRef, useState } from 'react';
import {
  DETAIL_COLUMNS,
  UI_STATE_SAVE_DELAY_MS,
  buildUiStatePayload,
  fetchJson,
  normalizeDetailColumnsVisible,
  normalizeUiState
} from '../../dashboardShared';

const DEFAULT_COLUMNS = DETAIL_COLUMNS.map((column) => column.key);

const readUiState = (resp) => {
  const { nodesLocked, detailColumns, ...stored } = normalizeUiState(resp);
  return {
    groupSelections: nodesLocked,
    logsDisabled: stored.logsDisabled ?? true,
    logsPaused: stored.logsPaused ?? false,
    autoScroll: stored.autoScroll ?? true,
    logLevel: stored.logLevel || 'default',
    connViewMode: stored.connViewMode || 'current',
    connStreamPaused: stored.connStreamPaused ?? false,
    connSortKey: stored.connSortKey || 'default',
    connSortDir: stored.connSortDir || 'desc',
    detailColumnsVisible: normalizeDetailColumnsVisible(detailColumns || DEFAULT_COLUMNS)
  };
};

const toPayload = (values) => JSON.stringify(buildUiStatePayload(values));

const postUiState = (base, body) => {
  fetchJson(`${base}/ui/state`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body
  }).catch(() => {});
};

/**
 * The view choices a server keeps for the console: which nodes are picked,
 * how connections are listed and what the log shows. They are written back
 * shortly after a change, and only then.
 */
export function useUiState({ apiBase, accessKey }) {
  const [state, setState] = useState(() => ({ base: null, path: '', values: readUiState(null) }));
  // The nodes picked when the state was read; useNodeGroups applies them once.
  const lockedSelections = useRef(null);
  const saved = useRef('');
  const pending = useRef(null);
  const { values } = state;
  const loaded = state.base === apiBase;

  const [setUi] = useState(() => Object.fromEntries(Object.keys(values).map((key) => [
    key,
    (change) => setState((previous) => {
      const value = typeof change === 'function' ? change(previous.values[key]) : change;
      return Object.is(value, previous.values[key])
        ? previous
        : { ...previous, values: { ...previous.values, [key]: value } };
    })
  ])));

  useEffect(() => {
    let cancelled = false;
    // Everything but the picked nodes looks the same until the answer is there.
    lockedSelections.current = null;
    setState((previous) => ({ base: null, path: '', values: { ...previous.values, groupSelections: {} } }));
    fetchJson(`${apiBase}/ui/state`).then((resp) => {
      if (cancelled) return;
      const next = readUiState(resp);
      saved.current = toPayload(next);
      lockedSelections.current = Object.keys(next.groupSelections).length > 0 ? next.groupSelections : null;
      setState({ base: apiBase, path: resp?.path || '', values: next });
    }, () => {
      // Without the stored choices nothing is written, so they are not lost.
    });
    return () => {
      cancelled = true;
    };
  }, [apiBase, accessKey]);

  useEffect(() => {
    if (!loaded) return;
    if (pending.current?.base === apiBase) window.clearTimeout(pending.current.timer);
    pending.current = null;
    const body = toPayload(values);
    if (body === saved.current) return;
    pending.current = {
      base: apiBase,
      timer: window.setTimeout(() => {
        saved.current = body;
        postUiState(apiBase, body);
      }, UI_STATE_SAVE_DELAY_MS)
    };
  }, [values, loaded, apiBase]);

  return { ui: values, setUi, uiStateLoaded: loaded, uiStatePath: state.path, lockedSelections };
}
