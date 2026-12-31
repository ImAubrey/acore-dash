import { getConnectionRateKey, getDetailKey } from '../../dashboardShared';

export const NO_RATES = { connRates: new Map(), detailRates: new Map(), totals: new Map() };

const toRate = (value) => {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
};

// A group whose flows report nothing: spread its rate over them by volume.
const spreadGroupRate = (entries, direction, groupRate) => {
  if (groupRate <= 0 || entries.some((entry) => entry.rate[direction] > 0)) return;
  const volume = entries.reduce((sum, entry) => sum + toRate(entry.total[direction]), 0);
  entries.forEach((entry) => {
    const share = volume > 0 ? (toRate(entry.total[direction]) || 1) / volume : 1 / entries.length;
    entry.rate[direction] = groupRate * share;
  });
};

/**
 * Upload and download rates of every group and flow. The core's own rates
 * win; without them, totals are compared with those of the previous call,
 * whose result is passed in as `previous`.
 */
export function measureConnectionRates(groups, previous = NO_RATES, now = Date.now()) {
  const connRates = new Map();
  const detailRates = new Map();
  const totals = new Map();

  const measure = (key, item) => {
    const total = { upload: item.upload || 0, download: item.download || 0, time: now };
    const before = previous.totals.get(key);
    const seconds = before ? (now - before.time) / 1000 : 0;
    const rateOf = (direction, reported) => toRate(reported)
      || (seconds > 0 ? Math.max(0, total[direction] - before[direction]) / seconds : 0);
    totals.set(key, total);
    return {
      total,
      rate: { upload: rateOf('upload', item.uploadRate), download: rateOf('download', item.downloadRate) }
    };
  };

  groups.forEach((group) => {
    const groupKey = getConnectionRateKey(group);
    if (!groupKey) return;
    const { rate } = measure(`group:${groupKey}`, group);
    connRates.set(groupKey, rate);
    const entries = (group.details || []).map((detail, index) => {
      const key = getDetailKey(groupKey, detail, index);
      const entry = measure(`detail:${key}`, detail);
      detailRates.set(key, entry.rate);
      return entry;
    });
    spreadGroupRate(entries, 'upload', rate.upload);
    spreadGroupRate(entries, 'download', rate.download);
  });

  return { connRates, detailRates, totals };
}
