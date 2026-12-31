import {
  firstText,
  isRecord,
  parseKeepTime,
  toCount,
  toPositiveInteger,
  toText
} from './dynamicRules.js';

// The dynamicRules section of the config. An entry has a `trigger`, the `rule`
// it switches on, and a place (`position`) among the static rules. The core
// reports each entry it loaded as a family with its number of instances.

export const DYNAMIC_RULE_TEMPLATE = {
  ruleTag: 'source-quarantine',
  trigger: { protocol: ['bittorrent'] },
  target: 'routing',
  rule: { source: ['current-source-ip'], outboundTag: 'slow-exit' },
  keepTime: '10m'
};

const MAX_INSTANCES_LIMIT = 65536;
const ROUTING_KEYS = ['outboundTag', 'balancerTag', 'destination'];
const FIREWALL_KEYS = ['action', 'limit', 'speed', 'trigger'];
const FIREWALL_ACTIONS = ['mark', 'allow', 'block', 'limit', 'speed'];
const NOT_IN_TRIGGER = [...ROUTING_KEYS, 'ruleTag'];

/** The entries of the section, which is `{ rules: [...] }` or the bare list. */
export const readDynamicRuleEntries = (section) => {
  const rules = Array.isArray(section) ? section : section?.rules;
  return (Array.isArray(rules) ? rules : []).map((rule) => (isRecord(rule) ? rule : {}));
};

const isFilled = (value) => {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
};

// The core reads field names without regard to case.
const sameName = (left, right) => left.toLowerCase() === right.toLowerCase();
const findKey = (record, name) => Object.keys(record).find((key) => sameName(key, name));
const findFilledKey = (record, names) => names
  .map((name) => findKey(record, name))
  .find((key) => key && isFilled(record[key])) || '';

/** "current" or "current-<name>", also with "/24" or "/24/56" behind it. */
export const isShortcutToken = (value) => typeof value === 'string'
  && /^current(-[a-z-]*)?$/.test(value.trim().toLowerCase().replace(/_/g, '-').split('/')[0]);

/** Whether an entry inserts a routing or a firewall rule: as written, or judged by its fields. */
export const resolveDynamicRuleTarget = (entry) => {
  const template = isRecord(entry?.rule) ? entry.rule : {};
  const routingKey = findFilledKey(template, ROUTING_KEYS);
  const firewallKey = findFilledKey(template, FIREWALL_KEYS);
  const target = toText(entry?.target).toLowerCase();
  const fail = (error) => ({ target: ['routing', 'firewall'].includes(target) ? target : '', error });
  if (!target) {
    if (routingKey && firewallKey) {
      return fail(`rule mixes a routing target (${routingKey}) with a firewall field (${firewallKey}).`);
    }
    if (!routingKey && !firewallKey) {
      return fail('target is required: rule has neither outboundTag/balancerTag nor a firewall action.');
    }
    return { target: routingKey ? 'routing' : 'firewall', error: '' };
  }
  if (target !== 'routing' && target !== 'firewall') return fail(`unsupported target ${entry.target} (routing or firewall).`);
  if (target === 'routing' && firewallKey) return fail(`target routing contradicts rule.${firewallKey}, a firewall field.`);
  if (target === 'firewall' && routingKey) return fail(`target firewall contradicts rule.${routingKey}, a routing target.`);
  return { target, error: '' };
};

/**
 * Reads "first", "last", "before:<ruleTag>", "after:<ruleTag>" or
 * `{ before | after: "<ruleTag>" }`. The label is worded as the core reports
 * it: "before default".
 */
