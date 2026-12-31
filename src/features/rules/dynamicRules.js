export const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const toText = (value) => String(value ?? '').trim();

export const firstText = (...values) => {
  for (const value of values) {
    const text = toText(value);
    if (text) return text;
  }
  return '';
};

export const toPositiveInteger = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return null;
  return number;
};

const isNonNegativeInteger = (value) => Number.isInteger(value) && value >= 0;

export const durationMillis = (value) => {
  const match = /^([1-9][0-9]*)(ms|s|m|h|d)$/.exec(toText(value));
  if (!match) return null;
  const factors = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  const result = Number(match[1]) * factors[match[2]];
  return Number.isSafeInteger(result) ? result : null;
};

export const normalizeTriggerMetric = (value) => {
  const metric = toText(value).toLowerCase();
  if (['bandwidth', 'rate', 'bps'].includes(metric)) return 'bandwidth';
  if (['', 'connection', 'connections'].includes(metric)) return 'connection';
  return metric;
};

export const normalizeBandwidthDirection = (value) => {
  const direction = toText(value).toLowerCase();
  if (direction === 'up') return 'upload';
  if (direction === 'down') return 'download';
  if (direction === 'both' || direction === 'sum') return 'total';
  return direction;
};

export const normalizeBandwidthEffect = (value) => {
  const action = toText(value).toLowerCase();
  return action === 'deny' || action === 'reject' ? 'block' : action;
};

export const normalizeTriggerKey = (value) => {
  const key = toText(value).toLowerCase().replace(/[_\-\s]/g, '');
  if (['', 'rule', 'global'].includes(key)) return 'rulewide';
  if (key === 'fourtuple' || key === '4tuple') return 'srcipsrcportdstipdstport';
  return key.replaceAll('source', 'src').replaceAll('destination', 'dst');
};

export const toCount = (value) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : 0;
};

const pluralize = (value, unit) => `${value} ${unit}${value === 1 ? '' : 's'}`;

const TRIGGER_KEYS = new Set([
  'rulewide', 'flow', 'srcip', 'srcport', 'srcipsrcport', 'dstip', 'srcipdstip', 'srcportdstip',
  'srcipsrcportdstip', 'dstport', 'srcipdstport', 'srcportdstport', 'srcipsrcportdstport',
  'dstipdstport', 'srcipdstipdstport', 'srcportdstipdstport', 'srcipsrcportdstipdstport'
]);

const COMPACT_TRIGGER_KEYS = new Map([
  ['rulewide', 'all'],
  ['flow', 'per flow'],
  ['srcip', 'srcIP'],
  ['srcport', 'sport'],
  ['srcipsrcport', 'srcIP+sport'],
  ['dstip', 'dstIP'],
  ['srcipdstip', 'srcIP+dstIP'],
  ['srcportdstip', 'sport+dstIP'],
  ['srcipsrcportdstip', 'srcIP+sport+dstIP'],
  ['dstport', 'dport'],
  ['srcipdstport', 'srcIP+dport'],
  ['srcportdstport', 'sport+dport'],
  ['srcipsrcportdstport', 'srcIP+sport+dport'],
  ['dstipdstport', 'dstIP+dport'],
  ['srcipdstipdstport', 'srcIP+dstIP+dport'],
  ['srcportdstipdstport', 'sport+dstIP+dport'],
  ['srcipsrcportdstipdstport', 'srcIP+sport+dstIP+dport']
]);

export const getDynamicRuleTarget = (value) => {
  const item = isRecord(value) ? value : {};
  const rule = isRecord(item.rule) ? item.rule : item;
  const explicit = firstText(item.target, item.targetTag, item.outboundTag, rule.target, rule.targetTag);
  if (explicit) return explicit;
  const outbound = firstText(rule.outboundTag);
  if (outbound) return outbound;
  const balancer = firstText(item.balancerTag, rule.balancerTag);
  return balancer ? `balancer:${balancer}` : '';
};

// An active rule is either one that a firewall trigger switched on, or an
// instance of an entry of the config's dynamicRules, which has this source.
const INSTANCE_SOURCE = 'dynamicRules';

