import { EmptyState } from '../common/panelPrimitives';
import { formatActiveTriggerBucket, formatByteRate } from '../rules/dynamicRules';

const BANDWIDTH_DIRECTIONS = { upload: 'Upload', download: 'Download', total: 'Upload + download' };

const formatTimestamp = (value) => {
  const timestamp = Date.parse(String(value || ''));
  if (!Number.isFinite(timestamp)) return '-';
  return new Date(timestamp).toLocaleString();
};

const formatMode = (item) => {
  if (item.mode !== 'newConnections') return 'Active connections';
  const windowSeconds = Number(item.windowSeconds) || 0;
  return windowSeconds > 0 ? `New connections / ${windowSeconds}s` : 'New connections';
};

const formatEndpoint = (address, port) => {
  const host = String(address || '').trim() || '*';
  const normalizedPort = Number(port) || 0;
  if (!normalizedPort) return host;
  return `${host.includes(':') ? `[${host}]` : host}:${normalizedPort}`;
};

export function BlockedRulesView({ buckets, status }) {
  return (
    <section className="blocked-rules-view" aria-label="Active firewall blocks and bandwidth limits">
      {status ? <p className="group-meta" role="status">{status}</p> : null}
      {buckets.length === 0 ? (
        status ? null : <EmptyState small message="No active firewall blocks or bandwidth limits." />
      ) : (
        <div className="connections-table-wrap blocked-rules-table-wrap">
          <div className="table connections-table blocked-rules-table">
            <div className="row header">
              <span>Rule</span>
              <span>Source</span>
              <span>Destination</span>
              <span>Trigger</span>
              <span>Effect</span>
              <span>Remaining</span>
              <span>Effect ends</span>
            </div>
            {buckets.map((item, index) => {
              const bandwidth = item.metric === 'bandwidth';
              const effect = item.effectAction === 'speed' ? 'Rate limited' : 'Blocked';
              const direction = BANDWIDTH_DIRECTIONS[item.direction] || 'Bandwidth';
              const metric = bandwidth ? direction : formatMode(item);
              const trigger = bandwidth
                ? `${formatByteRate(item.currentBps)} / ${formatByteRate(item.thresholdBps)}`
                : `${item.count} > ${item.max}`;
              const details = bandwidth ? `${direction} rate / trigger threshold` : formatMode(item);
              const title = item.ruleTag || `Firewall trigger ${index + 1}`;
              const bucket = formatActiveTriggerBucket(item);
              const source = formatEndpoint(item.sourceIp, item.sourcePort);
              const destination = formatEndpoint(item.destinationDomain || item.destinationIp, item.destinationPort);
              const destinationTitle = item.destinationDomain && item.destinationIp
                ? `${destination} (${formatEndpoint(item.destinationIp, item.destinationPort)})`
                : destination;
              const endsAt = formatTimestamp(item.blockedUntil);
              return (
                <div
                  className="row blocked-rule-row"
                  key={`${item.key}:${item.triggerKey}:${bucket}:${index}`}
                  title={bucket}
                >
                  <span className="mono rule-cell" title={title}>{title}</span>
                  <span className="mono blocked-rule-endpoint" title={source}>{source}</span>
                  <span className="mono blocked-rule-endpoint" title={destinationTitle}>{destination}</span>
                  <span className="mono" title={`${details} · Bucket key: ${item.triggerKey}`}>{trigger}</span>
                  <span className="blocked-rule-mode" title={`${effect} · ${metric}`}>{effect} · {metric}</span>
                  <span>
                    <span className="meta-pill active-trigger-ttl-pill">{item.ttl.label}</span>
                  </span>
                  <span className="blocked-rule-until" title={endsAt}>{endsAt}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
