// Tracks which saved-but-not-applied edits are waiting for a hot reload.
// The list holds hot reload targets: 'dns' for a DNS-only save, 'all' for everything else.

const KNOWN_TARGETS = ['all', 'dns'];

export function normalizePendingTargets(input) {
  const list = Array.isArray(input) ? input : [];
  const seen = new Set();
  for (const item of list) {
    const target = String(item || '').trim().toLowerCase();
    if (KNOWN_TARGETS.includes(target)) seen.add(target);
  }
  if (seen.has('all')) return ['all'];
  return Array.from(seen);
}

export function parsePendingTargets(raw) {
  if (!raw) return [];
  try {
    return normalizePendingTargets(JSON.parse(raw));
  } catch (_err) {
    return [];
  }
}

export function addPendingTarget(current, target = 'all') {
  return normalizePendingTargets([...(Array.isArray(current) ? current : []), target]);
}

// Targets that a finished hot reload has applied are no longer pending.
export function clearAppliedTargets(current, appliedTargets) {
  const applied = normalizePendingTargets(appliedTargets);
  if (applied.includes('all')) return [];
  return normalizePendingTargets(current).filter((target) => !applied.includes(target));
}

// Returns the targets the topbar button should reload, or null when nothing changed.
export function resolveHotReloadTargets({
  pendingTargets = [],
  hasRoutingDraft = false,
  hasFirewallDraft = false
} = {}) {
  if (hasRoutingDraft || hasFirewallDraft) return ['all'];
  const pending = normalizePendingTargets(pendingTargets);
  return pending.length > 0 ? pending : null;
}