export const isDynamicRuleInstance = (item) => isRecord(item) && toText(item.source) === INSTANCE_SOURCE;

/** The values of the triggering connection that an instance is bound to. */
export const normalizeDynamicRuleBindings = (value) => {
  const entries = Array.isArray(value)
    ? value.filter(isRecord).map((item) => [item.field, item.value])
    : Object.entries(isRecord(value) ? value : {});
  return entries
    .map(([field, bound]) => ({ field: toText(field), value: toText(bound) }))
    .filter((binding) => binding.field);
};

/**
 * Reads "<duration>", "follow-flow" (also followFlow, flow) or
 * "follow-flow+<duration>". Returns null for anything else.
 */
export const parseKeepTime = (value) => {
  const text = toText(value);
  const plus = text.indexOf('+');
  const head = (plus < 0 ? text : text.slice(0, plus)).toLowerCase().replace(/[-_\s]/g, '');
  if (head === 'followflow' || head === 'flow') {
    const linger = plus < 0 ? 0 : durationMillis(text.slice(plus + 1));
    return linger === null ? null : { followFlow: true, durationMs: linger };
  }
  const duration = durationMillis(text);
  return duration === null ? null : { followFlow: false, durationMs: duration };
};

const readInstance = (item) => {
  const keepTime = firstText(item.keepTime);
  return {
    source: INSTANCE_SOURCE,
    target: firstText(item.target).toLowerCase(),
    outboundTag: firstText(item.outboundTag),
    balancerTag: firstText(item.balancerTag),
    action: firstText(item.action).toLowerCase(),
    bindings: normalizeDynamicRuleBindings(item.bindings),
    keepTime,
    followFlow: parseKeepTime(keepTime)?.followFlow ?? false,
    flows: toCount(item.flows),
    hits: toCount(item.hits)
  };
};

export const normalizeDynamicRules = (value) => {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item, index) => {
    const rule = isRecord(item.rule)
      ? item.rule
      : isRecord(item.raw)
        ? item.raw
        : {};
    return {
      ...item,
      key: firstText(item.id, item.ruleTag, rule.ruleTag)
        || `${firstText(item.sourceRuleTag, item.sourceTag) || 'dynamic'}:${index}`,
      sourceRuleTag: firstText(item.sourceRuleTag, item.sourceTag),
      ruleTag: firstText(item.ruleTag, rule.ruleTag),
      activatedAt: firstText(item.activatedAt),
      expiresAt: firstText(item.expiresAt),
      target: getDynamicRuleTarget({ ...item, rule }),
      rule,
      raw: item.raw ?? item,
      ...(isDynamicRuleInstance(item) ? readInstance(item) : {})
    };
  });
};

export const normalizeActiveTriggers = (value) => {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item, index) => ({
    ...item,
    key: firstText(item.ruleId, item.ruleTag) || `active-trigger:${index}`,
    ruleTag: firstText(item.ruleTag),
    triggerKey: firstText(item.key) || 'ruleWide',
    sourceIp: firstText(item.sourceIp, item.sourceIP),
    sourcePort: Number(item.sourcePort) || 0,
    destinationIp: firstText(item.destinationIp, item.destinationIP),
    destinationDomain: firstText(item.destinationDomain),
    destinationPort: Number(item.destinationPort) || 0,
    metric: normalizeTriggerMetric(item.metric),
    direction: normalizeBandwidthDirection(item.direction),
    effectAction: normalizeBandwidthEffect(item.effectAction),
    mode: firstText(item.mode) || 'activeConnections',
    count: Number(item.count) || 0,
    max: Number(item.max) || 0,
    activatedAt: firstText(item.activatedAt),
    blockedUntil: firstText(item.blockedUntil),
    raw: item
  }));
};

