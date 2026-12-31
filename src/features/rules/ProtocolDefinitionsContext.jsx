import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { withAccessKey } from '../../dashboardShared';
import { useStableActions } from '../common/useStableActions';
import { useServerState } from '../server/useServerState';
import { emptyProtocolState, protocolEditorReducer } from './protocolEditorState';
import { parseProtocolDraft, requestProtocolDefinitions } from './protocolDefinitions';

export const ProtocolDefinitionsContext = createContext(null);
export const useProtocolDefinitions = () => useContext(ProtocolDefinitionsContext);

// Keep unfinished edits when navigating or switching nodes in this tab. Never persist credentials or drafts to disk.
const drafts = new Map();
const readDraft = (scope) => drafts.get(scope) || emptyProtocolState;

/**
 * The protocol definitions of the current server and their unsaved edits.
 * They are read when a rule editor first needs them (`enabled`).
 */
export function ProtocolDefinitionsProvider({ children, apiBase, accessKey, enabled, uiLanguage, notify }) {
  const scope = JSON.stringify([apiBase, accessKey]);
  const [state, update] = useServerState(scope, readDraft);
  const controllerRef = useRef(null);
  const loadedScope = useRef(null);
  const parsed = useMemo(() => parseProtocolDraft(state.texts, state.snapshot?.builtins), [state.texts, state.snapshot]);

  const dispatch = (action) => update(scope, (known) => protocolEditorReducer(known, action));

  const request = (method, path = '', definitions, signal) => {
    const url = `${apiBase}/config/protocols${path}`;
    const options = { method, accessKey, signal, ...(definitions ? {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: state.snapshot.version, definitions })
    } : {}) };
    return requestProtocolDefinitions(url, withAccessKey(options, url));
  };

  /** Reads the definitions (`load`) or has the core take over the whole draft (`save`). */
  const perform = async (kind) => {
    if (state.busy) return;
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    dispatch({ type: 'busy', value: kind });
    try {
      if (kind === 'save' && parsed.error) throw new Error(parsed.error);
      const data = kind === 'save'
        ? await request('PUT', '', parsed.definitions, controller.signal)
        : await request('GET', '', undefined, controller.signal);
      if (controller.signal.aborted) return;
      dispatch({ type: 'loaded', data });
      if (kind === 'save') {
        notify({
          channel: 'protocol-definitions',
          message: uiLanguage?.startsWith('zh') ? '协议定义已保存并生效。' : 'Protocol definitions saved and applied.',
          tone: 'success'
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: 'error', error });
    }
  };

  /** Has the core check a set of definitions; it keeps nothing of it. */
  const validate = (definitions) => request('POST', '/validate', definitions);

  useEffect(() => {
    if (!enabled || loadedScope.current === scope) return;
    loadedScope.current = scope;
    if (!state.dirty) perform('load');
  }, [enabled, scope]);
  useEffect(() => () => {
    controllerRef.current?.abort();
    loadedScope.current = null;
  }, [scope]);
  useEffect(() => {
    if (state.dirty) drafts.set(scope, { ...state, busy: '', error: null });
    else drafts.delete(scope);
  }, [state, scope]);
  useEffect(() => {
    if (!state.dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty]);

  const actions = useStableActions({ dispatch, perform, validate });
  const value = useMemo(
    () => ({ ...state, ...actions, parsed, uiLanguage, scope }),
    [state, parsed, uiLanguage, scope]
  );
  return <ProtocolDefinitionsContext.Provider value={value}>{children}</ProtocolDefinitionsContext.Provider>;
}
