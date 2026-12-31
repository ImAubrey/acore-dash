const toList = (value) => (Array.isArray(value) ? value : []);
const toText = (value) => String(value || '').trim();

/** Nothing has been read yet. `missing` says that the core has no such address. */
export const NO_SUBSCRIPTION_STATUS = { missing: false, outbounds: [], databases: [] };

export const readSubscriptionStatus = (resp) => ({
  missing: false,
  outbounds: toList(resp?.outbound),
  databases: toList(resp?.database)
});

/** How the entry was refreshed last. An entry with a new address has not been yet. */
export const findSubscriptionStatus = (reports, entry) => {
  const url = toText(entry?.url);
  const type = toText(entry?.type).toLowerCase();
  const file = toText(entry?.file);
  return reports.find((report) => toText(report.url) === url
    && toText(report.type) === type
    && (!file || toText(report.file) === file)) || null;
};

/**
 * What names the version of a database: the release it was published in, else
 * the day it was published, else the start of its checksum.
 */
export const getDatabaseVersion = (report) => {
  const release = toText(report?.release);
  if (release) return release;
  const published = toText(report?.publishedAt);
  if (published) return published.slice(0, 10);
  const checksum = toText(report?.sha256);
  return checksum ? `sha256 ${checksum.slice(0, 12)}` : '';
};