export const getVisibleTriggerBuckets = (rulesData, now = Date.now()) => {
  const buckets = [];
  const snapshotAt = rulesData?.receivedAt;
  for (const item of normalizeActiveTriggers(rulesData?.activeTriggers)) {
    const bandwidth = item.metric === 'bandwidth';
    const remaining = item.remainingMs;
    if (bandwidth) {
      if (item.effectAction !== 'block' && item.effectAction !== 'speed') continue;
      if (!(item.effectActive ?? Boolean(item.blockedUntil || remaining > 0))) continue;
    }
    const expiry = Number.isFinite(snapshotAt) && snapshotAt > 0 && Number.isFinite(remaining) && remaining >= 0
      ? snapshotAt + remaining
      : item.blockedUntil;
    const ttl = getRemainingTtl(expiry, now);
    if (ttl.expired) continue;
    buckets.push({ ...item, ttl });
  }
  return buckets;
};

export const formatActiveTriggerBucket = (item) => {
  const current = isRecord(item) ? item : {};
  const key = normalizeTriggerKey(firstText(current.triggerKey, current.key));
  if (key === 'rulewide') return 'Whole rule';
  if (key === 'flow') return current.flowId ? `Flow ${current.flowId}` : 'Per flow';
  const sourceIp = firstText(current.sourceIp, current.sourceIP);
  const destinationIp = firstText(current.destinationIp, current.destinationIP);
  const sourcePort = Number(current.sourcePort) || 0;
  const destinationPort = Number(current.destinationPort) || 0;
  return [
    sourceIp ? `src=${sourceIp}` : '',
    sourcePort ? `sport=${sourcePort}` : '',
    destinationIp ? `dst=${destinationIp}` : '',
    destinationPort ? `dport=${destinationPort}` : ''
  ].filter(Boolean).join(' · ') || '-';
};

export const getRemainingTtl = (expiresAt, now = Date.now()) => {
  const expiresMs = typeof expiresAt === 'number'
    ? expiresAt
    : Date.parse(toText(expiresAt));
  if (!Number.isFinite(expiresMs)) {
    return { label: 'No expiry', remainingMs: null, expired: false };
  }
  const remainingMs = expiresMs - Number(now);
  if (remainingMs <= 0) {
    return { label: 'Expired', remainingMs: 0, expired: true };
  }
  const seconds = Math.ceil(remainingMs / 1000);
  if (seconds < 60) {
    return { label: `${seconds}s remaining`, remainingMs, expired: false };
  }
  const minutes = Math.floor(seconds / 60);
  const tailSeconds = seconds % 60;
  if (minutes < 60) {
    return {
      label: `${minutes}m ${String(tailSeconds).padStart(2, '0')}s remaining`,
      remainingMs,
      expired: false
    };
  }
  const hours = Math.floor(minutes / 60);
  const tailMinutes = minutes % 60;
  return {
    label: `${hours}h ${String(tailMinutes).padStart(2, '0')}m remaining`,
    remainingMs,
    expired: false
  };
};

/**
 * How long an active rule stays: held by its open connections, lingering
 * after the last one, or counting down. The countdown starts from the time
 * left when the snapshot arrived, so the two clocks may differ.
 */
export const getDynamicRuleLifetime = (item, { now = Date.now(), snapshotAt = 0 } = {}) => {
  const { expiresAt, flows, followFlow } = item;
  const remainingMs = Number(item.remainingMs);
  const expiry = expiresAt && snapshotAt > 0 && remainingMs >= 0 ? snapshotAt + remainingMs : expiresAt;
  if (followFlow && (flows > 0 || !expiry)) {
    return { state: 'held', label: `Held · ${pluralize(flows, 'flow')}`, expired: false, remainingMs: null };
  }
  const ttl = getRemainingTtl(expiry, now);
  if (ttl.expired) return { state: 'expired', ...ttl };
  return followFlow
    ? { state: 'linger', ...ttl, label: `Linger · ${ttl.label}` }
    : { state: 'timed', ...ttl };
};

export const formatTriggerDuration = (trigger, prefix = 'block') => {
  const current = isRecord(trigger) ? trigger : {};
  const seconds = toPositiveInteger(current[`${prefix}Seconds`]);
  if (seconds !== null) return pluralize(seconds, 'second');
  const minutes = toPositiveInteger(current[`${prefix}Minutes`]);
  if (minutes !== null) return pluralize(minutes, 'minute');
  return '';
};

