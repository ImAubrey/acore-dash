import { normalizeTriggerKey } from '../rules/dynamicRules.js';
import { getConnectionSearchId } from './connectionSearch.js';

const endpointText = (value) => String(value ?? '').trim().toLowerCase().replace(/\.$/, '');

const sourceKey = (address, port) => JSON.stringify([endpointText(address), Number(port)]);

// Lifetime IDs are uint64 strings. Never round them or fall back to a reusable connection ID.
const flowKey = (value) => {
  if (typeof value === 'string') {
    const id = value.trim();
    return id === '0' ? '' : id;
  }
  return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
};

export const indexLiveFlows = (snapshot) => {
  const bySource = new Map();
  const byFlowID = new Map();
  const groups = Array.isArray(snapshot?.connections) ? snapshot.connections : [];
  for (const group of groups) {
    if (!Array.isArray(group?.details)) continue;
    for (const detail of group.details) {
      const flowId = flowKey(detail?.flowId);
      if (flowId) byFlowID.set(flowId, byFlowID.has(flowId) ? null : detail);
      const metadata = detail?.metadata;
      if (!metadata?.sourceIP || !metadata.sourcePort) continue;
      const key = sourceKey(metadata.sourceIP, metadata.sourcePort);
      const candidates = bySource.get(key);
      if (candidates) candidates.push(detail);
      else bySource.set(key, [detail]);
    }
  }
  return { bySource, byFlowID, hasRuntimeRates: Boolean(snapshot?.rateSampledAt) };
};

export const findLimitedLiveFlow = (bucket, { bySource, byFlowID }) => {
  const key = normalizeTriggerKey(bucket.triggerKey);
  if (key === 'flow') return byFlowID.get(flowKey(bucket.flowId)) ?? null;
  if (!key.startsWith('srcipsrcport') || !bucket.sourceIp || !bucket.sourcePort) return null;

  const destinationIp = endpointText(bucket.destinationIp);
  const destinationDomain = endpointText(bucket.destinationDomain);
  const destinationPort = Number(bucket.destinationPort);
  if ((key.includes('dstip') && !destinationIp) || (key.includes('dstport') && !destinationPort)) return null;

  const candidates = bySource.get(sourceKey(bucket.sourceIp, bucket.sourcePort)) ?? [];
  const matches = candidates.filter(({ metadata }) => (
    (!destinationIp || endpointText(metadata.destinationIP) === destinationIp)
    && (!destinationDomain || endpointText(metadata.host) === destinationDomain)
    && (!destinationPort || Number(metadata.destinationPort) === destinationPort)
  ));
  if (matches.length !== 1 || !getConnectionSearchId(matches[0])) return null;
  return matches[0];
};
