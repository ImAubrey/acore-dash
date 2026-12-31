import {
  DASHBOARD_CACHE_WINDOW_MS,
  TRAFFIC_MAX_SAMPLES,
  getConnectionRateKey,
  getConnectionStats,
  getDetailKey,
  normalizeConnectionsPayload
} from '../../dashboardShared';

const MAX_CLOSED_CONNECTIONS = 500;

const toObject = (value) => (value && typeof value === 'object' ? value : {});
const toCount = (value) => {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : 0;
};

/** What the console knows about a server's traffic: the last snapshot and what led to it. */
export const createConnectionLog = () => ({
  connections: normalizeConnectionsPayload(null),
  // One entry per flow of the last snapshot, to notice the ones that ended.
  flows: new Map(),
  closed: [],
  // Rates of the last seconds, one entry per snapshot.
  samples: [],
  totals: new Map()
});

const indexFlows = ({ connections }) => {
  const flows = new Map();
  connections.forEach((conn) => {
    (Array.isArray(conn?.details) ? conn.details : []).forEach((detail, index) => {
      if (!detail || typeof detail !== 'object') return;
      flows.set(detail.id ? String(detail.id) : `${conn.id || 'group'}-${index}`, { conn, detail });
    });
  });
  return flows;
};

const toClosedConnection = ({ conn, detail }, closedAt) => {
  const closedDetail = { ...detail, lastSeen: closedAt, closedAt };
  return {
    id: `${detail.id || conn.id || 'closed'}@${closedAt}`,
    closedAt,
    metadata: { ...toObject(conn.metadata), ...toObject(detail.metadata) },
    upload: detail.upload || 0,
    download: detail.download || 0,
    start: detail.start || conn.start || '',
    lastSeen: closedAt,
    connectionCount: 1,
    rule: detail.rule || conn.rule || '',
    rulePayload: detail.rulePayload || conn.rulePayload || '',
    chains: detail.chains?.length > 0 ? detail.chains : conn.chains || [],
    details: [closedDetail],
    detail: closedDetail
  };
};

// Cores that report no rates: compare each flow's totals with the last snapshot.
const measureRates = ({ connections }, previous, now) => {
  const totals = new Map();
  let up = 0;
  let down = 0;
  connections.forEach((conn) => {
    const groupKey = getConnectionRateKey(conn);
    const details = conn.details?.length > 0 ? conn.details : [conn];
    details.forEach((detail, index) => {
      const key = detail === conn ? `conn:${groupKey}` : `detail:${getDetailKey(groupKey, detail, index)}`;
      const total = { upload: toCount(detail.upload), download: toCount(detail.download), time: now };
      const before = previous.get(key);
      const seconds = before ? (now - before.time) / 1000 : 0;
      if (seconds > 0) {
        up += Math.max(0, total.upload - before.upload) / seconds;
        down += Math.max(0, total.download - before.download) / seconds;
      }
      totals.set(key, total);
    });
  });
  return { up, down, totals };
};

/** The log after another snapshot arrived. */
export function recordConnections(log, payload, now = Date.now()) {
  const connections = normalizeConnectionsPayload(payload);
  const flows = indexFlows(connections);
  const closedAt = new Date(now).toISOString();
  const closed = [];
  log.flows.forEach((flow, id) => {
    if (!flows.has(id)) closed.push(toClosedConnection(flow, closedAt));
  });

  const { up, down, totals } = connections.hasRuntimeRates
    ? { up: toCount(connections.uploadRate), down: toCount(connections.downloadRate), totals: log.totals }
    : measureRates(connections, log.totals, now);
  const { totalSessions } = getConnectionStats(connections);

  return {
    connections,
    flows,
    closed: closed.length > 0 ? [...closed, ...log.closed].slice(0, MAX_CLOSED_CONNECTIONS) : log.closed,
    samples: [...log.samples, { time: now, up, down, sessions: totalSessions }]
      .filter((sample) => sample.time >= now - DASHBOARD_CACHE_WINDOW_MS)
      .slice(-TRAFFIC_MAX_SAMPLES),
    totals
  };
}
