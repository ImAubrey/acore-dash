export const createNodeGroupHelpers = ({ statusByTag, groupSelections, outbounds, groups }) => {
  const normalizeGroupStrategy = (value) => String(value || '').trim().toLowerCase();
  const getGroupStrategy = (group) => normalizeGroupStrategy(group?.strategy);
  const getFallbackTag = (group) => String(group?.fallbackTag || '').trim();
  const normalizeTag = (value) => String(value || '').trim();
  const runtimeOutboundsByTag = new Map();
  (outbounds || []).forEach((ob) => {
    const tag = normalizeTag(ob?.tag);
    if (!tag) return;
    runtimeOutboundsByTag.set(tag, ob);
  });
  const balancerGroupsByTag = new Map();
  (groups || []).forEach((group) => {
    const tag = normalizeTag(group?.tag);
    if (!tag) return;
    balancerGroupsByTag.set(tag, group);
  });
  const isNodeDown = (tag) => {
    const key = String(tag || '').trim();
    if (!key) return false;
    const nodeStatus = statusByTag?.[key];
    return Boolean(nodeStatus) && nodeStatus.alive === false;
  };

  const pickSelectorStrategyTarget = (tags) => {
    if (!Array.isArray(tags) || tags.length === 0) return '';
    const hasStatuses = statusByTag && Object.keys(statusByTag).length > 0;
    const normalized = tags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => !!tag);
    if (normalized.length === 0) return '';

    if (!hasStatuses) {
      return normalized[0];
    }
    for (const tag of normalized) {
      const nodeStatus = statusByTag[tag];
      if (!nodeStatus) {
        return tag;
      }
      if (nodeStatus.alive) {
        return tag;
      }
    }
    return normalized[normalized.length - 1];
  };

  const isManualGroup = (group) => {
    if (typeof group?.manualSelectable === 'boolean') {
      return group.manualSelectable;
    }
    const strategy = getGroupStrategy(group);
    return strategy === 'selector' || strategy === 'leastping';
  };

  const picksInOrder = (group) => ['selector', 'fallback', 'leastping'].includes(getGroupStrategy(group));

  /**
   * What a candidate is in its group: 'primary', 'backup', or '' in a group
   * that is picked by hand and has nothing to fall back to. A fallback group
   * tries its candidates in order, so the first is the primary; every other
   * strategy shares its members out and keeps the fallback tag in reserve.
   */
  const getCandidateRole = (group, candidate) => {
    const members = (Array.isArray(group?.principleTargets) ? group.principleTargets : []).map(normalizeTag).filter(Boolean);
    const strategy = getGroupStrategy(group);
    const fallbackTag = getFallbackTag(group);
    if (strategy === 'fallback') return candidate === (members[0] || fallbackTag) ? 'primary' : 'backup';
    if (members.includes(candidate)) return strategy === 'selector' && !fallbackTag ? '' : 'primary';
    return candidate === fallbackTag ? 'backup' : '';
  };

  const getGroupModeLabel = (group) => {
    const strategy = getGroupStrategy(group);
    const hasFallback = !!getFallbackTag(group);
    if (!strategy || strategy === 'unknown') return hasFallback ? 'auto+fallback' : 'auto';
    if (strategy === 'selector') return hasFallback ? 'manual+fallback' : 'manual';
    if (strategy === 'leastping') return hasFallback ? 'auto+manual(leastping)+fallback' : 'auto+manual(leastping)';
    if (strategy === 'fallback') return 'auto(fallback)';
    const base = `auto(${strategy})`;
    return hasFallback ? `${base}+fallback` : base;
  };

  const doesCandidateResolveToTarget = (candidateTag, targetTag, visited = new Set()) => {
    const candidate = normalizeTag(candidateTag);
    const target = normalizeTag(targetTag);
    if (!candidate || !target) return false;
    if (candidate === target) return true;

    const nestedGroup = balancerGroupsByTag.get(candidate);
    if (nestedGroup) {
      if (visited.has(candidate)) return false;
      const nextVisited = new Set(visited);
      nextVisited.add(candidate);

      // A group that takes one member at a time leads to that one only; a
      // balanced group leads to any of its members.
      const nestedCurrentTarget = normalizeTag(nestedGroup?.currentTarget);
      const pinnedTarget = (picksInOrder(nestedGroup) && nestedCurrentTarget) || normalizeTag(nestedGroup?.overrideTarget);
      if (pinnedTarget) return doesCandidateResolveToTarget(pinnedTarget, target, nextVisited);
      if (nestedCurrentTarget && doesCandidateResolveToTarget(nestedCurrentTarget, target, nextVisited)) {
        return true;
      }

      const nestedTargets = Array.isArray(nestedGroup?.principleTargets) ? nestedGroup.principleTargets : [];
      return nestedTargets.some((item) => doesCandidateResolveToTarget(item, target, nextVisited));
    }

    if (!runtimeOutboundsByTag.has(candidate)) {
      return target.startsWith(candidate);
    }

    return false;
  };

  const getGroupSelectedTags = (group, selected) => {
    if (group?.overrideTarget) {
      const overrideTag = String(group.overrideTarget || '').trim();
      return overrideTag ? [overrideTag] : [];
    }
    const pendingTag = groupSelections[group?.tag];
    if (pendingTag) {
      return [pendingTag];
    }
    const strategy = getGroupStrategy(group);
    const fallbackTag = getFallbackTag(group);
    const currentTarget = String(group?.currentTarget || '').trim();
    if (currentTarget && strategy === 'fallback') {
      return [currentTarget];
    }
    if (currentTarget && !!fallbackTag) {
      return [currentTarget];
    }
    if (strategy === 'fallback') {
      const raw = Array.isArray(group?.principleTargets) ? group.principleTargets : [];
      const picked = pickSelectorStrategyTarget(raw);
      return picked ? [picked] : [];
    }
    const excludeFallback = !isManualGroup(group) && !!fallbackTag;
    const raw = isManualGroup(group)
      ? (selected ? [selected] : [])
      : (Array.isArray(group?.principleTargets) ? group.principleTargets : []);
    const seen = new Set();
    return raw.filter((tag) => {
      const value = String(tag || '').trim();
      if (!value || seen.has(value)) return false;
      if (excludeFallback && value === fallbackTag) return false;
      if (!isManualGroup(group) && isNodeDown(value)) return false;
      seen.add(value);
      return true;
    });
  };

  /**
   * The candidates that carry the group's traffic now. The core names the
   * outbound at the end of nested groups, so more than one candidate can lead
   * to it; the one in use is the first of them, as the core tries them in order.
   */
  const getCandidatesInUse = (group, candidates, selected = '') => {
    const targets = getGroupSelectedTags(group, selected);
    const exact = candidates.filter((candidate) => targets.includes(candidate));
    const chosenByHand = Boolean(group?.overrideTarget || groupSelections[group?.tag]);
    const currentTarget = normalizeTag(group?.currentTarget);
    const fallbackTag = getFallbackTag(group);
    if (group?.overrideTarget && fallbackTag && currentTarget
      && !targets.some((target) => doesCandidateResolveToTarget(target, currentTarget))
      && doesCandidateResolveToTarget(fallbackTag, currentTarget)) return [fallbackTag];
    if (exact.length > 0 && (chosenByHand || !currentTarget)) return exact;
    const first = candidates.find((candidate) => (
      targets.some((target) => doesCandidateResolveToTarget(candidate, target))
    ));
    return first ? [first] : [];
  };

  const getGroupCandidates = (group) => {
    const strategy = getGroupStrategy(group);
    const preferOutbounds = strategy === 'leastping';
    let list = !preferOutbounds && group && group.principleTargets && group.principleTargets.length > 0
      ? group.principleTargets
      : (outbounds || []).map((ob) => ob.tag);
    const fallbackTag = getFallbackTag(group);
    if (fallbackTag && !list.includes(fallbackTag)) {
      list = [...list, fallbackTag];
    }
    const seen = new Set();
    return list.filter((item) => {
      if (!item || seen.has(item)) return false;
      seen.add(item);
      return true;
    });
  };

  return {
    isManualGroup,
    getGroupModeLabel,
    getCandidateRole,
    getCandidatesInUse,
    getGroupCandidates
  };
};
