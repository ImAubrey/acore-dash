const COMMON_CC_SECOND_LEVEL_LABELS = new Set(['ac', 'co', 'com', 'edu', 'gov', 'net', 'org']);

const getHostFromConnectionDetail = (detail) => (
  detail?.metadata?.host
  || detail?.metadata?.destinationHost
  || detail?.metadata?.destinationIP
  || ''
);

const normalizeHostText = (value) => {
  let host = String(value || '').trim().toLowerCase();
  if (!host) return '';
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }
  const slashIndex = host.indexOf('/');
  if (slashIndex >= 0) {
    host = host.slice(0, slashIndex);
  }
  const portMatch = host.match(/^(.*):(\d+)$/);
  if (portMatch && !portMatch[1].includes(':')) {
    host = portMatch[1];
  }
  return host;
};

const IPV4_HOST_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$/;

const toRootDomain = (value) => {
  const host = normalizeHostText(value);
  if (!host) return '';
  if (host === 'mixed' || host === 'unknown') return '';
  if (IPV4_HOST_REGEX.test(host) || host.includes(':')) return host;
  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) return host;
  const tld = labels[labels.length - 1];
  const sld = labels[labels.length - 2];
  if (tld.length === 2 && COMMON_CC_SECOND_LEVEL_LABELS.has(sld) && labels.length >= 3) {
    return labels.slice(-3).join('.');
  }
  return labels.slice(-2).join('.');
};

const extractSearchHostCandidate = (query) => {
  const normalized = String(query || '').trim().toLowerCase();
  if (!normalized) return '';
  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    if (token.startsWith('!')) continue;
    const cleaned = token.replace(/^[`"'(\[]+|[`"')\]]+$/g, '');
    if (!cleaned) continue;
    let host = '';
    if (cleaned.includes('://')) {
      try {
        host = normalizeHostText(new URL(cleaned).hostname);
      } catch (_err) {
        host = '';
      }
    }
    if (!host) {
      host = normalizeHostText(cleaned);
    }
    if (!host) continue;
    if (host.includes('.') || IPV4_HOST_REGEX.test(host) || host.includes(':')) {
      return host;
    }
  }
  return '';
};

/**
 * A name for a group of several destinations: the root domain that the search
 * asks for if the group has it, else the most frequent one.
 */
export const resolveMixedDestinationRoot = (conn, visibleDetails, destinationRaw, normalizedConnSearchQuery) => {
  const base = String(destinationRaw || '').trim();
  if (base.toLowerCase() !== 'mixed') return base;
  const details = visibleDetails.length
    ? visibleDetails
    : (Array.isArray(conn?.details) ? conn.details : []);
  const rootCounts = new Map();
  details.forEach((detail) => {
    const rootDomain = toRootDomain(getHostFromConnectionDetail(detail));
    if (!rootDomain) return;
    rootCounts.set(rootDomain, (rootCounts.get(rootDomain) || 0) + 1);
  });
  if (rootCounts.size === 0) {
    return base;
  }
  const queryHost = extractSearchHostCandidate(normalizedConnSearchQuery);
  const queryRoot = toRootDomain(queryHost);
  if (queryRoot) {
    if (rootCounts.has(queryRoot)) {
      return queryRoot;
    }
    for (const candidate of rootCounts.keys()) {
      if (candidate.includes(queryRoot) || queryRoot.includes(candidate)) {
        return candidate;
      }
    }
  }
  let selected = '';
  let maxCount = -1;
  rootCounts.forEach((count, root) => {
    if (count > maxCount) {
      maxCount = count;
      selected = root;
      return;
    }
    if (count === maxCount && selected && root < selected) {
      selected = root;
    }
  });
  return selected || base;
};
