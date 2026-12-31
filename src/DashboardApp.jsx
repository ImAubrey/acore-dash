import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppFrame } from './app/frame/AppFrame';
import { PageOutlet } from './app/frame/PageOutlet';
import { Topbar } from './app/frame/Topbar';
import { PAGES, getVisiblePages, resolveDisplayPage } from './app/pages.jsx';
import { useHashPage } from './app/useHashPage';
import { usePageData } from './app/usePageData';
import { usePageInterval } from './features/common/pageActive';
import { dismissToast, toast, toastReducer } from './features/common/toast';
import { ToastViewport } from './features/common/ToastViewport';
import { useMediaQuery } from './features/common/useMediaQuery';
import { useStableActions } from './features/common/useStableActions';
import { useConfigItemEditor } from './features/config/useConfigItemEditor';
import { useConfigSections } from './features/config/useConfigSections';
import { useConfigTextEditor } from './features/config/useConfigTextEditor';
import { useConnections } from './features/connections/useConnections';
import { AppModals } from './features/modals/AppModals';
import { useInfoDialog } from './features/modals/useInfoDialog';
import { useNodeGroups } from './features/nodes/useNodeGroups';
import { ProtocolDefinitionsProvider } from './features/rules/ProtocolDefinitionsContext';
import { useServerData } from './features/server/useServerData';
import { useControlActions } from './features/settings/useControlActions';
import { useHotReloadPending } from './features/settings/useHotReloadPending';
import { useUiState } from './features/settings/useUiState';
import { useSubscriptionActions } from './features/subscriptions/useSubscriptionActions';
import {
  API_BASE_STORAGE_KEY,
  addMetricsPanelHistoryEntry,
  getI18nText,
  getInitialAccessKey,
  getInitialApiBase,
  getInitialMetricsHttp,
  getInitialMetricsKey,
  getInitialMetricsPanelHistory,
  getInitialRefreshInterval,
  getInitialUiLanguage,
  getMetricsPanelId,
  getStoredServerAccessKey,
  getStoredServerRefreshInterval,
  normalizeAccessKey,
  normalizeApiBase,
  normalizeRefreshInterval,
  removeMetricsPanelHistoryEntry,
  saveMetricsPanelHistory,
  setStoredServerAccessKey,
  setStoredServerRefreshInterval
} from './dashboardShared';

// Wide enough for the firewall beside the routing rules.
const RULES_FIREWALL_COMBINED = '(min-width: 1180px)';
const RULES_REFRESH_MS = 2000;
const SUBSCRIPTION_REFRESH_MS = 5000;
// An older core cannot tell; it is asked again in case it is upgraded.
const SUBSCRIPTION_RETRY_MS = 60000;
// Messages about a server that make no sense once another one is chosen.
const SERVER_TOASTS = ['core-reload', 'core-restart', 'main-config', 'dns-config'];

