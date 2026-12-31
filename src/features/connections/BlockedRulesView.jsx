import { EmptyState } from '../common/panelPrimitives';
import { formatActiveTriggerBucket, formatByteRate } from '../rules/dynamicRules';
import { getDetailKey, getInlineRatePair, getResolvedRatePair } from '../../dashboardShared';
import { getConnectionSearchId } from './connectionSearch';
import { findLimitedLiveFlow } from './limitedFlows';

const BANDWIDTH_DIRECTIONS = { upload: 'Upload', download: 'Download', total: 'Upload + download' };
const RATE_ARROWS = { upload: '↑', download: '↓', total: '↕' };
const IDLE_RATES = { upload: 0, download: 0 };

function LimitedTraffic({ rates, item }) {
  if (rates?.resolved) {
    return (
      <span className="limited-flow-rates">
        <span aria-label={`Download ${formatByteRate(rates.download)}`}>↓ {formatByteRate(rates.download)}</span>
        <span aria-label={`Upload ${formatByteRate(rates.upload)}`}>↑ {formatByteRate(rates.upload)}</span>
      </span>
    );
  }

  // Older cores may report an internal ID that never appears in Live.
  // Sampling stops while the effect is active, so this is the triggering rate.
  const sample = formatByteRate(item.currentBps);
  if (sample === '-') return 'No sample';
  const direction = BANDWIDTH_DIRECTIONS[item.direction] || 'Bandwidth';
  return (
    <span className="limited-flow-rates" aria-label={`${direction} at trigger ${sample}`}>
      <span>{RATE_ARROWS[item.direction]} {sample}</span>
      <small>At trigger</small>
    </span>
  );
}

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

export function BlockedRulesView({ buckets, status, liveFlows, detailRates, onOpenLiveFlow }) {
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
              <span>Traffic</span>
              <span>Effect</span>
              <span>Remaining</span>
              <span>Effect ends</span>
            </div>
            {buckets.map((item, index) => {
              const bandwidth = item.metric === 'bandwidth';
              const limited = item.effectAction === 'speed';
              const flow = limited ? findLimitedLiveFlow(item, liveFlows) : null;
              const id = getConnectionSearchId(flow);
              // A sampled connections snapshot omits zero-valued rates.
              const rates = flow ? getResolvedRatePair(
                getInlineRatePair(flow),
                liveFlows.hasRuntimeRates ? IDLE_RATES : detailRates?.get(getDetailKey('', flow, 0))
              ) : null;
              const effect = limited ? 'Rate limited' : 'Blocked';
              const direction = BANDWIDTH_DIRECTIONS[item.direction] || 'Bandwidth';
              const metric = item.triggerKey === 'flow' ? 'Per flow' : bandwidth ? direction : formatMode(item);
              const trigger = bandwidth
                ? `${formatByteRate(item.currentBps)} / ${formatByteRate(item.thresholdBps)}`
                : `${item.count} > ${item.max}`;
              const details = limited
                ? `${rates?.resolved ? 'Live download and upload' : 'Live rate unavailable'} · ${direction} at trigger / threshold: ${trigger}`
                : bandwidth ? `${direction} rate / trigger threshold` : formatMode(item);
              const title = item.ruleTag || `Firewall trigger ${index + 1}`;
              const bucket = formatActiveTriggerBucket(item);
              const source = formatEndpoint(item.sourceIp || flow?.metadata?.sourceIP, item.sourcePort || flow?.metadata?.sourcePort);
              const destinationDomain = item.destinationDomain || flow?.metadata?.host;
              const destinationIp = item.destinationIp || flow?.metadata?.destinationIP;
              const destinationPort = item.destinationPort || flow?.metadata?.destinationPort;
              const destination = formatEndpoint(destinationDomain || destinationIp, destinationPort);
              const destinationTitle = destinationDomain && destinationIp
                ? `${destination} (${formatEndpoint(destinationIp, destinationPort)})`
                : destination;
              const endsAt = formatTimestamp(item.blockedUntil);
              return (
                <div
                  className={`row blocked-rule-row${limited ? ' is-rate-limited' : ''}${id ? ' clickable' : ''}`}
                  key={`${item.key}:${item.triggerKey}:${bucket}:${index}`}
                  title={id ? `Find connection ${id} in Live` : bucket}
                  role={id ? 'button' : undefined}
                  aria-label={id ? `${title}: find connection ${id} in Live` : undefined}
                  tabIndex={id ? 0 : undefined}
                  onClick={id ? () => onOpenLiveFlow(id) : undefined}
                  onKeyDown={id ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onOpenLiveFlow(id);
                  } : undefined}
                >
                  <span className="mono rule-cell" data-label="Rule" title={title}>{title}</span>
                  <span className="mono blocked-rule-endpoint" data-label="Source" title={source}>{source}</span>
                  <span className="mono blocked-rule-endpoint" data-label="Destination" title={destinationTitle}>{destination}</span>
                  <span className="mono" data-label="Traffic" title={`${details} · Bucket key: ${item.triggerKey}`}>
                    {limited ? <LimitedTraffic rates={rates} item={item} /> : trigger}
                  </span>
                  <span className="blocked-rule-mode" data-label="Effect" title={`${effect} · ${metric}`}>{effect} · {metric}</span>
                  <span data-label="Remaining">
                    <span className="meta-pill active-trigger-ttl-pill">{item.ttl.label}</span>
                  </span>
                  <span className="blocked-rule-until" data-label="Effect ends" title={endsAt}>{endsAt}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