const formatCompactTriggerDuration = (trigger, prefix) => {
  const current = isRecord(trigger) ? trigger : {};
  if (prefix === 'sustain') {
    const sustain = firstText(current.sustain);
    if (sustain) return sustain;
  }
  const seconds = toPositiveInteger(current[`${prefix}Seconds`]);
  if (seconds !== null) return `${seconds}s`;
  const minutes = toPositiveInteger(current[`${prefix}Minutes`]);
  return minutes === null ? '' : `${minutes}m`;
};

const formatCompactTriggerKey = (value) => {
  const key = firstText(value) || 'ruleWide';
  return COMPACT_TRIGGER_KEYS.get(normalizeTriggerKey(key)) || key;
};

export const formatByteRate = (value) => {
  if (!Number.isFinite(value) || value < 0) return '-';
  const units = ['B/s', 'KiB/s', 'MiB/s', 'GiB/s', 'TiB/s'];
  let rate = value;
  let unit = 0;
  while (rate >= 1024 && unit < units.length - 1) {
    rate /= 1024;
    unit += 1;
  }
  return `${Number(rate.toFixed(2))} ${units[unit]}`;
};

export const getFirewallTriggerDetail = (rule) => {
  const current = isRecord(rule) ? rule : {};
  const trigger = isRecord(current.trigger) ? current.trigger : {};
  const dynamicRule = isRecord(trigger.dynamicRule) ? trigger.dynamicRule : {};
  const threshold = toPositiveInteger(trigger.maxConnections);
  const sustain = formatCompactTriggerDuration(trigger, 'sustain');
  const ttl = formatCompactTriggerDuration(trigger, 'block');
  const target = getDynamicRuleTarget(dynamicRule);
  const key = formatCompactTriggerKey(trigger.key);
  if (normalizeTriggerMetric(trigger.metric) === 'bandwidth') {
    const direction = normalizeBandwidthDirection(trigger.direction);
    const directionLabel = { __proto__: null, upload: 'up', download: 'down', total: 'total' }[direction];
    const effect = isRecord(trigger.effect) ? trigger.effect : {};
    const effectAction = normalizeBandwidthEffect(effect.action);
    const effectDuration = firstText(effect.duration);
    const rate = Number.isInteger(trigger.thresholdBps) && trigger.thresholdBps > 0
      ? `>${formatByteRate(trigger.thresholdBps)}`
      : '';
    return [
      rate ? [rate, directionLabel].filter(Boolean).join(' ') : '',
      key,
      sustain ? `hold ${sustain}` : '',
      effectAction ? `→ ${effectAction}` : '',
      effectDuration ? `for ${effectDuration}` : ''
    ].filter(Boolean).join(' · ');
  }
  return [
    threshold === null ? '' : `>${threshold} conn`,
    key,
    sustain ? `hold ${sustain}` : '',
    target ? `→ ${target}` : '',
    ttl ? `ban ${ttl}` : ''
  ].filter(Boolean).join(' · ');
};

export const getConfiguredDynamicRuleTriggers = (firewall) => {
  const current = isRecord(firewall) ? firewall : {};
  const rawRules = Array.isArray(current.rules)
    ? current.rules
    : Array.isArray(current.rule)
      ? current.rule
      : [];
  const entries = [];
  rawRules.forEach((rawRule, index) => {
    if (!isRecord(rawRule)) return;
    const match = isRecord(rawRule.match) ? rawRule.match : {};
    const rule = { ...match, ...rawRule };
    delete rule.match;
    const action = typeof rule.action === 'number'
      ? (rule.action === 5 ? 'trigger' : '')
      : toText(rule.action).toLowerCase();
    if (action !== 'trigger') return;
    const trigger = isRecord(rule.trigger) ? rule.trigger : {};
    const dynamicRule = isRecord(trigger.dynamicRule) ? trigger.dynamicRule : {};
    const sourceIPs = Array.isArray(rule.sourceIP)
      ? rule.sourceIP.map(toText).filter(Boolean)
      : [];
    entries.push({
      index,
      rule,
      trigger,
      dynamicRule,
      title: firstText(rule.ruleTag) || `firewall trigger ${index + 1}`,
      source: sourceIPs.join(', '),
      detail: getFirewallTriggerDetail(rule),
      target: getDynamicRuleTarget(dynamicRule),
      duration: normalizeTriggerMetric(trigger.metric) === 'bandwidth'
        ? toText(trigger.effect?.duration)
        : formatTriggerDuration(trigger, 'block')
    });
  });
  return entries;
};

