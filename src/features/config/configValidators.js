import {
  FIREWALL_ACTION_LABELS,
  normalizeFirewallRule,
  normalizeRuleDestination
} from '../../dashboardShared';
import { validateTimeOutbounds } from '../nodes/outboundVisualHelpers';
import { validateDynamicRuleEntry } from '../rules/dynamicRuleEntries.js';
import { validateFirewallTrigger } from '../rules/dynamicRules';
import { validateRuleEditorValue } from '../rules/ruleVisualEditor';

// Checks run on an entry before it is saved. Each takes the parsed entry and
// the other entries of its list, returns what to store, and throws an Error
// with the text for the editor.

const isUnset = (value) => value === undefined || value === null;
const toText = (value) => String(value || '').trim();

const fail = (message) => {
  throw new Error(message);
};

const failWith = (message) => {
  if (message) fail(message);
};

const expectType = (entry, type, fields) => {
  for (const field of fields) {
    if (!isUnset(entry[field]) && typeof entry[field] !== type) fail(`${field} must be a ${type}.`);
  }
};

const readDestination = (value) => {
  const destination = normalizeRuleDestination(value);
  if (!destination.isValid) fail(destination.error);
  return destination;
};

// targetTag is the old name of destination; it only counts when nothing newer is set.
const moveTargetTag = ({ targetTag, ...rule }) => {
  if (isUnset(targetTag)) return rule;
  if (typeof targetTag !== 'string') fail('targetTag must be a string.');
  const hasTarget = readDestination(rule.destination).hasTarget
    || (typeof rule.outboundTag === 'string' && rule.outboundTag.trim())
    || (typeof rule.balancerTag === 'string' && rule.balancerTag.trim());
  const tag = targetTag.trim();
  return !hasTarget && tag ? { ...rule, destination: tag } : rule;
};

export const validateRoutingRule = (entry) => {
  const rule = moveTargetTag(entry);
  expectType(rule, 'string', ['ruleTag', 'outboundTag', 'balancerTag']);
  const destination = readDestination(rule.destination);
  if (destination.isObject && !destination.hasTarget) {
    fail('destination.tag is required when destination is an object.');
  }
  const ruleTag = toText(rule.ruleTag);
  if (ruleTag.startsWith('!')) fail("ruleTag must not start with '!'.");
  const targets = [destination.hasTarget, toText(rule.outboundTag), toText(rule.balancerTag)].filter(Boolean);
  if (targets.length > 1) {
    fail('Use only one of destination/outboundTag/balancerTag (destination recommended).');
  }
  if (targets.length === 0 && !ruleTag) {
    fail('Rule with no destination/outboundTag/balancerTag must set ruleTag.');
  }
  failWith(validateRuleEditorValue(rule, 'rule'));
  return rule;
};

export const validateFirewallRule = (entry) => {
  const rule = normalizeFirewallRule(entry);
  expectType(rule, 'string', ['ruleTag']);
  if (rule.destination !== undefined || rule.outboundTag !== undefined || rule.balancerTag !== undefined) {
    fail('Firewall rules do not support destination/outboundTag/balancerTag.');
  }
  for (const field of ['reLookup', 'tcpConcurrent']) {
    if (rule[field] !== undefined) fail(`Firewall rules do not support ${field}.`);
  }
  if (!isUnset(rule.action) && typeof rule.action !== 'string' && typeof rule.action !== 'number') {
    fail('action must be a string or number.');
  }
  if (typeof rule.action === 'number') {
    if (!(rule.action in FIREWALL_ACTION_LABELS)) {
      fail('action must be mark, allow, block, limit, speed, or trigger.');
    }
    rule.action = FIREWALL_ACTION_LABELS[rule.action];
  }
  if (typeof rule.action === 'string') rule.action = rule.action.trim();
  failWith(validateFirewallTrigger(rule));
  if (!isUnset(rule.limit) && (typeof rule.limit !== 'object' || Array.isArray(rule.limit))) {
    fail('limit must be a JSON object.');
  }
  if (!toText(rule.ruleTag) && !toText(rule.action)) fail('Firewall rule without ruleTag must set action.');
  failWith(validateRuleEditorValue(rule, 'firewallRule'));
  return rule;
};

export const validateDynamicRule = (entry, others) => {
  failWith(validateDynamicRuleEntry(entry, { otherRuleTags: others.map((other) => other?.ruleTag) }));
  return entry;
};

export const validateOutbound = (outbound, others) => {
  if (toText(outbound.protocol).toLowerCase() === 'ntp') failWith(validateTimeOutbounds([...others, outbound]));
  return outbound;
};

export const validateInbound = (inbound) => {
  expectType(inbound, 'string', ['tag', 'protocol', 'listen']);
  if (!isUnset(inbound.port) && !['number', 'string'].includes(typeof inbound.port)) {
    fail('port must be a number or string.');
  }
  return inbound;
};

const requireUrl = (entry) => {
  expectType(entry, 'string', ['url']);
  if (!toText(entry.url)) fail('url is required.');
};

// Both kinds of subscription are updated by an interval or by a cron expression.
const readSchedule = (entry) => {
  const next = { ...entry };
  for (const field of ['interval', 'cron', 'crontab']) {
    if (isUnset(next[field])) continue;
    expectType(next, 'string', [field]);
    next[field] = next[field].trim();
    if (!next[field]) delete next[field];
  }
  if (toText(next.interval) && toText(next.cron || next.crontab)) {
    fail('interval and cron/crontab cannot both be set.');
  }
  return next;
};

export const validateSubscription = (subscription) => {
  requireUrl(subscription);
  expectType(subscription, 'boolean', ['enabled']);
  expectType(subscription, 'string', ['name', 'format', 'tagPrefix', 'insert']);
  return readSchedule(subscription);
};

export const validateSubscriptionDatabase = (database) => {
  expectType(database, 'string', ['type']);
  const type = toText(database.type).toLowerCase();
  if (!type) fail('type is required.');
  if (!['geoip', 'geosite', 'ja4'].includes(type)) fail('type must be geoip, geosite, or ja4.');
  requireUrl(database);
  expectType(database, 'boolean', ['enabled']);
  return readSchedule({ ...database, type, url: toText(database.url) });
};
