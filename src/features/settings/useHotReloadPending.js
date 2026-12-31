import { useRef } from 'react';
import { getHotReloadPending, getServerStorageId, saveHotReloadPending } from '../../dashboardShared';
import { useServerState } from '../server/useServerState';
import { addPendingTarget, clearAppliedTargets } from './hotReloadPending';

/**
 * Saved edits that no hot reload has applied yet, kept per server in this
 * browser. `pendingRevision` changes with every save, so that a finished
 * reload only clears the edits that were saved before it started.
 */
export function useHotReloadPending({ apiBase }) {
  const [pendingTargets, updatePendingTargets] = useServerState(apiBase, getHotReloadPending);
  const revisions = useRef(new Map());

  const update = (base, change) => {
    const next = change(getHotReloadPending(base));
    const id = getServerStorageId(base);
    saveHotReloadPending(next, base);
    revisions.current.set(id, (revisions.current.get(id) || 0) + 1);
    updatePendingTargets(base, next);
  };

  return {
    pendingTargets,
    pendingRevision: (base) => revisions.current.get(getServerStorageId(base)),
    markHotReloadPending: (target, base) => update(base, (current) => addPendingTarget(current, target)),
    clearHotReloadPending: (targets, base) => update(base, (current) => clearAppliedTargets(current, targets))
  };
}
