import { getConnectionCategory } from './connectionCategory.js';
import { getDetailJa4DbLabel } from './connectionJa4.js';

export const normalizeDomainSource = (value) => {
  const source = String(value || '').trim().toLowerCase();
  if (!source) return '';
  if (source === 'dns') return 'dns';
  if (source === 'sni') return 'sni';
  if (source === 'sniff' || source === 'sniffer') return 'sniff';
  if (source === 'mixed') return 'mixed';
  return '';
};

const text = (value) => String(value ?? '').trim();

/**
 * The values of a flow that can be filtered by, as its details show them. The
 * names are what a condition starts with: `inbound:l_user`, `port:443`.
 */
const FLOW_FIELDS = {
  host: ({ metadata }) => metadata?.host || metadata?.destinationIP || 'unknown',
  port: ({ metadata }) => metadata?.destinationPort,
  'domain-source': ({ metadata }) => normalizeDomainSource(metadata?.domainSource),
  source: ({ metadata }) => metadata?.sourceIP || '0.0.0.0',
  'source-port': ({ metadata }) => metadata?.sourcePort,
  'acore-src': ({ metadata }) => metadata?.acoreSrcIP || '-',
  'acore-src-port': ({ metadata }) => metadata?.acoreSrcPort,
  user: ({ metadata }) => metadata?.user || '-',
  inbound: ({ metadata }) => metadata?.inboundTag || '-',
  'inbound-type': ({ metadata }) => metadata?.inboundName || '-',
  outbound: ({ metadata }) => metadata?.outboundTag || '-',
  rule: (flow) => flow.rulePayload || flow.rule || '-',
  category: (flow) => {
    const { status, categories, label } = getConnectionCategory(flow);
    return status === 'classified' ? categories : label;
  },
  'firewall-flow': ({ metadata }) => metadata?.firewallFlow || '-',
  ja4: (flow) => getDetailJa4DbLabel(flow, '-')
};

/** The value of a field as text; '' if the flow has none to show. */
export const getFlowValue = (name, flow) => text(FLOW_FIELDS[name](flow || {}));

// Quotes hold a condition together, so they cannot be part of its value.
const toConditionValue = (value) => text(value).replace(/["\s]+/g, ' ').trim();

/** The condition for exactly this value of a field. */
export const toFieldTerm = (name, value) => {
  const wanted = toConditionValue(value);
  return `${name}:${wanted.includes(' ') ? `"${wanted}"` : wanted}`;
};

/** The field and the value a condition asks for, or null if it is a plain word. */
export const readFieldTerm = (term) => {
  const colon = term.indexOf(':');
  const name = term.slice(0, Math.max(colon, 0));
  const value = toConditionValue(term.slice(colon + 1));
  return value && Object.hasOwn(FLOW_FIELDS, name) ? { name, value } : null;
};

/** Whether a flow, or any flow of a group, has this value. */
export const matchesField = (connection, { name, value }) => {
  if (!connection) return false;
  const flows = connection.details?.length > 0 ? connection.details : [connection];
  return flows.some((flow) => [FLOW_FIELDS[name](flow)].flat()
    .some((shown) => toConditionValue(shown).toLowerCase() === value.toLowerCase()));
};
