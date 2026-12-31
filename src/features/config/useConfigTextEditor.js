import { useMemo, useRef } from 'react';
import { fetchJson, formatJson, formatJsonText } from '../../dashboardShared';
import { parseConfigJson } from '../common/configJson.js';
import { useStableActions } from '../common/useStableActions';
import { useServerState } from '../server/useServerState';
import { MAIN_CONFIG_PARTS } from './mainConfigParts';

const EMPTY = { loaded: null, text: '{}', dirty: false, status: '', error: '', saving: false };
const createState = () => EMPTY;

/**
 * Text editor for one part of the main config, see MAIN_CONFIG_PARTS. The
 * text stays on screen while it is read again, and an unsaved edit is never
 * replaced unless that is asked for with `force`.
 */
export function useConfigTextEditor(partName, { apiBase, accessKey, notify, markHotReloadPending }) {
  const part = MAIN_CONFIG_PARTS[partName];
  // A new server or access key starts over, also when it is one used before.
  const owner = useMemo(() => ({ base: apiBase }), [apiBase, accessKey]);
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const [state, update] = useServerState(owner, createState);
  const { loaded, text, dirty, status, error, saving } = state;
  const ready = loaded !== null;
  // The last request or edit; an older answer is dropped.
  const latest = useRef(null);

  const patch = (change) => update(owner, (known) => ({ ...known, ...change }));
  const announce = (message, tone = 'success') => {
    if (currentOwner.current === owner) notify({ channel: part.channel, message, tone });
  };

  const load = async ({ silent = false, force = false } = {}) => {
    if (saving || (dirty && !force)) return;
    const request = {};
    latest.current = request;
    try {
      const query = loaded?.path ? `?path=${encodeURIComponent(loaded.path)}` : '';
      const resp = await fetchJson(`${apiBase}/config/main${query}`);
      if (latest.current !== request) return;
      const value = part.read(resp);
      patch({ loaded: { value, path: resp?.path || '' }, text: formatJson(value), dirty: false, status: '', error: '' });
      if (force) announce(`${part.title} reloaded.`);
      else if (!ready && !silent && part.missing(resp)) announce(part.missing(resp), 'info');
    } catch (err) {
      if (latest.current !== request) return;
      const message = `${part.title} load failed: ${err.message}`;
      patch({ error: message });
      if (!silent) announce(message, 'error');
    }
  };

  const changeText = (value, message = '') => {
    latest.current = null;
    patch({ text: value, dirty: true, status: message });
  };

  const setStatus = (message) => patch({ status: message });

  const save = async () => {
    if (!ready || saving) return;
    let change;
    try {
      let edited;
      try {
        edited = parseConfigJson(text);
      } catch (err) {
        throw new Error(`Invalid JSON5: ${err.message}`);
      }
      change = part.update({ owner, sections: loaded.value, path: loaded.path }, owner, edited);
    } catch (err) {
      setStatus(err.message);
      return;
    }
    if (!change) {
      patch({ dirty: false, status: 'No changes to save. Omitted sections are kept.' });
      return;
    }
    latest.current = null;
    patch({ saving: true, status: '' });
    announce(`Saving ${part.title}...`, 'progress');
    try {
      const resp = await fetchJson(`${apiBase}/config/main`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change.body)
      });
      if (resp?.ok !== true) throw new Error(resp?.error || 'Save was not confirmed.');
      // A late save belongs to its original server even after switching panels.
      markHotReloadPending(part.reloadTarget, apiBase);
      update(owner, (known) => ({
        ...known,
        loaded: { value: change.value, path: resp?.path || loaded.path },
        dirty: known.text !== text
      }));
      announce(`${part.title} saved. ${part.applyHint}`);
    } catch (err) {
      announce(`${part.title} save failed: ${err.message}`, 'error');
    } finally {
      patch({ saving: false });
    }
  };

  const reset = () => {
    if (!ready || saving) return;
    latest.current = null;
    patch({ text: formatJson(loaded.value), dirty: false, status: '' });
    announce(`${part.title} reset to what was loaded.`, 'info');
  };

  const format = async () => {
    if (!ready || saving) return;
    try {
      const formatted = await formatJsonText(text);
      update(owner, (known) => (known.text === text
        ? { ...known, text: formatted, dirty: known.dirty || formatted !== text, status: '' }
        : known));
    } catch (err) {
      setStatus(`Invalid JSON5: ${err.message}`);
    }
  };

  const actions = useStableActions({ load, changeText, setStatus, save, reset, format });
  return useMemo(
    () => ({ ready, path: loaded?.path || '', text, dirty, status, error, saving, ...actions }),
    [state]
  );
}
