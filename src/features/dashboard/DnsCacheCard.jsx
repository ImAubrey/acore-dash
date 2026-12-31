import { clamp, formatBytes, formatTime } from '../../dashboardShared';
import { ClearableTextInput } from '../common/panelPrimitives';
import { CardHeader } from './CardHeader';
import { useDnsQueryTool } from './useDnsQueryTool';

const CACHE_STATES = {
  hit: (ttl) => `Hit${ttl > 0 ? ` (${ttl}s TTL)` : ''}`,
  expired: (ttl) => `Expired${ttl ? ` (${ttl}s)` : ''}`,
  miss: () => 'Not cached (new request)',
  unknown: () => 'Unknown'
};

const describeCacheState = (cache) => {
  const state = String(cache?.state || '').trim().toLowerCase();
  const tone = Object.hasOwn(CACHE_STATES, state) ? state : 'unknown';
  return { tone, text: CACHE_STATES[tone](Number(cache?.ttlSeconds || 0)) };
};

function CacheMetric({ label, value, meta, ratio, background, children }) {
  return (
    <div className="metric-card">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-meta">{meta}</span>
      <div className="meter-bar">
        <span style={{ transform: `scaleX(${clamp(ratio || 0, 0, 1)})`, background }} />
      </div>
      {children}
    </div>
  );
}

const toPercent = (ratio) => Math.round(clamp(ratio || 0, 0, 1) * 100);

export function DnsCacheCard({ apiBase, uiLanguage, cache, flushBusy, onFlush }) {
  const {
    dnsQueryTypes,
    dnsQueryType,
    setDnsQueryType,
    dnsQueryDomain,
    setDnsQueryDomain,
    dnsQueryBusy,
    dnsQueryStatus,
    dnsQueryResult,
    runDnsQuery
  } = useDnsQueryTool({ apiBase });
  const cacheBefore = describeCacheState(dnsQueryResult?.cacheBefore);
  const cacheAfter = describeCacheState(dnsQueryResult?.cacheAfter);
  const queryRecords = Array.isArray(dnsQueryResult?.records) ? dnsQueryResult.records : [];
  const winners = Array.isArray(dnsQueryResult?.tcpRaceWinners) ? dnsQueryResult.tcpRaceWinners : [];
  const winnerLabel = uiLanguage === 'zh' ? 'TCP 竞速胜出' : 'TCP race winner';

  return (
    <section className="panel span-12 chart-panel dns-cache-panel">
      <CardHeader title="DNS cache health" description="Cache usage and valid/expired entry split.">
        <span className="meta-pill">Entries {cache.entryCount}</span>
        <span className="meta-pill">Updated {cache.updatedAt ? formatTime(cache.updatedAt) : '-'}</span>
        <button className="ghost dns-flush-btn" type="button" onClick={onFlush} disabled={flushBusy}>
          {flushBusy ? 'Flushing...' : 'Flush DNS cache'}
        </button>
      </CardHeader>
      {cache.available || !cache.updatedAt ? (
        <div className="metric-grid">
          <CacheMetric
            label="Cache usage"
            value={formatBytes(cache.usageBytes)}
            meta={cache.limitBytes > 0 ? `${formatBytes(cache.limitBytes)} limit` : 'No cache size limit'}
            ratio={cache.usageRatio}
          >
            <span className="metric-meta">{toPercent(cache.usageRatio)}% used</span>
          </CacheMetric>
          <CacheMetric
            label="Valid cache"
            value={cache.validCount}
            meta={`${toPercent(cache.validRatio)}% of all entries`}
            ratio={cache.validRatio}
            background="linear-gradient(90deg, #2f9aa0, #7cc57a)"
          />
          <CacheMetric
            label="Expired cache"
            value={cache.expiredCount}
            meta={`${toPercent(cache.expiredRatio)}% of all entries`}
            ratio={cache.expiredRatio}
            background="linear-gradient(90deg, #f2b354, #cf8450)"
          />
        </div>
      ) : (
        <div className="chart-empty">DNS cache unavailable{cache.error ? `: ${cache.error}` : '.'}</div>
      )}

      <div className="dns-query-card">
        <div className="dns-query-header">
          <h3>DNS lookup</h3>
          <p>Query via Acore DNS runtime and inspect cache state for the domain.</p>
        </div>
        <form
          className="dns-query-controls"
          onSubmit={(event) => {
            event.preventDefault();
            runDnsQuery();
          }}
        >
          <ClearableTextInput
            value={dnsQueryDomain}
            setValue={setDnsQueryDomain}
            placeholder="example.com"
            ariaLabel="DNS query domain"
            clearLabel="Clear DNS query domain"
          />
          <select
            value={dnsQueryType}
            onChange={(event) => setDnsQueryType(event.target.value)}
            aria-label="DNS query type"
          >
            {(dnsQueryTypes || []).map((item) => (
              <option key={item.value} value={item.value}>
                {item.value}
              </option>
            ))}
          </select>
          <button className="ghost" type="submit" disabled={dnsQueryBusy}>
            {dnsQueryBusy ? 'Querying...' : 'Query'}
          </button>
        </form>

        {dnsQueryStatus ? <div className="dns-query-status">{dnsQueryStatus}</div> : null}

        {dnsQueryResult ? (
          <div className="dns-query-result">
            <div className="dns-query-meta">
              <span className="meta-pill">Domain {dnsQueryResult.domain || '-'}</span>
              <span className="meta-pill">Type {dnsQueryResult.type || dnsQueryType}</span>
              <span className="meta-pill">Answer TTL {dnsQueryResult.ttl || 0}s</span>
            </div>
            <div className="dns-query-cache">
              <span className={`dns-cache-state ${cacheBefore.tone}`}>Before: {cacheBefore.text}</span>
              <span className={`dns-cache-state ${cacheAfter.tone}`}>After: {cacheAfter.text}</span>
            </div>
            <div className="dns-query-records">
              {queryRecords.length ? (
                queryRecords.map((item, index) => (
                  winners.includes(item) ? (
                    <code key={`${item}-${index}`} className="dns-race-winner" title={winnerLabel}>
                      {item}<span>{winnerLabel}</span>
                    </code>
                  ) : <code key={`${item}-${index}`}>{item}</code>
                ))
              ) : (
                <span className="dns-query-empty">No records returned.</span>
              )}
            </div>
            {dnsQueryResult.error ? (
              <div className="dns-query-status error">{dnsQueryResult.error}</div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