export const parseDynamicRulePosition = (value) => {
  const fail = (error) => ({ label: '', error });
  const beside = (kind, tag) => {
    const anchor = toText(tag).replace(/^\+/, '');
    if (!anchor) return fail(`position ${kind} needs the ruleTag of a static rule.`);
    if (/^[!+]/.test(anchor)) return fail(`position anchor ${anchor} must be a plain ruleTag.`);
    return { label: `${kind} ${anchor}`, error: '' };
  };
  if (value === undefined || value === null) return { label: 'first', error: '' };
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^(first|last)$/i.test(text)) return { label: text.toLowerCase(), error: '' };
    const [, kind, anchor] = /^(before|after):(.*)$/i.exec(text) || [];
    return kind
      ? beside(kind.toLowerCase(), anchor)
      : fail(`position ${text} must be first, last, before:<ruleTag> or after:<ruleTag>.`);
  }
  if (!isRecord(value)) return fail('position must be a string or an object with before or after.');
  const keys = Object.keys(value);
  if (keys.length === 0) return fail('position object needs before or after.');
  if (keys.length > 1) return fail('position must set only one of before and after.');
  const [key] = keys;
  if (!/^(before|after)$/i.test(key)) return fail(`position.${key} is not supported (use before or after).`);
  if (typeof value[key] !== 'string') return fail(`position.${key} must be a ruleTag string.`);
  return beside(key.toLowerCase(), value[key]);
};

/** What the list shows of an entry of the config. */
const describeEntry = (entry) => {
  const template = isRecord(entry.rule) ? entry.rule : {};
  const { destination } = template;
  const position = parseDynamicRulePosition(entry.position);
  return {
    ruleTag: firstText(entry.ruleTag),
    enabled: entry.enable !== false,
    target: resolveDynamicRuleTarget(entry).target,
    outboundTag: firstText(template.outboundTag, isRecord(destination) ? destination.tag : destination),
    balancerTag: firstText(template.balancerTag),
    action: typeof template.action === 'string' ? template.action.trim().toLowerCase() : '',
    keepTime: firstText(entry.keepTime),
    position: position.label
  };
};

/** The `dynamicRuleFamilies` of /rules/runtime. */
export const normalizeDynamicRuleFamilies = (value) => (Array.isArray(value) ? value : [])
  .filter(isRecord)
  .map((item) => ({
    ruleTag: firstText(item.ruleTag),
    target: firstText(item.target).toLowerCase(),
    outboundTag: firstText(item.outboundTag),
    balancerTag: firstText(item.balancerTag),
    action: firstText(item.action).toLowerCase(),
    keepTime: firstText(item.keepTime),
    position: firstText(item.position) || 'first',
    instances: toCount(item.instances),
    maxInstances: toCount(item.maxInstances),
    dropped: toCount(item.dropped),
    detached: Boolean(item.detached),
    detachedReason: firstText(item.detachedReason),
    degraded: Boolean(item.degraded),
    degradedReason: firstText(item.degradedReason)
  }));

export const formatFamilyCount = ({ instances, maxInstances }) => (
  maxInstances > 0 ? `${instances} / ${maxInstances}` : String(instances)
);

/** What a rule does: where it routes to, or its firewall action. */
export const formatDynamicRuleEffect = ({ outboundTag, balancerTag, action } = {}) => {
  if (outboundTag) return `→ ${outboundTag}`;
  if (balancerTag) return `→ balancer:${balancerTag}`;
  return action || '';
};

/**
 * The entries of the config, each with the family the core runs for it, then
 * the families without an entry: those deleted or renamed since the last
 * reload. They have no index.
 */
export const getDynamicRuleRows = (entries, runtimeFamilies) => {
  const families = new Map(normalizeDynamicRuleFamilies(runtimeFamilies).map((family) => [family.ruleTag, family]));
  const rows = entries.map((rule, index) => {
    const entry = describeEntry(rule);
    const family = (entry.enabled && entry.ruleTag && families.get(entry.ruleTag)) || null;
    if (family) families.delete(entry.ruleTag);
    return { index, entry, family };
  });
  return [...rows, ...[...families.values()].map((family) => ({ index: -1, entry: null, family }))];
};

/**
 * Where the families of one target ("routing" or "firewall") stand among its
 * static rules. Families that are detached, or whose neighbour is not in
 * `rules`, are left out.
 */
