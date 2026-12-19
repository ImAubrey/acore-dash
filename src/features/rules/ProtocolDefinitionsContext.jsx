import { createContext, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { withAccessKey } from '../../dashboardShared';
import { emptyProtocolState, protocolEditorReducer } from './protocolEditorState';
import { parseProtocolDraft, requestProtocolDefinitions } from './protocolDefinitions';

export const ProtocolDefinitionsContext = createContext(null);
export const useProtocolDefinitions = () => useContext(ProtocolDefinitionsContext);
// Keep unfinished edits when navigating or switching nodes in this tab. Never persist credentials or drafts to disk.
const drafts = new Map();
function ScopedProtocolProvider({ children, scope, apiBase, accessKey, enabled, uiLanguage }) {
  const [state, dispatch] = useReducer(protocolEditorReducer, undefined, () => drafts.get(scope) || emptyProtocolState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const controllerRef = useRef(null);
  const initializedRef = useRef(false);
  const parsed = useMemo(() => parseProtocolDraft(state.texts, state.snapshot?.builtins), [state.texts, state.snapshot]);
  const perform = async (kind) => {
    if (stateRef.current.busy) return;
    const current = stateRef.current;
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    dispatch({ type: 'busy', value: kind });
    try {
      const url = `${apiBase}/config/protocols${kind === 'validate' ? '/validate' : ''}`;
      const method = kind === 'load' ? 'GET' : kind === 'save' ? 'PUT' : 'POST';
      const draft = parseProtocolDraft(current.texts, current.snapshot?.builtins);
      if (method !== 'GET' && draft.error) throw new Error(draft.error);
      const options = { method, accessKey, signal: controller.signal, ...(method === 'GET' ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: current.snapshot.version, definitions: draft.definitions })
      }) };
      const data = await requestProtocolDefinitions(url, withAccessKey(options, url));
      if (controller.signal.aborted) return;
      if (kind === 'validate') dispatch({ type: 'validated' });
      else dispatch({ type: 'loaded', data, saved: kind === 'save' });
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: 'error', error });
    }
  };

  useEffect(() => {
    if (!enabled || initializedRef.current) return;
    initializedRef.current = true;
    if (!stateRef.current.dirty) perform('load');
  }, [enabled]);
  useEffect(() => () => { controllerRef.current?.abort(); initializedRef.current = false; }, []);
  useEffect(() => {
    if (state.dirty) drafts.set(scope, { ...state, busy: '', error: null, notice: '' });
    else drafts.delete(scope);
  }, [state, scope]);
  useEffect(() => {
    if (!state.dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty]);
  return <ProtocolDefinitionsContext.Provider value={{ ...state, parsed, dispatch, perform, uiLanguage, scope }}>
    {children}
  </ProtocolDefinitionsContext.Provider>;
}

export function ProtocolDefinitionsProvider({ children, apiBase, accessKey, enabled, uiLanguage }) {
  return <ScopedProtocolProvider key={JSON.stringify([apiBase, accessKey])} scope={JSON.stringify([apiBase, accessKey])}
    apiBase={apiBase} accessKey={accessKey} enabled={enabled} uiLanguage={uiLanguage}>{children}</ScopedProtocolProvider>;
}
