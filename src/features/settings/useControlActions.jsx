import { pollReloadTask, reloadResultMessage, reloadTaskId, settleReload } from './reloadTask.js';
import {
  clearTimeoutRef,
  fetchJson,
  getFirewallDraft,
  getRoutingDraft,
  scheduleModalClose,
  startCooldown
} from '../../dashboardShared';

export function useControlActions({
  apiBase,
  apiBaseRef,
  pendingRevision,
  recordReload,
  unconfirmedReload,
  notify,
  hotReloadBusy,
  setHotReloadBusy,
  hotReloadTargets,
  clearHotReloadPending,
  setSettingsStatus,
  setConfigOutboundsStatus,
  setRulesStatus,
  setConfigFirewallStatus,
  setConfigSubscriptionStatus,
  setConfigInboundsStatus,
  uploadRoutingDraft,
  uploadFirewallDraft,
  refresh,
  loadRestartInfo,
  fetchNodes,
  delayTestCooldown,
  delayTestBusy,
  setDelayTestCooldown,
  delayTestCooldownRef,
  delayTestTriggerRef,
  setDelayTestBusy,
  setStatus,
  restartCooldown,
  setRestartCooldown,
  restartCooldownRef,
  restartReloadRef,
  restartConfirmClosing,
  restartConfirmBusy,
  setRestartConfirmBusy,
  setRestartConfirmOpen,
  setRestartConfirmVisible,
  setRestartConfirmClosing,
  restartConfirmCloseTimerRef,
  startupInfo
}) {
  const isCurrent = () => !apiBaseRef || apiBaseRef.current === apiBase;
  const announceHotReloadStatus = (message, tone = 'progress') => {
    if (isCurrent()) notify?.({ channel: 'core-reload', message, tone });
  };

  const announceRestartStatus = (message, tone = 'progress') => {
    if (isCurrent()) notify?.({ channel: 'core-restart', message, tone });
  };

  const FULL_HOT_RELOAD_TARGETS = ['all'];

  const uploadDrafts = async (targets, announce) => {
    const drafts = [
      ['routing', 'routing', getRoutingDraft, uploadRoutingDraft],
      ['firewall', 'firewall', getFirewallDraft, uploadFirewallDraft]
    ];
    for (const [target, label, read, upload] of drafts) {
      if (!isCurrent()) return;
      if ((targets.includes('all') || targets.includes(target)) && read(apiBase)) {
        announce(`Uploading pending ${label} edits...`);
        await upload(apiBase);
      }
    }
  };

  const schedulePostRestartRefresh = (base = apiBase) => {
    const delays = [1500, 4000, 8000];
    delays.forEach((delay) => {
      window.setTimeout(() => {
        if (isCurrent()) refresh(base, { announce: false });
      }, delay);
    });
  };

  const schedulePostDelayTestRefresh = (base = apiBase) => {
    const delays = [1500, 4000, 8000];
    delays.forEach((delay) => {
      window.setTimeout(() => {
        fetchNodes(base).catch(() => {});
      }, delay);
    });
  };

  const checkReload = async (job) => {
    const restart = job.mode === 'restart';
    const announce = restart ? announceRestartStatus : announceHotReloadStatus;
    if (job.id) announce(`Checking ${restart ? 'restart' : 'hot reload'} (id ${job.id})...`, 'progress');
    const result = await pollReloadTask(job, loadRestartInfo);
    settleReload(job, result, { recordReload, pendingRevision, clearHotReloadPending });
    const success = result.state === 'success';
    announce(reloadResultMessage(job, result), success ? 'success' : 'error');
    if (!success || !isCurrent()) return;
    schedulePostRestartRefresh(job.base);
    if (restart) startRestartCooldown(1);
  };

  const recheckReload = async () => {
    if (!unconfirmedReload?.id || unconfirmedReload.base !== apiBase || hotReloadBusy || restartConfirmBusy) return;
    setHotReloadBusy(true);
    try {
      await checkReload(unconfirmedReload);
    } finally {
      setHotReloadBusy(false);
    }
  };

  const performHotReload = async (targets = FULL_HOT_RELOAD_TARGETS) => {
    if (hotReloadBusy || restartConfirmBusy) return;
    setHotReloadBusy(true);
    announceHotReloadStatus('Triggering hot reload...');
    try {
      await uploadDrafts(targets, announceHotReloadStatus);
      if (!isCurrent()) return;
      const revision = pendingRevision?.(apiBase);
      const resp = await fetchJson(`${apiBase}/core/hotreload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets })
      });
      if (resp?.ok === false) throw new Error(resp.error || 'Request rejected.');
      await checkReload({
        id: reloadTaskId(resp?.id), base: apiBase, mode: 'hotReload', targets, revision,
        needsRestart: Boolean(resp?.needsRestart || resp?.hotReload?.needsRestart),
        warning: resp?.hotReload?.warnings?.[0]
      });
    } catch (err) {
      announceHotReloadStatus(`Hot reload failed: ${err.message}`, 'error');
    } finally {
      setHotReloadBusy(false);
    }
  };

  // Topbar button: only acts when something was edited, and reloads just what changed.
  const triggerHotReload = () => {
    if (!Array.isArray(hotReloadTargets) || hotReloadTargets.length === 0) return;
    return performHotReload(hotReloadTargets);
  };
  // Subscription "update now" actions always refetch through a full hot reload.
  const triggerHotReloadFromSubscriptions = () => performHotReload();

  const triggerDelayTest = () => {
    if (delayTestCooldown > 0 || delayTestBusy) return;
    notify?.({ channel: 'latency-test', message: 'Latency test starts in 5 seconds...', tone: 'progress' });
    startCooldown(5, setDelayTestCooldown, delayTestCooldownRef);
    clearTimeoutRef(delayTestTriggerRef);
    const targetBase = apiBase;
    delayTestTriggerRef.current = window.setTimeout(async () => {
      setDelayTestBusy(true);
      try {
        await fetchJson(`${targetBase}/observatory/probe/trigger`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        notify?.({ channel: 'latency-test', message: 'Latency test triggered.', tone: 'success' });
        schedulePostDelayTestRefresh(targetBase);
      } catch (err) {
        notify?.({ channel: 'latency-test', message: `Latency test failed: ${err.message}`, tone: 'error' });
      } finally {
        setDelayTestBusy(false);
        clearTimeoutRef(delayTestTriggerRef);
      }
    }, 5000);
  };

  const startRestartCooldown = (seconds = 3) => {
    startCooldown(seconds, setRestartCooldown, restartCooldownRef);
    clearTimeoutRef(restartReloadRef);
    restartReloadRef.current = window.setTimeout(() => {
      if (isCurrent()) window.location.reload();
    }, seconds * 1000);
  };

  const closeRestartConfirm = () => {
    if (restartConfirmClosing) return false;
    scheduleModalClose(
      restartConfirmCloseTimerRef,
      setRestartConfirmOpen,
      setRestartConfirmVisible,
      setRestartConfirmClosing
    );
    return true;
  };

  const confirmRestart = async () => {
    if (hotReloadBusy || restartConfirmBusy) return;
    setRestartConfirmBusy(true);
    if (!closeRestartConfirm()) {
      setRestartConfirmBusy(false);
      return;
    }
    startCooldown(3, setRestartCooldown, restartCooldownRef);
    try {
      await uploadDrafts(FULL_HOT_RELOAD_TARGETS, announceRestartStatus);
      if (!isCurrent()) return;
      announceRestartStatus('Restarting core...');
      const revision = pendingRevision?.(apiBase);
      const response = await fetchJson(`${apiBase}/core/restart`, { method: 'POST' });
      if (response?.ok === false) throw new Error(response.error || 'Request rejected.');
      await checkReload({
        id: reloadTaskId(response?.id), base: apiBase, mode: 'restart', targets: ['all'], revision
      });
    } catch (err) {
      announceRestartStatus(`Restart failed: ${err.message}`, 'error');
    } finally {
      setRestartConfirmBusy(false);
    }
  };

  const triggerRestart = () => {
    if (hotReloadBusy || restartCooldown > 0 || restartConfirmBusy) return;
    if (!startupInfo.available) {
      notify?.({ channel: 'core-restart', message: 'Startup info is required for in-process restart.', tone: 'error' });
      return;
    }
    clearTimeoutRef(restartConfirmCloseTimerRef);
    setRestartConfirmVisible(true);
    setRestartConfirmClosing(false);
    setRestartConfirmOpen(true);
  };

  return {
    recheckReload,
    triggerHotReload,
    triggerHotReloadFromSubscriptions,
    triggerDelayTest,
    closeRestartConfirm,
    confirmRestart,
    triggerRestart
  };
}