export const placeDynamicRuleFamilies = (runtimeFamilies, rules, target) => {
  const plainTag = (value) => toText(value).replace(/^\+/, '');
  const tags = rules.map((rule) => plainTag(rule?.ruleTag));
  const places = { first: [], last: [], before: new Map(), after: new Map() };
  for (const family of normalizeDynamicRuleFamilies(runtimeFamilies)) {
    if (family.target !== target || family.detached) continue;
    const [, kind, anchor] = /^(first|last|before|after)(?: (.+))?$/i.exec(family.position) || [];
    const place = places[kind?.toLowerCase()];
    if (Array.isArray(place)) place.push(family);
    else if (place && anchor) {
      const index = tags.indexOf(plainTag(anchor));
      if (index >= 0) place.set(index, [...(place.get(index) || []), family]);
    }
  }
  return places;
};

/**
 * What can be checked before a reload. The core checks the match fields and
 * the shortcuts themselves. Returns the first problem, or an empty text.
 */
export const validateDynamicRuleEntry = (entry, { otherRuleTags = [] } = {}) => {
  if (!isRecord(entry)) return 'Dynamic rule must be a JSON object.';
  const { ruleTag, enable, trigger, rule, keepTime, maxInstances } = entry;
  if (typeof ruleTag !== 'string' || !ruleTag.trim()) return 'ruleTag is required.';
  if (ruleTag.trim() !== ruleTag) return 'ruleTag must not start or end with spaces.';
  if (/^[!+]/.test(ruleTag)) return "ruleTag must not start with '!' or '+'.";
  if (otherRuleTags.includes(ruleTag)) return `ruleTag ${ruleTag} is already used by another dynamic rule.`;
  if (enable !== undefined && typeof enable !== 'boolean') return 'enable must be a boolean.';
  if (entry.action !== undefined && entry.action !== null) {
    if (typeof entry.action !== 'string') return 'action must be a string.';
    if (!['', 'insert', 'insertrule'].includes(entry.action.toLowerCase().replace(/[-_\s]/g, ''))) {
      return `unsupported action ${entry.action} (only insertRule).`;
    }
  }

  const holdsShortcut = (value) => [value].flat().some(isShortcutToken);
  if (!isRecord(trigger) || !Object.values(trigger).some(isFilled)) {
    return 'trigger must be an object with at least one match field.';
  }
  for (const [key, value] of Object.entries(trigger)) {
    const refused = (NOT_IN_TRIGGER.some((name) => sameName(name, key)) && isFilled(value))
      || (sameName(key, 'reLookup') && value === true)
      || (sameName(key, 'tcpConcurrent') && isFilled(value));
    if (refused) return `trigger must not set ${key}.`;
    if (holdsShortcut(value)) return `trigger.${key}: shortcuts are only valid inside rule.`;
  }

  if (!isRecord(rule)) return 'rule must be an object.';
  if (findKey(rule, 'enable')) return "rule.enable is not supported; use the entry's enable.";
  const { target, error } = resolveDynamicRuleTarget(entry);
  if (error) return error;
  if (target === 'routing' && !findFilledKey(rule, ROUTING_KEYS)) {
    return 'target routing requires rule.outboundTag or rule.balancerTag.';
  }
  const action = target === 'firewall' ? rule[findKey(rule, 'action')] : undefined;
  if (typeof action === 'string' && action.trim() && !FIREWALL_ACTIONS.includes(action.trim().toLowerCase())) {
    return 'rule.action must be mark, allow, block, limit or speed.';
  }
  for (const [key, value] of Object.entries(rule)) {
    if (holdsShortcut(value) && [value].flat().length !== 1) return `rule.${key}: a shortcut must be the field's only value.`;
  }

  if (!isFilled(keepTime)) return 'keepTime is required.';
  if (typeof keepTime !== 'string' || !parseKeepTime(keepTime)) {
    return 'keepTime must be a duration such as 10m, follow-flow, or follow-flow+30s.';
  }
  if (maxInstances !== undefined && maxInstances !== null) {
    const max = toPositiveInteger(maxInstances);
    if (max === null || max > MAX_INSTANCES_LIMIT) return `maxInstances must be between 1 and ${MAX_INSTANCES_LIMIT}.`;
  }
  return parseDynamicRulePosition(entry.position).error;
};
