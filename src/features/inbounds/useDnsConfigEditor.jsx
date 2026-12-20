import { parseConfigJson } from '../common/configJson.js';
import { useRef, useState } from 'react';
import {
  fetchJson,
  toDnsEditorSection,
  formatJson,
  formatJsonText,
  isPlainObject,
  hasOwn
} from '../../dashboardShared';

export function useDnsConfigEditor({
  apiBase,
  notify,
  markHotReloadPending,
  configDnsPath,
  setConfigDnsPath,
  configDnsText,
  setConfigDnsText,
  configDnsRootLoaded,
  setConfigDnsRootLoaded,
  configDnsStatus,
  setConfigDnsStatus,
  configDnsDirty,
  setConfigDnsDirty,
  configDnsSaving,
  setConfigDnsSaving,
  isFailedStatusText
}) {
  const [loadedBase, setLoadedBase] = useState(null);
  const currentLoad = useRef(0);
  const dnsConfigReady = loadedBase === apiBase;

  const loadDnsConfig = async (base = apiBase) => {
    const loadId = ++currentLoad.current;
    setConfigDnsStatus('');
    try {
      const preferredPath = loadedBase === base ? String(configDnsPath || '').trim() : '';
      const endpoint = preferredPath
        ? `${base}/config/main?path=${encodeURIComponent(preferredPath)}`
        : `${base}/config/main`;
      const resp = await fetchJson(endpoint);
      if (loadId !== currentLoad.current) return resp;
      const main = resp && typeof resp.main === 'object' && !Array.isArray(resp.main) ? resp.main : {};
      const dns = toDnsEditorSection(main);
      setConfigDnsRootLoaded(main);
      setConfigDnsText(formatJson(dns));
      setConfigDnsPath(resp.path || '');
      setConfigDnsDirty(false);
      setLoadedBase(base);
      const hasDns = hasOwn(main, 'dns') || hasOwn(main, 'DNS');
      if (!hasDns) {
        notify?.({ channel: 'dns-config', message: 'DNS section was not found; saving will create it.', tone: 'info' });
      }
      setConfigDnsStatus('');
      return resp;
    } catch (err) {
      if (loadId === currentLoad.current) {
        const message = `DNS config load failed: ${err.message}`;
        setConfigDnsStatus(message);
        notify?.({ channel: 'dns-config', message, tone: 'error' });
      }
      throw err;
    }
  };

  const saveDnsConfig = async () => {
    if (!dnsConfigReady || configDnsSaving) return;
    let parsed;
    try {
      parsed = parseConfigJson(configDnsText);
    } catch (err) {
      setConfigDnsStatus(`Invalid JSON5: ${err.message}`);
      return;
    }
    if (!isPlainObject(parsed)) {
      setConfigDnsStatus('dns must be a JSON object.');
      return;
    }
    const nextMain = isPlainObject(configDnsRootLoaded) ? { ...configDnsRootLoaded } : {};
    nextMain.dns = parsed;
    if (hasOwn(nextMain, 'DNS')) {
      delete nextMain.DNS;
    }
    const loadId = currentLoad.current;
    setConfigDnsSaving(true);
    notify?.({ channel: 'dns-config', message: 'Saving DNS config...', tone: 'progress' });
    try {
      const resp = await fetchJson(`${apiBase}/config/main`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          main: { dns: parsed },
          path: configDnsPath || undefined
        })
      });
      if (loadId !== currentLoad.current) return;
      if (resp?.path) {
        setConfigDnsPath(resp.path);
      }
      setConfigDnsRootLoaded(nextMain);
      setConfigDnsDirty(false);
      setConfigDnsStatus('');
      markHotReloadPending?.('dns', apiBase);
      notify?.({ channel: 'dns-config', message: 'DNS config saved. Hot reload core to apply.', tone: 'success' });
    } catch (err) {
      if (loadId === currentLoad.current) {
        setConfigDnsStatus('');
        notify?.({ channel: 'dns-config', message: `DNS config save failed: ${err.message}`, tone: 'error' });
      }
    } finally {
      setConfigDnsSaving(false);
    }
  };

  const resetDnsEditor = () => {
    setConfigDnsText(formatJson(toDnsEditorSection(configDnsRootLoaded)));
    setConfigDnsDirty(false);
    setConfigDnsStatus('');
    notify?.({ channel: 'dns-config', message: 'DNS editor reset to the loaded config.', tone: 'info' });
  };

  const formatDnsEditor = async () => {
    try {
      const next = await formatJsonText(configDnsText);
      setConfigDnsText(current => current === configDnsText ? next : current);
      setConfigDnsDirty(true);
      if (configDnsStatus && !isFailedStatusText(configDnsStatus)) {
        setConfigDnsStatus('');
      }
    } catch (err) {
      setConfigDnsStatus(`Invalid JSON5: ${err.message}`);
    }
  };

  return {
    dnsConfigReady,
    loadDnsConfig,
    saveDnsConfig,
    resetDnsEditor,
    formatDnsEditor
  };
}
