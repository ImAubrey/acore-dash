import { normalizeTriggerKey } from './dynamicRules.js';

/** What of a connection's addresses and ports a rule can group by. */
export const TUPLE_KEY_OPTIONS = [
  { value: 'srcIp', label: 'Source IP' },
  { value: 'srcPort', label: 'Source port' },
  { value: 'srcIpSrcPort', label: 'Source IP + source port' },
  { value: 'dstIp', label: 'Destination IP' },
  { value: 'srcIpDstIp', label: 'Source IP + destination IP' },
  { value: 'srcPortDstIp', label: 'Source port + destination IP' },
  { value: 'srcIpSrcPortDstIp', label: 'Source IP + source port + destination IP' },
  { value: 'dstPort', label: 'Destination port' },
  { value: 'srcIpDstPort', label: 'Source IP + destination port' },
  { value: 'srcPortDstPort', label: 'Source port + destination port' },
  { value: 'srcIpSrcPortDstPort', label: 'Source IP + source port + destination port' },
  { value: 'dstIpDstPort', label: 'Destination IP + destination port' },
  { value: 'srcIpDstIpDstPort', label: 'Source IP + destination IP + destination port' },
  { value: 'srcPortDstIpDstPort', label: 'Source port + destination IP + destination port' },
  { value: 'srcIpSrcPortDstIpDstPort', label: 'Full four-tuple' }
];

const PREFIX_KEY_OPTIONS = [
  { value: 'srcPrefix', label: 'Source prefix' },
  { value: 'dstPrefix', label: 'Destination prefix' }
];

// Limits call the pair of addresses srcDstIp, triggers call it srcIpDstIp.
export const LIMIT_KEY_OPTIONS = [
  ...TUPLE_KEY_OPTIONS.map((option) => (option.value === 'srcIpDstIp' ? { ...option, value: 'srcDstIp' } : option)),
  ...PREFIX_KEY_OPTIONS,
  { value: 'dstDomain', label: 'Destination domain' },
  { value: 'srcIpDstDomain', label: 'Source IP + destination domain' }
];

export const SPEED_KEY_OPTIONS = [
  ...LIMIT_KEY_OPTIONS.filter((option) => ['srcIp', 'dstIp', 'srcDstIp'].includes(option.value)),
  ...PREFIX_KEY_OPTIONS
];

// By the numbers the core gives them, which rules read back from it can carry.
const LIMIT_KEYS = [
  'srcIp', 'dstIp', 'srcDstIp', 'srcPrefix', 'dstPrefix', 'srcDstDomain', 'dstDomain', 'srcIpDstDomain',
  'srcPort', 'srcIpSrcPort', 'srcPortDstIp', 'srcIpSrcPortDstIp', 'dstPort', 'srcIpDstPort', 'srcPortDstPort',
  'srcIpSrcPortDstPort', 'dstIpDstPort', 'srcIpDstIpDstPort', 'srcPortDstIpDstPort', 'srcIpSrcPortDstIpDstPort'
];

const LIMIT_KEYS_BY_TOKEN = new Map([
  ...LIMIT_KEYS.flatMap((key, number) => [[String(number), key], [key.toLowerCase(), key]]),
  ['srcipdstip', 'srcDstIp']
]);

/** The name of a limit's key in any spelling the core takes, or the text itself. */
export const resolveLimitKey = (value) => {
  const text = String(value ?? '').trim();
  return LIMIT_KEYS_BY_TOKEN.get(normalizeTriggerKey(text)) || text;
};
