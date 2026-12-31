import {
  CONNECTION_SORT_FIELDS,
  getConnectionRateKey,
  getDetailDestinationLabel,
  getDetailKey,
  getDetailLastSeen,
  getDetailSourceLabel,
  getInlineRatePair,
  getResolvedRatePair,
  parseTimestamp
} from '../../dashboardShared';

const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const TRAFFIC_KEYS = ['upload', 'download'];

const toAmount = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
};

const compareWith = (field, dir) => {
  const direction = dir === 'asc' ? 1 : -1;
  return field.type === 'number'
    ? (a, b) => ((a || 0) - (b || 0)) * direction
    : (a, b) => COLLATOR.compare(String(a), String(b)) * direction;
};

const readDetailValue = (conn, detail, key) => {
  switch (key) {
    case 'destination': return getDetailDestinationLabel(detail);
    case 'source': return getDetailSourceLabel(detail);
    case 'rule': return detail?.rulePayload || detail?.rule || conn?.rulePayload || conn?.rule || '-';
    case 'sessions': return parseTimestamp(getDetailLastSeen(detail));
    default: return '';
  }
};

/**
 * Groups and the flows in them, ordered by one column. Live lists order
 * traffic by `rates`; closed ones have none and go by volume.
 */
export function sortConnections(groups, { key, dir }, rates = null) {
  const field = CONNECTION_SORT_FIELDS[key];
  if (!field || key === 'default') return groups;
  const compare = compareWith(field, dir);
  const isTraffic = TRAFFIC_KEYS.includes(key);

  const groupValue = (conn) => (isTraffic && rates
    ? getResolvedRatePair(rates.connRates.get(getConnectionRateKey(conn)), getInlineRatePair(conn))[key]
    : field.getValue(conn));
  const detailValue = (conn, detail, index) => {
    if (!isTraffic) return readDetailValue(conn, detail, key);
    if (!rates) return toAmount(detail?.[key]);
    const measured = rates.detailRates.get(getDetailKey(getConnectionRateKey(conn), detail, index));
    return toAmount(getResolvedRatePair(measured, getInlineRatePair(detail))[key]);
  };

  const sortDetails = (conn) => {
    const details = Array.isArray(conn?.details) ? conn.details : [];
    if (details.length < 2) return conn;
    const sorted = details
      .map((detail, index) => ({ detail, index, value: detailValue(conn, detail, index) }))
      .sort((a, b) => compare(a.value, b.value) || a.index - b.index);
    return sorted.every((entry, index) => entry.index === index)
      ? conn
      : { ...conn, details: sorted.map((entry) => entry.detail) };
  };

  return groups
    .map((conn) => ({ conn, value: groupValue(conn) }))
    .sort((a, b) => compare(a.value, b.value))
    .map((entry) => sortDetails(entry.conn));
}

/** The visible columns after a click on `key`. Upload and download go together; one column always stays. */
export function toggleColumn(visible, key) {
  const group = TRAFFIC_KEYS.includes(key) ? TRAFFIC_KEYS : [key];
  const next = new Set(visible);
  if (group.some((name) => next.has(name))) {
    group.forEach((name) => next.delete(name));
    return next.size > 0 ? next : visible;
  }
  group.forEach((name) => next.add(name));
  return next;
}
