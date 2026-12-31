import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clearIntervalRef,
  clearTimeoutRef,
  fetchJson,
  getFirewallDraft,
  getRoutingDraft,
  startCooldown
} from '../../dashboardShared';
import { useDialogState } from '../common/useDialogState';
import { resolveHotReloadTargets } from './hotReloadPending';
import { pollReloadTask, reloadResultMessage, reloadTaskId, settleReload } from './reloadTask.js';

const EVERYTHING = ['all'];
// The core needs a moment before new nodes and delays are there to read.
const FOLLOW_UP_DELAYS_MS = [1500, 4000, 8000];
const LATENCY_TEST_DELAY_S = 5;

const DRAFTS = [
  ['routing', getRoutingDraft],
  ['firewall', getFirewallDraft]
];

const postJson = (url, body) => fetchJson(url, {
  method: 'POST',
  ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
});

const loadRestartInfo = async (base, id, signal) => {
  if (!id) return null;
  const resp = await fetchJson(`${base}/core/restart/status?id=${encodeURIComponent(id)}`, { cache: 'no-store', signal });
  return resp?.restart || null;
};

/** Hot reload, restart and latency test of the core. */
export function useControlActions({
  apiBase,
  apiBaseRef,
  hotReload,
  drafts,
  uploadDraft,
  startupInfo,
  notify,
  fetchNodes,
  refreshAll
}) {
  const { pendingTargets, pendingRevision, clearHotReloadPending } = hotReload;
  const [hotReloadBusy, setHotReloadBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartCooldown, setRestartCooldown] = useState(0);
  const [delayTestCooldown, setDelayTestCooldown] = useState(0);
  const [delayTestBusy, setDelayTestBusy] = useState(false);
  // Reloads whose result never arrived, by server.
  const [unconfirmedReloads, setUnconfirmedReloads] = useState(() => new Map());
  const restartDialog = useDialogState();
  const restartCooldownTimer = useRef(null);
  const delayTestCooldownTimer = useRef(null);
  const delayTestTimer = useRef(null);
  const unconfirmedReload = unconfirmedReloads.get(apiBase);
  const busy = hotReloadBusy || restarting;

  useEffect(() => () => {
    clearIntervalRef(restartCooldownTimer);
    clearIntervalRef(delayTestCooldownTimer);
    clearTimeoutRef(delayTestTimer);
  }, []);

  const hotReloadTargets = resolveHotReloadTargets({
    pendingTargets,
    hasRoutingDraft: drafts.routing,
    hasFirewallDraft: drafts.firewall
  });

  const recordReload = (base, job) => setUnconfirmedReloads((previous) => {
    const next = new Map(previous);
    if (job) next.set(base, job);
    else next.delete(base);
    return next;
  });

  const isCurrent = (base) => apiBaseRef.current === base;
  const announceFor = (base, channel) => (message, tone = 'progress') => {
    if (isCurrent(base)) notify({ channel, message, tone });
  };
  const followUp = (base, action) => {
    FOLLOW_UP_DELAYS_MS.forEach((delay) => window.setTimeout(() => {
      if (isCurrent(base)) action();
    }, delay));
  };

  const uploadDrafts = async (targets, announce) => {
    for (const [name, read] of DRAFTS) {
      if (!isCurrent(apiBase)) return;
      if ((targets.includes('all') || targets.includes(name)) && read(apiBase)) {
        announce(`Uploading pending ${name} edits...`);
        await uploadDraft(name, apiBase);
      }
    }
  };

  const checkReload = async (job) => {
    const restart = job.mode === 'restart';
    const announce = announceFor(job.base, restart ? 'core-restart' : 'core-reload');
    if (job.id) announce(`Checking ${restart ? 'restart' : 'hot reload'} (id ${job.id})...`);
    const result = await pollReloadTask(job, loadRestartInfo);
    settleReload(job, result, { recordReload, pendingRevision, clearHotReloadPending });
    const success = result.state === 'success';
    announce(reloadResultMessage(job, result), success ? 'success' : 'error');
    if (success) followUp(job.base, refreshAll);
  };

  const recheckReload = async () => {
    if (!unconfirmedReload?.id || busy) return;
    setHotReloadBusy(true);
    try {
      await checkReload(unconfirmedReload);
    } finally {
      setHotReloadBusy(false);
    }
  };

  const performHotReload = async (targets, message = 'Triggering hot reload...') => {
    if (busy) return;
    const announce = announceFor(apiBase, 'core-reload');
    setHotReloadBusy(true);
    announce(message);
    try {
      await uploadDrafts(targets, announce);
      if (!isCurrent(apiBase)) return;
      const revision = pendingRevision(apiBase);
      const resp = await postJson(`${apiBase}/core/hotreload`, { targets });
      if (resp?.ok === false) throw new Error(resp.error || 'Request rejected.');
      await checkReload({
        id: reloadTaskId(resp?.id),
        base: apiBase,
        mode: 'hotReload',
        targets,
        revision,
        needsRestart: Boolean(resp?.needsRestart || resp?.hotReload?.needsRestart),
        warning: resp?.hotReload?.warnings?.[0]
      });
    } catch (err) {
      announce(`Hot reload failed: ${err.message}`, 'error');
    } finally {
      setHotReloadBusy(false);
    }
  };

  // Topbar button: only acts when something was edited, and reloads just what changed.
  const triggerHotReload = () => (hotReloadTargets ? performHotReload(hotReloadTargets) : undefined);
  // Fetching subscriptions again always takes a full hot reload.
  const updateSubscriptions = (message) => performHotReload(EVERYTHING, message);

  const startDelayTest = () => {
    if (delayTestCooldown > 0 || delayTestBusy) return;
    const base = apiBase;
    const announce = (message, tone) => notify({ channel: 'latency-test', message, tone });
    announce(`Latency test starts in ${LATENCY_TEST_DELAY_S} seconds...`, 'progress');
    startCooldown(LATENCY_TEST_DELAY_S, setDelayTestCooldown, delayTestCooldownTimer);
    clearTimeoutRef(delayTestTimer);
    delayTestTimer.current = window.setTimeout(async () => {
      setDelayTestBusy(true);
      try {
        await postJson(`${base}/observatory/probe/trigger`, {});
        announce('Latency test triggered.', 'success');
        followUp(base, () => fetchNodes(base).catch(() => {}));
      } catch (err) {
        announce(`Latency test failed: ${err.message}`, 'error');
      } finally {
        setDelayTestBusy(false);
      }
    }, LATENCY_TEST_DELAY_S * 1000);
  };

  const triggerRestart = () => {
    if (busy || restartCooldown > 0) return;
    if (!startupInfo.available) {
      notify({ channel: 'core-restart', message: 'Startup info is required for in-process restart.', tone: 'error' });
      return;
    }
    restartDialog.show();
  };

  const confirmRestart = async () => {
    if (busy || restartDialog.closing) return;
    const announce = announceFor(apiBase, 'core-restart');
    setRestarting(true);
    restartDialog.hide();
    startCooldown(3, setRestartCooldown, restartCooldownTimer);
    try {
      await uploadDrafts(EVERYTHING, announce);
      if (!isCurrent(apiBase)) return;
      announce('Restarting core...');
      const revision = pendingRevision(apiBase);
      const resp = await postJson(`${apiBase}/core/restart`);
      if (resp?.ok === false) throw new Error(resp.error || 'Request rejected.');
      await checkReload({ id: reloadTaskId(resp?.id), base: apiBase, mode: 'restart', targets: EVERYTHING, revision });
    } catch (err) {
      announce(`Restart failed: ${err.message}`, 'error');
    } finally {
      setRestarting(false);
    }
  };

  const delayTest = useMemo(
    () => ({ cooldown: delayTestCooldown, busy: delayTestBusy }),
    [delayTestCooldown, delayTestBusy]
  );

  return {
    hotReloadReady: Boolean(hotReloadTargets),
    hotReloadBusy,
    triggerHotReload,
    updateSubscriptions,
    delayTest,
    startDelayTest,
    restartCooldown,
    controlBusy: busy,
    triggerRestart,
    unconfirmedReload,
    recheckReload,
    restartConfirm: { ...restartDialog, busy, confirm: confirmRestart, close: restartDialog.hide }
  };
}
