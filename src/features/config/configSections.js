import {
  getDynamicRulesDraft,
  getFirewallDraft,
  getRoutingDraft,
  isPlainObject,
  normalizeFirewallConfig,
  saveDynamicRulesDraft,
  saveFirewallDraft,
  saveRoutingDraft
} from '../../dashboardShared';
import { keepSame } from '../common/sameJson.js';
import { readDynamicRuleEntries } from '../rules/dynamicRuleEntries.js';

const toList = (value) => (Array.isArray(value) ? value : []);
const toEntries = (value) => (isPlainObject(value) ? [value] : toList(value));

const NO_ROUTING = { rules: [], balancers: [] };
const NO_FIREWALL = { rules: [] };
const NO_DYNAMIC_RULES = { rules: [] };
const NO_SUBSCRIPTION = { inbound: '', outbounds: [], databases: [], full: [], extras: {} };

// The parts of the server's config that are edited entry by entry. `read`
// takes a section out of the server's answer and `body` puts it back.
// Sections with a `draft` keep edits in this browser until the next hot
// reload; the others are written to the server at once. An `optional` section
// is `missing` on a core that does not know it.
export const CONFIG_SECTIONS = {
  routing: {
    title: 'Routing',
    empty: NO_ROUTING,
    read: (resp) => ({
      rules: toList(resp?.routing?.rules),
      balancers: toList(resp?.routing?.balancers)
    }),
    body: ({ rules, balancers }) => ({ routing: { rules, balancers } }),
    draft: {
      get: getRoutingDraft,
      save: saveRoutingDraft,
      pack: ({ rules, balancers }, baseline) => ({ rules, balancers, baseRules: baseline.rules }),
      unpack: (draft, baseline) => ({
        value: { rules: toList(draft.rules), balancers: toList(draft.balancers) },
        baseline: draft.baseRules?.length > 0 ? { ...baseline, rules: draft.baseRules } : baseline
      })
    }
  },
  firewall: {
    title: 'Firewall',
    empty: NO_FIREWALL,
    read: (resp) => normalizeFirewallConfig(resp?.firewall),
    body: (firewall) => ({ firewall }),
    draft: {
      get: getFirewallDraft,
      save: saveFirewallDraft,
      pack: (firewall, baseFirewall) => ({ firewall, baseFirewall }),
      unpack: (draft, baseline) => ({
        value: normalizeFirewallConfig(draft.firewall),
        baseline: Object.keys(draft.baseFirewall || {}).length > 0
          ? normalizeFirewallConfig(draft.baseFirewall)
          : baseline
      })
    }
  },
  dynamicRules: {
    title: 'Dynamic rules',
    optional: true,
    empty: NO_DYNAMIC_RULES,
    read: (resp) => ({ rules: readDynamicRuleEntries(resp?.dynamicRules) }),
    body: ({ rules }) => ({ dynamicRules: { rules } }),
    draft: {
      get: getDynamicRulesDraft,
      save: saveDynamicRulesDraft,
      pack: (dynamicRules, baseDynamicRules) => ({ dynamicRules, baseDynamicRules }),
      unpack: (draft, baseline) => {
        const base = readDynamicRuleEntries(draft.baseDynamicRules);
        return {
          value: { rules: readDynamicRuleEntries(draft.dynamicRules) },
          baseline: base.length > 0 ? { rules: base } : baseline
        };
      }
    }
  },
  outbounds: {
    title: 'Outbounds',
    empty: { outbounds: [] },
    read: (resp) => ({ outbounds: toList(resp?.outbounds) }),
    body: ({ outbounds }) => ({ outbounds })
  },
  inbounds: {
    title: 'Inbounds',
    empty: { inbounds: [] },
    read: (resp) => ({ inbounds: toList(resp?.inbounds) }),
    body: ({ inbounds }) => ({ inbounds })
  },
  subscription: {
    title: 'Subscription',
    empty: NO_SUBSCRIPTION,
    // `extras` holds fields of newer cores that the console does not know, so
    // that saving a field shown here never erases them.
    read: (resp) => {
      const {
        outbound,
        database,
        full,
        'subscription-inbound': inbound,
        subscriptionInbound,
        ...extras
      } = isPlainObject(resp?.subscription) ? resp.subscription : {};
      return {
        inbound: String(inbound || subscriptionInbound || '').trim(),
        outbounds: toEntries(outbound),
        databases: toEntries(database),
        full: toEntries(full),
        extras
      };
    },
    body: ({ inbound, outbounds, databases, full, extras }) => {
      const subscription = { ...extras };
      const tag = String(inbound || '').trim();
      if (tag) subscription['subscription-inbound'] = tag;
      if (outbounds.length > 0) subscription.outbound = outbounds;
      if (databases.length > 0) subscription.database = databases;
      if (full.length > 0) subscription.full = full;
      return { subscription: Object.keys(subscription).length > 0 ? subscription : null };
    }
  }
};

/** The sections of a server nothing has been read from yet. */
export const createConfigSections = (base) => Object.fromEntries(
  Object.entries(CONFIG_SECTIONS).map(([name, { empty, draft }]) => [name, {
    value: empty,
    baseline: empty,
    path: '',
    ready: false,
    missing: false,
    edited: false,
    error: '',
    hasDraft: Boolean(draft?.get(base))
  }])
);

/**
 * Applies a change to one section. Values that did not change keep their
 * identity, so refreshing a page that is already up to date draws nothing.
 */
export const patchConfigSection = (section, change) => {
  const next = { ...section, ...change };
  next.value = keepSame(section.value, next.value);
  next.baseline = keepSame(section.baseline, next.baseline);
  return Object.keys(next).every((key) => Object.is(next[key], section[key])) ? section : next;
};
