import { useEffect, useState } from 'react';
import {
  EMPTY_DNS_CACHE_STATS,
  DNS_CACHE_NETWORK_ERROR_REGEX,
  fetchJson,
  isUnknownAddress,
  normalizeDnsCacheStats
} from '../../dashboardShared';
import { keepSame } from '../common/sameJson.js';
import { NO_SUBSCRIPTION_STATUS, readSubscriptionStatus } from '../subscriptions/subscriptionStatus.js';
import { useServerState } from './useServerState';

const toList = (value) => (Array.isArray(value) ? value : []);

const createServerData = () => ({
  outbounds: [],
  groups: [],
  statusByTag: {},
  dnsCache: { ...EMPTY_DNS_CACHE_STATS },
  rulesData: {
    dynamicRules: [],
    dynamicRuleFamilies: [],
    dynamicRulesTruncated: 0,
    activeTriggers: [],
    receivedAt: 0,
    updatedAt: ''
  },
  rulesError: '',
  subscriptionStatus: NO_SUBSCRIPTION_STATUS,
  settingsPath: '',
  startupInfo: { available: false, detail: '' }
});

/**
 * What the running core reports about itself. Every answer replaces the last
 * one in place; nothing is emptied while the next one is on its way.
 */
export function useServerData({ apiBase, apiBaseRef, accessKey, notify, refreshConnections }) {
  const [data, update] = useServerState(apiBase, createServerData);
  const [dnsCacheFlushBusy, setDnsCacheFlushBusy] = useState(false);
  const patch = (base, change) => update(base, (known) => ({
    ...known,
    ...(typeof change === 'function' ? change(known) : change)
  }));

  const fetchNodes = async (base = apiBase) => {
    const nodes = await fetchJson(`${base}/nodes`);
    patch(base, (known) => ({
      outbounds: keepSame(known.outbounds, nodes?.outbounds || []),
      groups: keepSame(known.groups, nodes?.groups || []),
      statusByTag: keepSame(known.statusByTag, nodes?.statuses || {})
    }));
    return nodes;
  };

  /** The Refresh button of the nodes page. */
  const refreshNodes = async () => {
    const announce = (message, tone) => notify({ channel: 'nodes-refresh', message, tone });
    announce('Refreshing nodes...', 'progress');
    try {
      const [nodes] = await Promise.all([fetchNodes(), refreshConnections()]);
      const warnings = Object.entries(nodes?.errors || {}).map(([key, value]) => `${key}: ${value}`).join(' | ');
      if (warnings) announce(`Nodes refreshed with warnings: ${warnings}`, 'info');
      else announce('Nodes refreshed.', 'success');
    } catch (err) {
      announce(`Nodes refresh failed: ${err.message}`, 'error');
    }
  };

  const fetchDnsCache = async (base = apiBase) => {
    try {
      const dnsCache = normalizeDnsCacheStats(await fetchJson(`${base}/dns/cache`));
      patch(base, { dnsCache: { ...dnsCache, updatedAt: dnsCache.updatedAt || new Date().toISOString() } });
    } catch (err) {
      const reason = String(err?.message || '').trim();
      patch(base, (known) => ({
        dnsCache: {
          ...known.dnsCache,
          available: false,
          error: DNS_CACHE_NETWORK_ERROR_REGEX.test(reason) ? '' : reason,
          updatedAt: new Date().toISOString()
        }
      }));
    }
  };

  const flushDnsCache = async () => {
    if (dnsCacheFlushBusy) return;
    const announce = (message, tone) => notify({ channel: 'dns-cache', message, tone });
    setDnsCacheFlushBusy(true);
    announce('Flushing DNS cache...', 'progress');
    try {
      await fetchJson(`${apiBase}/dns/cache/flush`, { method: 'POST' });
      await fetchDnsCache();
      announce('DNS cache flushed.', 'success');
    } catch (err) {
      announce(`DNS cache flush failed: ${err.message}`, 'error');
    } finally {
      setDnsCacheFlushBusy(false);
    }
  };

  const fetchRules = async (base = apiBase) => {
    try {
      const rules = await fetchJson(`${base}/rules/runtime`);
      patch(base, {
        rulesData: {
          dynamicRules: toList(rules?.dynamicRules),
          dynamicRuleFamilies: toList(rules?.dynamicRuleFamilies),
          dynamicRulesTruncated: Number(rules?.dynamicRulesTruncated) || 0,
          activeTriggers: toList(rules?.activeTriggers),
          receivedAt: Date.now(),
          updatedAt: rules?.updatedAt || ''
        },
        rulesError: ''
      });
    } catch (err) {
      patch(base, { rulesError: `Rules failed: ${err.message}` });
    }
  };

  // Older cores do not know the address. Any other failure keeps what is shown.
  const fetchSubscriptionStatus = async (base = apiBase) => {
    try {
      const status = readSubscriptionStatus(await fetchJson(`${base}/subscription/status`));
      patch(base, (known) => ({ subscriptionStatus: keepSame(known.subscriptionStatus, status) }));
    } catch (err) {
      if (isUnknownAddress(err)) patch(base, { subscriptionStatus: { ...NO_SUBSCRIPTION_STATUS, missing: true } });
    }
  };

  const loadSettings = async (base = apiBase) => {
    try {
      const settings = await fetchJson(`${base}/settings`);
      patch(base, {
        settingsPath: settings?.path || '',
        startupInfo: settings?.startupInfo || { available: false, detail: '' }
      });
    } catch (err) {
      if (base !== apiBaseRef.current) return;
      notify({ channel: 'settings-load', message: `Settings load failed: ${err.message}`, tone: 'error' });
    }
  };

  useEffect(() => {
    loadSettings();
  }, [apiBase, accessKey]);

  return {
    ...data,
    dnsCacheFlushBusy,
    fetchNodes,
    refreshNodes,
    fetchDnsCache,
    flushDnsCache,
    fetchRules,
    fetchSubscriptionStatus,
    loadSettings
  };
}