const validateBandwidthTrigger = (trigger, sustain, legacySustainKey) => {
  for (const field of ['mode', 'maxConnections', 'windowSeconds', 'blockSeconds', 'blockMinutes', 'dynamicRule']) {
    if (trigger[field] !== undefined) return `trigger.${field} is only valid when metric=connection.`;
  }
  if (!['upload', 'download', 'total'].includes(normalizeBandwidthDirection(trigger.direction))) {
    return 'trigger.direction must be upload, download, or total when metric=bandwidth.';
  }
  if (!Number.isInteger(trigger.thresholdBps) || trigger.thresholdBps <= 0) {
    return 'trigger.thresholdBps must be a positive integer when metric=bandwidth.';
  }
  if (toText(trigger.sampleInterval)) {
    const interval = durationMillis(trigger.sampleInterval);
    if (interval === null || interval < 100 || interval > 10000 || interval % 100 !== 0) {
      return 'trigger.sampleInterval must be 100ms to 10s in 100ms increments.';
    }
    const legacyUnit = legacySustainKey === 'sustainMinutes' ? 60000 : 1000;
    const sustainMs = sustain ? durationMillis(sustain) : Number(trigger[legacySustainKey] ?? 0) * legacyUnit;
    if (sustainMs === null || sustainMs % interval !== 0) {
      return 'trigger.sustain must be a whole number of bandwidth sample intervals.';
    }
  }

  const effect = trigger.effect;
  if (!isRecord(effect)) return 'trigger.effect must be an object when metric=bandwidth.';
  const action = normalizeBandwidthEffect(effect.action);
  if (!['block', 'speed'].includes(action)) return 'trigger.effect.action must be block or speed.';
  if (durationMillis(effect.duration) === null) return 'trigger.effect.duration must be a positive duration such as 1m.';
  if (action === 'block') {
    return effect.speed == null ? '' : 'trigger.effect.speed is only valid when trigger.effect.action=speed.';
  }
  if (!isRecord(effect.speed)) return 'trigger.effect.speed must be an object when action=speed.';
  const { uploadBps, downloadBps, burstBytes } = effect.speed;
  if (![uploadBps, downloadBps, burstBytes].every((rate) => isNonNegativeInteger(rate ?? 0))) {
    return 'trigger.effect.speed values must be non-negative integers.';
  }
  if (!(uploadBps > 0 || downloadBps > 0)) {
    return 'trigger.effect.speed uploadBps or downloadBps must be greater than zero.';
  }
  return '';
};

