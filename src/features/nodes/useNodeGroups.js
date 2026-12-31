import { useEffect, useMemo } from 'react';
import { fetchJson } from '../../dashboardShared';
import { createNodeGroupHelpers } from './groupHelpers';

const toText = (value) => String(value || '').trim();

// The core's own override wins over what is picked here, and groups that
// cannot be picked by hand have no selection at all.
const syncSelections = (selections, groups, isManualGroup) => {
  const next = { ...selections };
  groups.forEach((group) => {
    if (!group?.tag) return;
    if (!isManualGroup(group)) {
      delete next[group.tag];
      return;
    }
    const target = group.overrideTarget || next[group.tag] || group.principleTargets?.[0];
    if (target) next[group.tag] = target;
  });
  const tags = Object.keys(next);
  return tags.length === Object.keys(selections).length && tags.every((tag) => next[tag] === selections[tag])
    ? selections
    : next;
};

/** Policy groups and the nodes that are picked in them. */
export function useNodeGroups({
  apiBase,
  notify,
  groups,
  outbounds,
  statusByTag,
  groupSelections,
  setGroupSelections,
  uiStateLoaded,
  lockedSelections,
  fetchNodes
}) {
  const groupHelpers = useMemo(
    () => createNodeGroupHelpers({ statusByTag, groupSelections, outbounds, groups }),
    [statusByTag, groupSelections, outbounds, groups]
  );
  const { isManualGroup, getGroupCandidates } = groupHelpers;

  const applyOverride = async (balancerTag, target) => {
    const announce = (message, tone) => notify({ channel: 'balancer-override', message, tone });
    announce(`Applying override ${balancerTag} -> ${target || 'auto'}...`, 'progress');
    try {
      await fetchJson(`${apiBase}/balancer/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ balancerTag, target })
      });
      announce(target ? 'Override applied.' : 'Override cleared.', 'success');
      fetchNodes().catch(() => {});
    } catch (err) {
      announce(`Override failed: ${err.message}`, 'error');
    }
  };

  const clearGroupOverride = (group) => {
    const tag = toText(group?.tag);
    if (!tag) return;
    setGroupSelections(({ [tag]: _cleared, ...rest }) => rest);
    applyOverride(tag, '');
  };

  const selectGroupTarget = (group, candidate) => {
    const tag = toText(group?.tag);
    const target = toText(candidate);
    if (!tag || !target || group.error) return;
    setGroupSelections((previous) => ({ ...previous, [tag]: target }));
    if (group.overrideTarget !== target) applyOverride(tag, target);
  };

  useEffect(() => {
    if (groups.length > 0) setGroupSelections((previous) => syncSelections(previous, groups, isManualGroup));
  }, [groups, uiStateLoaded]);

  // Picks from an earlier visit are given back to a core that has lost them.
  useEffect(() => {
    const locked = lockedSelections.current;
    if (!uiStateLoaded || !locked || groups.length === 0) return;
    lockedSelections.current = null;
    groups.forEach((group) => {
      const tag = toText(group?.tag);
      const target = toText(locked[tag]);
      if (!target || !isManualGroup(group) || group.overrideTarget === target) return;
      const candidates = getGroupCandidates(group);
      if (candidates.length === 0 || candidates.includes(target)) applyOverride(tag, target);
    });
  }, [groups, uiStateLoaded]);

  return { groupHelpers, clearGroupOverride, selectGroupTarget };
}
