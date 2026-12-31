import {
  BALANCER_TEMPLATE,
  FIREWALL_RULE_TEMPLATE,
  INBOUND_TEMPLATE,
  OUTBOUND_TEMPLATE,
  RULE_TEMPLATE,
  SUBSCRIPTION_DATABASE_TEMPLATE,
  SUBSCRIPTION_OUTBOUND_TEMPLATE,
  getFirewallRuleTitle,
  getSubscriptionUrlDisplay,
  normalizeRuleDestination
} from '../../dashboardShared';
import { DYNAMIC_RULE_TEMPLATE } from '../rules/dynamicRuleEntries.js';
import {
  validateDynamicRule,
  validateFirewallRule,
  validateInbound,
  validateOutbound,
  validateRoutingRule,
  validateSubscription,
  validateSubscriptionDatabase
} from './configValidators';

const toText = (value) => String(value || '').trim();

// Everything the item editor can add, change, move or delete: the section and
// the list it lives in, how it is named, what a new one looks like and what is
// checked before saving. A new kind of entry is one more row here.
export const CONFIG_TARGETS = {
  rule: {
    section: 'routing',
    field: 'rules',
    name: 'Rule',
    title: 'rule',
    longTitle: 'routing rule',
    template: RULE_TEMPLATE,
    describe: (rule) => toText(rule?.ruleTag)
      || normalizeRuleDestination(rule?.destination).label
      || toText(rule?.outboundTag)
      || toText(rule?.balancerTag),
    validate: validateRoutingRule
  },
  balancer: {
    section: 'routing',
    field: 'balancers',
    name: 'Balancer',
    title: 'balancer',
    template: BALANCER_TEMPLATE,
    describe: (balancer) => toText(balancer?.tag)
  },
  firewallRule: {
    section: 'firewall',
    field: 'rules',
    name: 'Firewall rule',
    title: 'firewall rule',
    template: FIREWALL_RULE_TEMPLATE,
    describe: (rule, index) => getFirewallRuleTitle(rule, index, { numberedFallback: false }),
    validate: validateFirewallRule
  },
  dynamicRule: {
    section: 'dynamicRules',
    field: 'rules',
    name: 'Dynamic rule',
    title: 'dynamic rule',
    template: DYNAMIC_RULE_TEMPLATE,
    describe: (rule) => toText(rule?.ruleTag),
    validate: validateDynamicRule
  },
  outbound: {
    section: 'outbounds',
    field: 'outbounds',
    name: 'Outbound',
    title: 'outbound',
    template: OUTBOUND_TEMPLATE,
    describe: (outbound) => toText(outbound?.tag),
    validate: validateOutbound
  },
  inbound: {
    section: 'inbounds',
    field: 'inbounds',
    name: 'Inbound',
    title: 'inbound',
    template: INBOUND_TEMPLATE,
    describe: (inbound) => toText(inbound?.tag) || toText(inbound?.protocol),
    validate: validateInbound
  },
  subscription: {
    section: 'subscription',
    field: 'outbounds',
    name: 'Subscription outbound',
    title: 'subscription outbound',
    template: SUBSCRIPTION_OUTBOUND_TEMPLATE,
    describe: (entry) => toText(entry?.name) || getSubscriptionUrlDisplay(toText(entry?.url)),
    validate: validateSubscription
  },
  subscriptionDatabase: {
    section: 'subscription',
    field: 'databases',
    name: 'Subscription database',
    title: 'subscription database',
    template: SUBSCRIPTION_DATABASE_TEMPLATE,
    describe: (entry) => toText(entry?.type) || getSubscriptionUrlDisplay(toText(entry?.url)),
    validate: validateSubscriptionDatabase
  }
};

export const getTargetItems = (sections, target) => {
  const { section, field } = CONFIG_TARGETS[target];
  const items = sections[section].value[field];
  return Array.isArray(items) ? items : [];
};

/** "3. tag", as shown where an entry has to be told apart from its neighbours. */
export const getTargetItemLabel = (target, item, index) => {
  const { describe, title } = CONFIG_TARGETS[target];
  return `${index + 1}. ${describe(item, index) || title}`;
};

/**
 * The list with `item` placed after position `after` (-1 is the top). With
 * `index`, the entry there is replaced and moved; without, the list grows.
 */
export const placeItem = (items, item, { index = -1, after = -1 } = {}) => {
  const next = [...items];
  const position = Number(after);
  const wanted = Number.isFinite(position) && position >= 0 ? position + 1 : 0;
  if (index >= 0) next.splice(index, 1);
  const shifted = index >= 0 && wanted > index ? wanted - 1 : wanted;
  next.splice(Math.min(shifted, next.length), 0, item);
  return next;
};