export const validateFirewallTrigger = (rule) => {
  if (!isRecord(rule)) return 'Firewall rule must be a JSON object.';
  const action = typeof rule.action === 'number'
    ? (rule.action === 5 ? 'trigger' : '')
    : toText(rule.action).toLowerCase();
  if (action !== 'trigger') return '';
  if (!isRecord(rule.trigger)) return 'trigger action requires a trigger object.';
  if (rule.limit !== undefined && rule.limit !== null) {
    return 'limit is only valid when action=limit.';
  }

  const trigger = rule.trigger;
  const metric = normalizeTriggerMetric(trigger.metric);
  if (metric !== 'bandwidth' && metric !== 'connection') {
    return `unsupported trigger.metric: ${trigger.metric}.`;
  }
  const key = firstText(trigger.key) || 'ruleWide';
  const normalizedKey = normalizeTriggerKey(key);
  if (!TRIGGER_KEYS.has(normalizedKey)) {
    return `unsupported trigger.key: ${key}.`;
  }
  if (normalizedKey === 'flow' && (metric !== 'bandwidth' || normalizeBandwidthEffect(trigger.effect?.action) !== 'speed')) {
    return 'trigger.key=flow requires metric=bandwidth and effect.action=speed.';
  }
  const sustain = firstText(trigger.sustain);
  const legacySustainKeys = ['sustainSeconds', 'sustainMinutes'];
  const presentLegacySustainKeys = legacySustainKeys.filter((key) => (
    trigger[key] !== undefined && trigger[key] !== null && trigger[key] !== ''
  ));
  if (sustain && presentLegacySustainKeys.length) {
    return `trigger.sustain cannot be combined with legacy trigger.${presentLegacySustainKeys[0]}.`;
  }
  if (presentLegacySustainKeys.length > 1) {
    return 'legacy trigger sustain fields cannot be combined.';
  }
  if (sustain && !/^[1-9][0-9]*(?:ms|s|m|h|d)$/.test(sustain)) {
    return 'trigger.sustain must be a positive duration such as 2ms, 2s, 2m, 2h, or 2d.';
  }
  if (presentLegacySustainKeys.length && toPositiveInteger(trigger[presentLegacySustainKeys[0]]) === null) {
    return `trigger.${presentLegacySustainKeys[0]} must be a positive integer.`;
  }

  if (metric === 'bandwidth') return validateBandwidthTrigger(trigger, sustain, presentLegacySustainKeys[0]);

  for (const field of ['direction', 'thresholdBps', 'sampleInterval', 'effect']) {
    if (trigger[field] != null && trigger[field] !== '') {
      return `trigger.${field} is only valid when metric=bandwidth.`;
    }
  }
  if (toPositiveInteger(trigger.maxConnections) === null) {
    return 'trigger.maxConnections must be a positive integer.';
  }
  const mode = firstText(trigger.mode).toLowerCase() || 'activeconnections';
  if (mode === 'newconnections' || mode === 'new_connections' || mode === 'new') {
    if (toPositiveInteger(trigger.windowSeconds) === null) {
      return 'trigger.windowSeconds must be a positive integer when mode=newConnections.';
    }
  } else if (trigger.windowSeconds !== undefined && Number(trigger.windowSeconds) !== 0) {
    return 'trigger.windowSeconds is only valid when mode=newConnections.';
  }

  const durationPairs = [['blockSeconds', 'blockMinutes', true]];
  for (const [secondsKey, minutesKey, required] of durationPairs) {
    const secondsPresent = trigger[secondsKey] !== undefined && trigger[secondsKey] !== null && trigger[secondsKey] !== '';
    const minutesPresent = trigger[minutesKey] !== undefined && trigger[minutesKey] !== null && trigger[minutesKey] !== '';
    if (secondsPresent && minutesPresent) {
      return `trigger.${secondsKey} and trigger.${minutesKey} cannot both be set.`;
    }
    if (secondsPresent && toPositiveInteger(trigger[secondsKey]) === null) {
      return `trigger.${secondsKey} must be a positive integer.`;
    }
    if (minutesPresent && toPositiveInteger(trigger[minutesKey]) === null) {
      return `trigger.${minutesKey} must be a positive integer.`;
    }
    if (required && !secondsPresent && !minutesPresent) {
      return 'trigger.blockSeconds or trigger.blockMinutes must be set.';
    }
  }

  const hasDynamicRule = trigger.dynamicRule !== undefined && trigger.dynamicRule !== null;
  if (!hasDynamicRule) return '';
  if (normalizedKey !== 'rulewide') {
    return 'trigger.dynamicRule only supports key=ruleWide.';
  }
  if (!isRecord(trigger.dynamicRule)) {
    return 'trigger.dynamicRule must be a routing rule object.';
  }
  const dynamicRule = trigger.dynamicRule;
  if (!firstText(dynamicRule.ruleTag)) {
    return 'trigger.dynamicRule.ruleTag is required.';
  }
  if (!firstText(dynamicRule.outboundTag, dynamicRule.balancerTag)) {
    return 'trigger.dynamicRule requires outboundTag or balancerTag.';
  }
  return '';
};
