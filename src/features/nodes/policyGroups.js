const toTag = (value) => String(value || '').trim();

const toList = (value) => (Array.isArray(value) ? value : []);

/**
 * The policy groups to show: those the core reports, each with the balancer
 * it is configured by, then configured balancers the core does not report.
 */
export const mergePolicyGroups = (groups, configBalancers) => {
  const configured = new Map();
  toList(configBalancers).forEach((balancer, index) => {
    const tag = toTag(balancer?.tag);
    if (tag) configured.set(tag, { balancer, index });
  });
  const reported = new Set();
  const merged = toList(groups).map((group) => {
    const tag = toTag(group?.tag);
    reported.add(tag);
    return { ...group, configIndex: configured.get(tag)?.index ?? -1, configOnly: false };
  });
  configured.forEach(({ balancer, index }, tag) => {
    if (reported.has(tag)) return;
    merged.push({
      tag,
      strategy: balancer.strategy || '',
      fallbackTag: balancer.fallbackTag || '',
      principleTargets: toList(balancer.selector || balancer.selectors),
      currentTarget: '',
      overrideTarget: '',
      configIndex: index,
      configOnly: true
    });
  });
  return merged;
};
