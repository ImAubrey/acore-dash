export const createNodeGroupHelpers = ({ statusByTag, groupSelections, outbounds, groups }) => {
  const normalizeGroupStrategy = (value) => String(value || '').trim().toLowerCase();
  const getGroupStrategy = (group) => normalizeGroupStrategy(group?.strategy);
  const getFallbackTag = (group) => String(group?.fallbackTag || '').trim();
  const normalizeTag = (value) => String(value || '').trim();
  const getMembers = (group) => (Array.isArray(group?.principleTargets) ? group.principleTargets : [])
    .map(normalizeTag)
    .filter(Boolean);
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
  // The core gives a group the status of its members. A balanced group whose
  // members are all down has none, so its members are looked at.
  const isNodeDown = (tag, visited = new Set()) => {
    const key = normalizeTag(tag);
    if (!key || visited.has(key)) return false;
    const nodeStatus = statusByTag?.[key];
    if (nodeStatus) return nodeStatus.alive === false;
    const group = balancerGroupsByTag.get(key);
    if (!group) return false;
    const nextVisited = new Set(visited).add(key);
    const currentTarget = normalizeTag(group.currentTarget);
    const members = currentTarget ? [currentTarget] : getMembers(group);
    return members.length > 0 && members.every((member) => isNodeDown(member, nextVisited));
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
    const members = getMembers(group);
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

  /**
   * The members a balanced group shares its traffic among. With a fallback tag
   * the core leaves out those that are down and takes the fallback when none is
   * left; without one it does not look at their health.
   */
  const getSharedTargets = (group) => {
    const members = getMembers(group);
    const fallbackTag = getFallbackTag(group);
    if (!fallbackTag) return members;
    const up = members.filter((tag) => !isNodeDown(tag));
    return up.length > 0 ? up : [fallbackTag];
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
    if (!picksInOrder(group)) return getSharedTargets(group);
    const isFallbackGroup = getGroupStrategy(group) === 'fallback';
    const currentTarget = normalizeTag(group?.currentTarget);
    if (currentTarget && (isFallbackGroup || getFallbackTag(group))) return [currentTarget];
    const picked = isFallbackGroup ? pickSelectorStrategyTarget(getMembers(group)) : normalizeTag(selected);
    return picked ? [picked] : [];
  };

  /**
   * The candidates that carry the group's traffic now: every member a balanced
   * group shares it among, one candidate in any other group. There the core
   * names the outbound at the end of nested groups, so more than one candidate
   * can lead to it; the first of them is in use, as they are tried in order.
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
    if (exact.length > 0 && (chosenByHand || !currentTarget || !picksInOrder(group))) return exact;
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
