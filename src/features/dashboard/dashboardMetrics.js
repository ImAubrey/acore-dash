import {
  DASHBOARD_CACHE_WINDOW_MS,
  TRAFFIC_ANIMATION_MS,
  TRAFFIC_GRID_LINES,
  buildAreaPath,
  buildLinePath,
  buildPoints,
  clamp,
  getConnectionDestination,
  getConnectionStats,
  getSourceLabel
} from '../../dashboardShared';
import { getConnectionProtocolView } from '../connections/connectionProtocol';

const toText = (value) => String(value || '').trim();
const byValue = (a, b) => b.value - a.value;

const countBy = (items, readLabel) => {
  const counts = new Map();
  items.forEach((item) => {
    const label = readLabel(item);
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return Array.from(counts, ([label, value]) => ({ label, value })).sort(byValue);
};

const withPercent = (list) => {
  const largest = Math.max(...list.map((item) => item.value), 1);
  return list.map((item) => ({ ...item, percent: (item.value / largest) * 100 }));
};

// Flows of a named user are counted per user and inbound, the others per
// source address. `query` finds the same flows on the connections page.
const readSource = (metadata) => {
  const user = toText(metadata.user);
  if (user && user !== '-') {
    const inbound = toText(metadata.inboundTag);
    return { label: `${user} + ${inbound || '-'}`, query: inbound };
  }
  const address = getSourceLabel(metadata, '0.0.0.0');
  return { label: address, query: address };
};

export const countTopSources = (connections) => {
  const sources = new Map();
  const add = (metadata, value) => {
    const { label, query } = readSource(metadata);
    if (!label) return;
    const known = sources.get(label);
    sources.set(label, { label, query: known?.query || query, value: (known?.value || 0) + value });
  };
  connections.forEach((conn) => {
    if (conn.details?.length > 0) conn.details.forEach((detail) => add({ ...conn.metadata, ...detail?.metadata }, 1));
    else add(conn.metadata || {}, conn.connectionCount || 1);
  });
  return withPercent(Array.from(sources.values()).sort(byValue));
};

export const countProtocols = (connections) => withPercent(
  countBy(connections.flatMap((conn) => conn.details || []), (detail) => getConnectionProtocolView(detail.metadata).label)
);

export const countOutboundTypes = (outbounds) => countBy(
  outbounds,
  (outbound) => outbound.type || outbound.tag || 'unknown'
);

/** Mean throughput of the samples, each weighted with the time it stood for. */
export const averageThroughput = (samples) => {
  if (samples.length === 0) return 0;
  let bytes = 0;
  let elapsed = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const duration = Math.max(0, samples[index].time - samples[index - 1].time);
    bytes += (samples[index].up + samples[index].down) * duration;
    elapsed += duration;
  }
  const latest = samples[samples.length - 1];
  return elapsed > 0 ? bytes / elapsed : latest.up + latest.down;
};

const CHART = { width: 520, height: 200, left: 76, right: 502, paddingY: 18 };

/** Paths and axis of the throughput chart. `shift` is how far the newest sample moved it. */
export const buildTrafficChart = (samples) => {
  const { width, height, left, right, paddingY } = CHART;
  const plotWidth = right - left;
  const plotHeight = height - paddingY * 2;
  const latest = samples[samples.length - 1];
  const previous = samples[samples.length - 2];
  const windowStart = (latest?.time || 0) - DASHBOARD_CACHE_WINDOW_MS;
  const largest = Math.max(...samples.map((sample) => Math.max(sample.up, sample.down)), 1);
  const toPoints = (direction) => samples.map((sample) => ({
    x: left + plotWidth * clamp((sample.time - windowStart) / DASHBOARD_CACHE_WINDOW_MS, 0, 1),
    y: height - paddingY - (sample[direction] / largest) * plotHeight
  }));
  const upload = toPoints('up');
  const download = toPoints('down');
  const gap = latest && previous ? Math.max(0, latest.time - previous.time) : 0;
  return {
    width,
    height,
    left,
    right,
    paddingY,
    shift: clamp(gap / DASHBOARD_CACHE_WINDOW_MS, 0, 1) * plotWidth,
    durationMs: Math.round(clamp(gap, 160, TRAFFIC_ANIMATION_MS)),
    ticks: TRAFFIC_GRID_LINES.map((y) => ({ y, value: largest * clamp(1 - (y - paddingY) / plotHeight, 0, 1) })),
    uploadLine: buildLinePath(upload),
    uploadArea: buildAreaPath(upload, height, paddingY),
    downloadLine: buildLinePath(download),
    downloadArea: buildAreaPath(download, height, paddingY)
  };
};

const sparkline = (values) => buildLinePath(buildPoints(values, 140, 40, 6));

/** The numbers of the overview and the session gauge. */
export const summarizeTraffic = (connections, samples) => {
  const { totalSessions, totalConnections } = getConnectionStats({ connections });
  const latest = samples[samples.length - 1];
  const speed = latest ? latest.up + latest.down : 0;
  const average = averageThroughput(samples);
  const busiest = Math.max(...samples.map((sample) => sample.sessions), totalSessions, 1);
  const destinations = new Set(connections.map(getConnectionDestination)).size;
  return {
    speed,
    average,
    utilization: clamp(average ? speed / average : 0, 0, 1),
    throughputSpark: sparkline(samples.map((sample) => sample.up + sample.down)),
    totalSessions,
    totalConnections,
    sessionRatio: clamp(totalSessions / busiest, 0, 1),
    sessionsSpark: sparkline(samples.map((sample) => sample.sessions)),
    destinations,
    destinationRatio: clamp(totalConnections ? destinations / totalConnections : 0, 0, 1)
  };
};
