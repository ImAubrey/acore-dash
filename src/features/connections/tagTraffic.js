import { useMemo, useRef } from 'react';

const NO_TRAFFIC = { stats: new Map(), totals: new Map(), at: 0 };

const toCount = (value) => {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : null;
};

const readTag = (item, field) => String(item?.metadata?.[field] || item?.[field] || '').trim();

/**
 * Open connections and their rates for each inbound or outbound tag; `field`
 * is 'inboundTag' or 'outboundTag'. `previous` is the last result, which the
 * totals of cores that report no rates are compared with.
 */
export function measureTagTraffic(connections, field, previous = NO_TRAFFIC, now = Date.now()) {
  const stats = new Map();
  const totals = new Map();
  const seconds = (now - previous.at) / 1000;

  const add = (key, tag, item, count) => {
    if (!tag) return;
    const total = { tag, upload: toCount(item.upload) || 0, download: toCount(item.download) || 0 };
    const before = previous.totals.get(key);
    const rateOf = (reported, direction) => toCount(reported)
      ?? (before?.tag === tag && seconds > 0 ? Math.max(0, total[direction] - before[direction]) / seconds : 0);
    const stat = stats.get(tag) || { connections: 0, uploadRate: 0, downloadRate: 0 };
    stat.connections += count;
    stat.uploadRate += rateOf(item.uploadRate, 'upload');
    stat.downloadRate += rateOf(item.downloadRate, 'download');
    stats.set(tag, stat);
    totals.set(key, total);
  };

  connections.forEach((conn, connIndex) => {
    if (!conn || typeof conn !== 'object') return;
    const connTag = readTag(conn, field);
    const connKey = conn.id || connIndex;
    if (conn.details?.length > 0) {
      conn.details.forEach((detail, index) => {
        if (detail) add(`detail:${detail.id || `${connKey}:${index}`}`, readTag(detail, field) || connTag, detail, 1);
      });
      return;
    }
    add(`conn:${connKey}`, connTag, conn, Math.trunc(Math.max(1, Number(conn.connectionCount) || 1)));
  });

  return { stats, totals, at: now };
}

/** The traffic of each tag, measured again with every snapshot. */
export function useTagTraffic({ connections }, field) {
  const last = useRef(NO_TRAFFIC);
  return useMemo(() => {
    last.current = measureTagTraffic(connections, field, last.current);
    return last.current.stats;
  }, [connections, field]);
}