export default function App() {
  const [page, setPage] = useHashPage();
  const rulesFirewallCombined = useMediaQuery(RULES_FIREWALL_COMBINED);
  const displayPage = resolveDisplayPage(page, { rulesFirewallCombined });
  const [uiLanguage] = useState(getInitialUiLanguage);
  const visiblePages = useMemo(
    () => getVisiblePages({ uiLanguage, rulesFirewallCombined }),
    [rulesFirewallCombined, uiLanguage]
  );
  const [toasts, toastDispatch] = useReducer(toastReducer, []);
  const notify = useCallback((input) => toastDispatch(toast(input)), []);
  const dismissNotification = useCallback((id) => toastDispatch(dismissToast(id)), []);

  const [apiBase, setApiBase] = useState(getInitialApiBase());
  const [metricsHttp, setMetricsHttp] = useState(getInitialMetricsHttp());
  const [metricsAccessKey, setMetricsAccessKey] = useState(getInitialMetricsKey());
  const [metricsPanelHistory, setMetricsPanelHistory] = useState(getInitialMetricsPanelHistory());
  const [metricsKeyVisible, setMetricsKeyVisible] = useState(false);
  const [accessKey, setAccessKey] = useState(getInitialAccessKey());
  const [connRefreshInterval, setConnRefreshInterval] = useState(getInitialRefreshInterval());
  const apiBaseRef = useRef(apiBase);
  apiBaseRef.current = apiBase;
  const currentMetricsPanelId = getMetricsPanelId(apiBase);
  const server = { apiBase, apiBaseRef, accessKey, notify };

  const { ui, setUi, uiStateLoaded, uiStatePath, lockedSelections } = useUiState(server);
  const {
    connections,
    closedConnections,
    trafficSamples,
    streamStatus,
    refreshConnections,
    closeConnections
  } = useConnections({ ...server, intervalMs: connRefreshInterval * 1000, paused: ui.connStreamPaused });
  const {
    outbounds,
    groups,
    statusByTag,
    dnsCache,
    dnsCacheFlushBusy,
    rulesData,
    rulesError,
    subscriptionStatus,
    settingsPath,
    startupInfo,
    fetchNodes,
    refreshNodes,
    fetchDnsCache,
    flushDnsCache,
    fetchRules,
    fetchSubscriptionStatus,
    loadSettings
  } = useServerData({ ...server, refreshConnections });
  const { groupHelpers, clearGroupOverride, selectGroupTarget } = useNodeGroups({
    ...server,
    groups,
    outbounds,
    statusByTag,
    groupSelections: ui.groupSelections,
    setGroupSelections: setUi.groupSelections,
    uiStateLoaded,
    lockedSelections,
    fetchNodes
  });

  const hotReload = useHotReloadPending(server);
  const { markHotReloadPending } = hotReload;
  const {
    sections,
    loadSection,
    reloadSection,
    editSection,
    commitSection,
    uploadDraft,
    discardDraft
  } = useConfigSections({ ...server, markHotReloadPending });
  const mainEditor = useConfigTextEditor('main', { ...server, markHotReloadPending });
  const dnsEditor = useConfigTextEditor('dns', { ...server, markHotReloadPending });
  const {
    itemEditor,
    deleteConfirm,
    openRulesModal,
    openDeleteConfirm,
    reorderRoutingRules,
    reorderFirewallRules,
    reorderDynamicRules,
    toggleFirewallRuleEnabled,
    toggleDynamicRuleEnabled
  } = useConfigItemEditor({ notify, sections, commitSection });
  const { saveSubscriptions, clearSubscriptions, toggleSubscription } = useSubscriptionActions({
    section: sections.subscription,
    commitSection,
    notify
  });
  const { info, openInfoModal } = useInfoDialog();

  const [connListMode, setConnListMode] = useState('live');
  const [connSearchQuery, setConnSearchQuery] = useState('');
  const [historySeed, setHistorySeed] = useState(null);

  const loadPageData = async (name, options) => {
    if (name === 'nodes') await fetchNodes().catch(() => {});
    else if (name === 'main') await mainEditor.load(options);
    else if (name === 'dns') await dnsEditor.load(options);
    else await loadSection(name, options);
  };
  const { reloadPageData } = usePageData({ page: displayPage, apiBase, accessKey, load: loadPageData });

  const rulesRuntimeShown = displayPage === 'rules'
    || displayPage === 'firewall'
    || displayPage === 'connections';
  usePageInterval(() => fetchRules(), RULES_REFRESH_MS, rulesRuntimeShown, apiBase);
  usePageInterval(
    () => fetchSubscriptionStatus(),
    subscriptionStatus.missing ? SUBSCRIPTION_RETRY_MS : SUBSCRIPTION_REFRESH_MS,
    displayPage === 'subscriptions',
    apiBase
  );

  useEffect(() => {
    SERVER_TOASTS.forEach(dismissNotification);
  }, [apiBase, accessKey]);

  const {
    hotReloadReady,
    hotReloadBusy,
    triggerHotReload,
    updateSubscriptions,
    delayTest,
    startDelayTest,
    restartCooldown,
    controlBusy,
    triggerRestart,
    unconfirmedReload,
    recheckReload,
    restartConfirm
  } = useControlActions({
    ...server,
    hotReload,
    hasDraft: Object.values(sections).some((section) => section.hasDraft),
    uploadDraft,
    startupInfo,
    fetchNodes,
    refreshAll: () => {
      refreshConnections().catch(() => {});
      loadSettings();
      fetchNodes().catch(() => {});
      reloadPageData();
    }
  });

  // 禁止修改 Metrics 密钥保存、恢复和面板切换逻辑，见控制台 AGENTS.md。
  const applyApiBase = (value) => {
    const raw = String(value || '').trim();
    const nextBase = normalizeApiBase(raw);
    const nextAccessKey = getStoredServerAccessKey(nextBase);
    const nextRefresh = getStoredServerRefreshInterval(nextBase);
    const scopedAccessKey = setStoredServerAccessKey(nextBase, nextAccessKey);
    const scopedRefresh = setStoredServerRefreshInterval(nextBase, nextRefresh);
    if (typeof window !== 'undefined') {
      if (raw) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, raw);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
    }
    setApiBase(nextBase);
    setAccessKey(scopedAccessKey);
    setMetricsAccessKey(scopedAccessKey);
    setConnRefreshInterval(scopedRefresh);
    return nextBase;
  };

  const applyAccessKey = (value, base = apiBase) => {
    const raw = setStoredServerAccessKey(base, value);
    setAccessKey(raw);
    setMetricsAccessKey(raw);
    return raw;
  };

  const persistMetricsPanelHistory = (items) => {
    const saved = saveMetricsPanelHistory(items);
    setMetricsPanelHistory(saved);
    return saved;
  };

  const persistReachableMetricsPanel = async (base, key, refreshInterval) => {
    try {
      await fetchNodes(base);
    } catch (err) {
      return { saved: false, error: err };
    }
    const nextHistory = addMetricsPanelHistoryEntry(
      metricsPanelHistory,
      base,
      key,
      refreshInterval
    );
    persistMetricsPanelHistory(nextHistory);
    return { saved: true, error: null };
  };

  const applyMetricsSettings = async () => {
    const nextBase = applyApiBase(metricsHttp);
    const nextKey = applyAccessKey(metricsAccessKey, nextBase);
    const nextRefresh = setStoredServerRefreshInterval(nextBase, connRefreshInterval);
    setConnRefreshInterval(nextRefresh);
    const { saved, error } = await persistReachableMetricsPanel(nextBase, nextKey, nextRefresh);
    if (saved) {
      notify({ channel: 'metrics-settings', message: 'Metrics settings updated.', tone: 'success' });
      return;
    }
    const reason = String(error?.message || 'connection failed');
    notify({ channel: 'metrics-settings', message: `Metrics settings updated, but could not save this panel: ${reason}`, tone: 'error' });
  };

  const applySavedMetricsPanel = async (entry) => {
    const base = String(entry?.base || '').trim();
    const key = normalizeAccessKey(entry?.key || '');
    const refresh = normalizeRefreshInterval(entry?.connRefreshInterval);
    if (!base) return;
    setMetricsHttp(base);
    setMetricsAccessKey(key);
    const nextBase = applyApiBase(base);
    const nextKey = applyAccessKey(key, nextBase);
    const nextRefresh = applyConnRefreshInterval(refresh, nextBase);
    const { saved, error } = await persistReachableMetricsPanel(nextBase, nextKey, nextRefresh);
    if (saved) {
      notify({ channel: 'metrics-settings', message: `Switched metrics panel to ${base}.`, tone: 'success' });
      return;
    }
    const reason = String(error?.message || 'connection failed');
    notify({ channel: 'metrics-settings', message: `Switched metrics panel, but could not save it: ${reason}`, tone: 'error' });
  };

  const removeSavedMetricsPanel = (id) => {
    const next = removeMetricsPanelHistoryEntry(metricsPanelHistory, id);
    persistMetricsPanelHistory(next);
    notify({ channel: 'metrics-settings', message: 'Saved metrics panel removed.', tone: 'success' });
  };

  const applyConnRefreshInterval = (value, base = apiBase) => {
    const normalized = setStoredServerRefreshInterval(base, value);
    setConnRefreshInterval(normalized);
    return normalized;
  };

  const t = useCallback((key) => getI18nText(uiLanguage, key), [uiLanguage]);

  const openHistory = (seed) => {
    setHistorySeed((previous) => ({ ...seed, apiBase, id: (previous?.id || 0) + 1 }));
    setPage('access-history');
  };

  const showSource = (source) => {
    setConnListMode('live');
    setConnSearchQuery(`${source} `);
    setUi.connViewMode('source');
    setPage('connections');
    window.requestAnimationFrame(() => {
      document.querySelector('[data-page="connections"] .search-field input')?.select();
    });
  };

  // The pages get their actions with a fixed identity, so that the ticking
  // connections only redraw the pages that show them.
  const actions = useStableActions({
    applyMetricsSettings,
    applySavedMetricsPanel,
    removeSavedMetricsPanel,
    applyConnRefreshInterval,
    clearGroupOverride,
    clearSubscriptions,
    closeConnections,
    discardDynamicRulesDraft: () => discardDraft('dynamicRules'),
    discardFirewallDraft: () => discardDraft('firewall'),
    discardRoutingDraft: () => discardDraft('routing'),
    editSection,
    fetchDnsCache,
    flushDnsCache,
    openDeleteConfirm,
    openHistory,
    openInfoModal,
    openRulesModal,
    recheckReload,
    refreshNodes,
    reloadSection,
    reorderDynamicRules,
    reorderFirewallRules,
    reorderRoutingRules,
    saveSubscriptions,
    selectGroupTarget,
    showSource,
    startDelayTest,
    toggleDynamicRuleEnabled,
    toggleFirewallRuleEnabled,
    toggleStream: () => setUi.connStreamPaused((paused) => !paused),
    toggleSubscription,
    triggerHotReload,
    triggerRestart,
    updateSubscriptions: (messageKey) => updateSubscriptions(t(messageKey))
  });
  const { openRulesModal: openEditor, openDeleteConfirm: confirmDelete, openInfoModal: showInfo, reloadSection: reload } = actions;

  const latestSample = trafficSamples[trafficSamples.length - 1];
  const topbarProps = {
    page: displayPage,
    title: displayPage === 'rules' && rulesFirewallCombined ? 'Rules & Firewall' : PAGES[displayPage].title,
    pages: visiblePages,
    metricsPanelHistory,
    currentMetricsPanelId,
    applySavedMetricsPanel,
    totalSessions: latestSample?.sessions || 0,
    liveUploadRate: latestSample?.up,
    liveDownloadRate: latestSample?.down,
    hotReloadBusy,
    hotReloadReady,
    triggerHotReload
  };

  const rulesPanelProps = {
    page: displayPage,
    apiBase,
    combinedFirewall: rulesFirewallCombined,
    rulesData,
    routing: sections.routing,
    firewall: sections.firewall,
    dynamicRules: sections.dynamicRules,
    reloadSection: reload,
    openRulesModal: openEditor,
    openDeleteConfirm: confirmDelete,
    openInfoModal: showInfo,
    discardRoutingDraft: actions.discardRoutingDraft,
    reorderRoutingRules: actions.reorderRoutingRules,
    reorderFirewallRules: actions.reorderFirewallRules,
    toggleFirewallRuleEnabled: actions.toggleFirewallRuleEnabled,
    discardFirewallDraft: actions.discardFirewallDraft,
    reorderDynamicRules: actions.reorderDynamicRules,
    toggleDynamicRuleEnabled: actions.toggleDynamicRuleEnabled,
    discardDynamicRulesDraft: actions.discardDynamicRulesDraft
  };

  const pageProps = {
    'access-history': {
      viewKey: `${apiBase} ${historySeed?.id || 0}`,
      apiBase,
      accessKey,
      uiLanguage,
      initial: historySeed?.apiBase === apiBase ? historySeed : null,
      onRestart: actions.triggerRestart
    },
    dashboard: {
      apiBase,
      accessKey,
      notify,
      uiLanguage,
      connections,
      trafficSamples,
      streamStatus,
      toggleStream: actions.toggleStream,
      outbounds,
      dnsCache,
      dnsCacheFlushBusy,
      fetchDnsCache: actions.fetchDnsCache,
      flushDnsCache: actions.flushDnsCache,
      showSource: actions.showSource
    },
    connections: {
      uiLanguage,
      connections,
      closedConnections,
      rulesData,
      rulesStatus: rulesError || (rulesData.receivedAt ? '' : 'Loading...'),
      connSearchQuery,
      setConnSearchQuery,
      connListMode,
      setConnListMode,
      connViewMode: ui.connViewMode,
      setConnViewMode: setUi.connViewMode,
      connSortKey: ui.connSortKey,
      setConnSortKey: setUi.connSortKey,
      connSortDir: ui.connSortDir,
      setConnSortDir: setUi.connSortDir,
      detailColumnsVisible: ui.detailColumnsVisible,
      setDetailColumnsVisible: setUi.detailColumnsVisible,
      streamStatus,
      toggleStream: actions.toggleStream,
      closeConnections: actions.closeConnections,
      openInfoModal: showInfo,
      openHistory: actions.openHistory
    },
    nodes: {
      uiLanguage,
      sections,
      reloadSection: reload,
      connections,
      outbounds,
      groups,
      statusByTag,
      groupHelpers,
      groupSelections: ui.groupSelections,
      clearGroupOverride: actions.clearGroupOverride,
      selectGroupTarget: actions.selectGroupTarget,
      refreshNodes: actions.refreshNodes,
      delayTest,
      startDelayTest: actions.startDelayTest,
      discardRoutingDraft: actions.discardRoutingDraft,
      openRulesModal: openEditor,
      openDeleteConfirm: confirmDelete,
      openInfoModal: showInfo
    },
    rules: rulesPanelProps,
    firewall: rulesPanelProps,
    subscriptions: {
      t,
      section: sections.subscription,
      status: subscriptionStatus,
      reloadSection: reload,
      editSection: actions.editSection,
      saveSubscriptions: actions.saveSubscriptions,
      clearSubscriptions: actions.clearSubscriptions,
      toggleSubscription: actions.toggleSubscription,
      updateSubscriptions: actions.updateSubscriptions,
      hotReloadBusy,
      openRulesModal: openEditor,
      openDeleteConfirm: confirmDelete
    },
    inbounds: {
      uiLanguage,
      section: sections.inbounds,
      reloadSection: reload,
      connections,
      dnsEditor,
      hotReloadBusy,
      openRulesModal: openEditor,
      openDeleteConfirm: confirmDelete,
      openInfoModal: showInfo
    },
    logs: {
      apiBase,
      accessKey,
      logsDisabled: ui.logsDisabled,
      setLogsDisabled: setUi.logsDisabled,
      logsPaused: ui.logsPaused,
      setLogsPaused: setUi.logsPaused,
      autoScroll: ui.autoScroll,
      setAutoScroll: setUi.autoScroll,
      logLevel: ui.logLevel,
      setLogLevel: setUi.logLevel
    },
    settings: {
      uiLanguage,
      openHistory: actions.openHistory,
      metricsHttp,
      setMetricsHttp,
      metricsKeyVisible,
      setMetricsKeyVisible,
      metricsAccessKey,
      setMetricsAccessKey,
      metricsPanelHistory,
      currentMetricsPanelId,
      applyMetricsSettings: actions.applyMetricsSettings,
      applySavedMetricsPanel: actions.applySavedMetricsPanel,
      removeSavedMetricsPanel: actions.removeSavedMetricsPanel,
      connRefreshInterval,
      applyConnRefreshInterval: actions.applyConnRefreshInterval,
      flushDnsCache: actions.flushDnsCache,
      dnsCacheFlushBusy,
      triggerRestart: actions.triggerRestart,
      restartCooldown,
      controlBusy,
      settingsPath,
      uiStatePath,
      startupInfo,
      unconfirmedReload,
      recheckReload: actions.recheckReload,
      mainEditor
    }
  };

  const protocolEditorEnabled = displayPage === 'rules' || displayPage === 'firewall' || itemEditor.visible;

  return (
    <AppFrame
      topbar={<Topbar {...topbarProps} />}
      overlay={<ToastViewport toasts={toasts} dismiss={dismissNotification} />}
    >
      <ProtocolDefinitionsProvider apiBase={apiBase} accessKey={accessKey} uiLanguage={uiLanguage} enabled={protocolEditorEnabled} notify={notify}>
        <PageOutlet page={displayPage} pageProps={pageProps} />
        <AppModals
          uiLanguage={uiLanguage}
          sections={sections}
          runtimeOutbounds={outbounds}
          itemEditor={itemEditor}
          deleteConfirm={deleteConfirm}
          restartConfirm={restartConfirm}
          info={info}
        />
      </ProtocolDefinitionsProvider>
    </AppFrame>
  );
}
