import { useEffect, useMemo, useRef, useState } from 'react';
import { mainConfigUpdate, toMainEditorSections } from './mainConfig.js';
import { parseConfigJson } from '../common/configJson.js';
import {
  fetchJson,
  formatJson,
  formatJsonText
} from '../../dashboardShared';

export function useMainConfigEditor({
  apiBase,
  accessKey,
  notify,
  markHotReloadPending,
  configMainText,
  setConfigMainText,
  configMainStatus,
  setConfigMainStatus,
  setConfigMainDirty,
  configMainSaving,
  setConfigMainSaving,
  isFailedStatusText
}) {
  const owner = useMemo(() => ({ base: apiBase }), [apiBase, accessKey]);
  const request = useRef(null);
  const [loaded, setLoaded] = useState(null);
  const mainConfigReady = loaded?.owner === owner;
  const configMainPath = mainConfigReady ? loaded.path : '';

  useEffect(() => {
    setLoaded(null);
    setConfigMainText('{}');
    setConfigMainDirty(false);
    setConfigMainStatus('');
    setConfigMainSaving(false);
    return () => { request.current = null; };
  }, [owner]);

  const loadMainConfig = async (base = apiBase) => {
    if (base !== apiBase || (configMainSaving && mainConfigReady)) return;
    const token = {};
    request.current = token;
    setLoaded(null);
    setConfigMainStatus('Loading main config...');
    try {
      const preferredPath = configMainPath;
      const endpoint = preferredPath
        ? `${base}/config/main?path=${encodeURIComponent(preferredPath)}`
        : `${base}/config/main`;
      const resp = await fetchJson(endpoint);
      if (request.current !== token) return;
      const sections = toMainEditorSections(resp?.main);
      setLoaded({ owner, sections, path: resp.path || '' });
      setConfigMainText(formatJson(sections));
      setConfigMainDirty(false);
      if (resp.foundMain === false) {
        notify?.({ channel: 'main-config', message: 'Main config was not found.', tone: 'info' });
      }
      setConfigMainStatus('');
      return resp;
    } catch (err) {
      if (request.current !== token) return;
      const message = `Main config load failed: ${err.message}`;
      setConfigMainStatus(message);
      notify?.({ channel: 'main-config', message, tone: 'error' });
      throw err;
    }
  };

  const saveMainConfig = async () => {
    if (!mainConfigReady || configMainSaving) return;
    let parsed;
    try {
      parsed = parseConfigJson(configMainText);
    } catch (err) {
      setConfigMainStatus(`Invalid JSON5: ${err.message}`);
      return;
    }
    let update;
    try {
      update = mainConfigUpdate(loaded, owner, parsed);
    } catch (err) {
      setConfigMainStatus(err.message);
      return;
    }
    if (!update) {
      setConfigMainDirty(false);
      setConfigMainStatus('No changes to save. Omitted sections are kept.');
      return;
    }
    const token = {};
    request.current = token;
    setConfigMainSaving(true);
    notify?.({ channel: 'main-config', message: 'Saving main config...', tone: 'progress' });
    try {
      const resp = await fetchJson(`${apiBase}/config/main`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(update.body)
      });
      if (resp?.ok !== true) throw new Error('Save was not confirmed.');
      // A late save belongs to its original server even after switching panels.
      markHotReloadPending?.('all', apiBase);
      if (request.current !== token) return;
      setLoaded({ owner, sections: update.sections, path: resp.path || configMainPath });
      setConfigMainDirty(false);
      setConfigMainStatus('');
      notify?.({ channel: 'main-config', message: 'Main config saved. Hot reload or restart core to apply.', tone: 'success' });
    } catch (err) {
      if (request.current !== token) return;
      setConfigMainStatus('');
      notify?.({ channel: 'main-config', message: `Main config save failed: ${err.message}`, tone: 'error' });
    } finally {
      if (request.current === token) setConfigMainSaving(false);
    }
  };

  const resetMainConfigEditor = () => {
    if (!mainConfigReady || configMainSaving) return;
    request.current = {};
    setConfigMainText(formatJson(loaded.sections));
    setConfigMainDirty(false);
    setConfigMainStatus('');
    notify?.({ channel: 'main-config', message: 'Main editor reset to the loaded config.', tone: 'info' });
  };

  const formatMainConfigEditor = async () => {
    if (!mainConfigReady || configMainSaving) return;
    const token = request.current;
    try {
      const next = await formatJsonText(configMainText);
      if (request.current !== token) return;
      setConfigMainText(current => current === configMainText ? next : current);
      setConfigMainDirty(true);
      if (configMainStatus && !isFailedStatusText(configMainStatus)) {
        setConfigMainStatus('');
      }
    } catch (err) {
      if (request.current === token) setConfigMainStatus(`Invalid JSON5: ${err.message}`);
    }
  };

  return {
    mainConfigReady,
    configMainPath,
    loadMainConfig,
    saveMainConfig,
    resetMainConfigEditor,
    formatMainConfigEditor
  };
}
