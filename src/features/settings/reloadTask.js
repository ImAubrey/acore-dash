export function reloadTaskId(value) {
  if (typeof value === 'string') return value.trim();
  return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
}

function outcome(job, task) {
  if (!job.id || reloadTaskId(task?.id) !== job.id || (task.mode && task.mode !== job.mode)) {
    return 'unknown';
  }
  // Both cores may return ok=true while a task is still running.
  if (task.inProgress === true) return 'progress';
  if (task.inProgress !== false || typeof task.ok !== 'boolean') return 'unknown';
  if (!task.ok || task.rolledBack || task.error || task.rollbackError) return 'failed';
  if (job.needsRestart || task.needsRestart) return 'restart';
  return 'success';
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function pollReloadTask(job, read, {
  timeout = 120000, now = Date.now, sleep = delay
} = {}) {
  const unknown = { state: 'unknown' };
  if (!job.id || typeof read !== 'function') return unknown;
  const deadline = now() + timeout;
  const controller = new AbortController();
  let timer;
  // Bound a stalled HTTP request as well as the time between requests.
  const expired = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeout);
  });
  let missing = 0;
  try {
    while (now() < deadline) {
      let task;
      try {
        task = await Promise.race([read(job.base, job.id, controller.signal), expired]);
      } catch {
        task = null;
      }
      if (controller.signal.aborted || now() >= deadline) return unknown;
      if (!task) {
        if (++missing >= 3) return unknown;
      } else {
        missing = 0;
        const state = outcome(job, task);
        if (state !== 'progress') return { state, task };
      }
      await sleep(Math.min(1000, deadline - now()));
    }
    return unknown;
  } finally {
    clearTimeout(timer);
  }
}

// A matching task only confirms the saves that preceded its submission.
export function settleReload(job, result, { recordReload, pendingRevision, clearHotReloadPending }) {
  recordReload?.(job.base, result.state === 'unknown' ? job : null);
  if (result.state === 'success' && job.revision === pendingRevision?.(job.base)) {
    clearHotReloadPending?.(job.targets, job.base);
  }
}

export function reloadResultMessage(job, result) {
  const label = job.mode === 'restart' ? 'Restart' : 'Hot reload';
  const subject = job.id ? label + ' (id ' + job.id + ')' : label;
  const warning = job.warning ? ' ' + job.warning : '';
  if (result.state === 'success') return subject + ' completed.' + warning;
  if (result.state === 'restart') return subject + ' requires a restart for some changes.' + warning;
  if (result.state === 'unknown') {
    return subject + ' result unknown. ' + (job.id
      ? 'Recheck the task in Settings.'
      : 'No task ID was returned. Check the running configuration.');
  }
  const task = result.task;
  const rollback = task.rolledBack ? (task.rollbackOk ? ', rolled back' : ', rollback failed') : '';
  return subject + ' failed' + rollback + ': ' + (task.error || task.rollbackError || 'unknown error');
}
